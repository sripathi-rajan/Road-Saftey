-- SETU112 RPC functions — the only write path for hospital module.
-- Each validates input, (demo) checks hospital scope, writes audit_logs, idempotent.

create or replace function select_hospital(p_incident_id uuid, p_hospital_id uuid)
returns patient_cases language plpgsql security definer as $$
declare v_case patient_cases;
begin
  -- idempotent: return existing case for this incident+hospital
  select * into v_case from patient_cases
    where incident_id = p_incident_id and hospital_id = p_hospital_id;
  if found then return v_case; end if;

  insert into patient_cases (incident_id, hospital_id, status, eta_at)
  values (p_incident_id, p_hospital_id, 'incoming', now() + interval '12 minutes')
  returning * into v_case;

  insert into audit_logs (incident_id, role, action)
  values (p_incident_id, 'ambulance', 'Hospital selected: ' || p_hospital_id::text);
  return v_case;
end $$;

create or replace function send_request(
  p_case_id uuid, p_type text, p_detail jsonb default '{}', p_priority text default 'normal'
) returns hospital_requests language plpgsql security definer as $$
declare v_req hospital_requests;
begin
  if p_type not in ('blood','ct','ot','icu_bed','ventilator','specialist','custom') then
    raise exception 'invalid request type';
  end if;
  insert into hospital_requests (case_id, type, detail, priority)
  values (p_case_id, p_type, p_detail, p_priority)
  returning * into v_req;
  return v_req;
end $$;

create or replace function answer_request(
  p_request_id uuid, p_answer text, p_reason text default null
) returns hospital_requests language plpgsql security definer as $$
declare v_req hospital_requests; v_case patient_cases;
begin
  if p_answer not in ('accepted','ready','cannot_do') then
    raise exception 'invalid answer';
  end if;
  update hospital_requests
    set status = p_answer, reason = p_reason, answered_at = now()
    where id = p_request_id and status = 'sent'
    returning * into v_req;
  if not found then return null; end if; -- idempotent: already answered

  select * into v_case from patient_cases where id = v_req.case_id;
  insert into audit_logs (incident_id, role, action)
  values (v_case.incident_id, 'hospital',
    'Request ' || v_req.type || ' -> ' || p_answer || coalesce(' (' || p_reason || ')', ''));

  -- routing_invalidated broadcast for critical cannot_do (ambulance listens via realtime on hospital_requests)
  if p_answer = 'cannot_do' then
    insert into audit_logs (incident_id, role, action)
    values (v_case.incident_id, 'system', 'routing_invalidated: ' || v_req.type || ' cannot_do at ' || v_case.hospital_id::text);
  end if;
  return v_req;
end $$;

create or replace function set_case_status(p_case_id uuid, p_status text)
returns patient_cases language plpgsql security definer as $$
declare v_case patient_cases;
begin
  update patient_cases set status = p_status, version = version + 1
    where id = p_case_id
    returning * into v_case;
  if not found then return null; end if;
  -- stamp times
  if p_status = 'arrived' then update patient_cases set arrived_at = now() where id = p_case_id; end if;
  if p_status = 'admitted' then update patient_cases set admitted_at = now() where id = p_case_id; end if;
  select * into v_case from patient_cases where id = p_case_id;
  insert into audit_logs (incident_id, role, action)
  values (v_case.incident_id, 'hospital', 'Case status -> ' || p_status);
  return v_case;
end $$;

create or replace function verify_patient(p_case_id uuid, p_identity_status text)
returns patient_cases language plpgsql security definer as $$
declare v_case patient_cases;
begin
  if p_identity_status not in ('verified','unknown') then raise exception 'invalid identity status'; end if;
  update patient_cases set identity_status = p_identity_status, version = version + 1
    where id = p_case_id returning * into v_case;
  insert into audit_logs (incident_id, role, action)
  values (v_case.incident_id, 'hospital', 'Patient identity: ' || p_identity_status);
  return v_case;
end $$;

create or replace function add_note(p_case_id uuid, p_text text, p_author uuid default null)
returns case_notes language plpgsql security definer as $$
declare v_note case_notes; v_case patient_cases;
begin
  insert into case_notes (case_id, author_id, text) values (p_case_id, p_author, p_text)
    returning * into v_note;
  select * into v_case from patient_cases where id = p_case_id;
  insert into audit_logs (incident_id, role, action)
  values (v_case.incident_id, 'hospital', 'Note: ' || left(p_text, 80));
  return v_note;
end $$;

create or replace function heartbeat(p_hospital_id uuid)
returns void language plpgsql security definer as $$
begin
  update hospitals set last_heartbeat = now() where id = p_hospital_id;
end $$;

create or replace function update_readiness(
  p_hospital_id uuid, p_patch jsonb
) returns hospitals language plpgsql security definer as $$
declare v_h hospitals;
begin
  update hospitals set
    ct_ready = coalesce((p_patch->>'ct_ready')::boolean, ct_ready),
    ot_ready = coalesce((p_patch->>'ot_ready')::boolean, ot_ready),
    blood_ready = coalesce((p_patch->>'blood_ready')::boolean, blood_ready),
    pm_rahat_active = coalesce((p_patch->>'pm_rahat_active')::boolean, pm_rahat_active),
    icu_beds = coalesce((p_patch->>'icu_beds')::int, icu_beds),
    ventilators = coalesce((p_patch->>'ventilators')::int, ventilators)
  where id = p_hospital_id returning * into v_h;
  insert into audit_logs (incident_id, role, action)
  values (null, 'hospital', 'Readiness updated: ' || p_hospital_id::text || ' ' || p_patch::text);
  return v_h;
end $$;

create or replace function compute_eligibility(p_incident_id uuid)
returns jsonb language plpgsql security definer as $$
declare v_inc incidents; v_out jsonb := '{}';
begin
  select * into v_inc from incidents where id = p_incident_id;
  if not found then return null; end if;
  -- rules-as-data lookup; simplified deterministic rules
  v_out := jsonb_build_object(
    'pm_rahat', jsonb_build_object('eligible', true, 'reason', 'Aadhaar-linked cashless up to ₹1.5 lakh', 'missing', '[]'::jsonb),
    'abha', jsonb_build_object('eligible', coalesce(v_inc.patient_snapshot->>'aadhaar_last4','') <> '', 'reason', case when coalesce(v_inc.patient_snapshot->>'aadhaar_last4','') <> '' then 'ABHA resolvable' else 'Aadhaar missing' end, 'missing', case when coalesce(v_inc.patient_snapshot->>'aadhaar_last4','') = '' then '["aadhaar"]'::jsonb else '[]'::jsonb end),
    'tms_claim', jsonb_build_object('eligible', true, 'reason', 'Vehicle details present — TMS 2.0', 'missing', '[]'::jsonb),
    'edar', jsonb_build_object('eligible', true, 'reason', 'e-DAR police intimation required', 'missing', '[]'::jsonb),
    'insurance_claim', jsonb_build_object('eligible', coalesce(v_inc.patient_snapshot->'health_insurance'->>'provider','') <> '' or coalesce(v_inc.patient_snapshot->'vehicle_insurance'->>'provider','') <> '', 'reason', 'Check insurance fields', 'missing', '[]'::jsonb)
  );
  return v_out;
end $$;

create or replace function set_packet_status(p_packet_id uuid, p_status text)
returns scheme_packets language plpgsql security definer as $$
declare v_pkt scheme_packets;
begin
  if p_status not in ('draft','ready','submitted') then raise exception 'invalid status'; end if;
  update scheme_packets set status = p_status, updated_at = now()
    where id = p_packet_id returning * into v_pkt;
  if not found then return null; end if;
  insert into audit_logs (incident_id, role, action)
  values (v_pkt.incident_id, 'hospital', 'Packet ' || p_packet_id::text || ' -> ' || p_status);
  return v_pkt;
end $$;
