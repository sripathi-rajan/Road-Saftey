-- SETU112 seed: 6 Madurai hospitals, doctors, 5 ambulances, demo profiles, scheme rules.
-- Auth users must be created in Supabase dashboard (or via admin API); profiles
-- reference auth.users(id) — insert profiles after creating users, or run the
-- seed-profiles step once user IDs are known.

insert into hospitals (name, lat, lng, trauma_level, icu_beds, ventilators, ot_ready, ct_ready, blood_ready, pm_rahat_active) values
  ('Govt. Rajaji Hospital',        9.9390, 78.1210, 'L1',  24, 8,  true,  true,  true,  true),
  ('MRI Hospital',                 9.9190, 78.1090, 'L1',  30, 10, true,  true,  true,  true),
  ('Meenakshi Mission Hospital',   9.9310, 78.1330, 'L2',  12, 4,  true,  true,  false, true),
  ('Devadoss Multispeciality',     9.9100, 78.1350, 'L2',   8, 3,  true,  false, true,  false),
  ('Anna Medical College PHC',     9.9450, 78.0950, 'PHC',  2, 0,  false, false, false, false),
  ('Koodal Alagappa Hospital',     9.8950, 78.1550, 'PHC',  1, 0,  false, false, true,  false);

insert into doctors_on_duty (hospital_id, specialty, available_count)
select h.id, s.spec, s.cnt
from hospitals h
join (values
  ('Trauma Surgeon', 1), ('Orthopedic', 2), ('Neurosurgeon', 1),
  ('Anesthetist', 2), ('Emergency Physician', 2)
) as s(spec, cnt) on true
where h.name in ('Govt. Rajaji Hospital','MRI Hospital','Meenakshi Mission Hospital','Devadoss Multispeciality');

insert into doctors_on_duty (hospital_id, specialty, available_count)
select h.id, s.spec, 1
from hospitals h
join (values ('Emergency Physician'),('Anesthetist')) as s(spec) on true
where h.name in ('Anna Medical College PHC','Koodal Alagappa Hospital');

insert into ambulances (unit_code, type, driver_name, lat, lng, status) values
  ('AMB-101', 'ALS', 'R. Kumar',  9.9280, 78.1150, 'idle'),
  ('AMB-102', 'ALS', 'S. Devi',   9.9350, 78.1280, 'idle'),
  ('AMB-103', 'ALS', 'M. Khan',   9.9150, 78.1200, 'idle'),
  ('AMB-104', 'BLS', 'P. Nair',   9.9300, 78.1050, 'idle'),
  ('AMB-105', 'BLS', 'A. Joseph', 9.9000, 78.1400, 'offline');

insert into incidents (lat, lng, source, status, severity, units_required, victims_count, triage, shock_index, mist, patient_snapshot, timestamps, required_specialties)
values
  (9.9210, 78.1180, 'auto_crash', 'En Route', 'critical', 2, 1,
   '{"avpu":"V","airway":"clear","bleeding":"controlled","hr":102,"sbp":110,"spo2":96}'::jsonb,
   0.93,
   '{"mechanism":"2W collision","injuries":"Left forearm fracture, road rash","signs":"HR 102 SBP 110 SpO2 96","treatment":"Splint, IV"}'::jsonb,
   '{"full_name":"Arun Kumar","blood_group":"O+","aadhaar_last4":"4821","conditions":"None","allergies":"Penicillin","medications":"None","vehicle":{"number":"TN72AB1234"},"vehicle_insurance":{"provider":"ICICI Lombard","policy_no":"V123"},"health_insurance":{"provider":"Star Health","policy_no":"H456","sum_insured":"5L"},"relatives":[{"name":"Priya","relation":"Wife","phone":"+9198xxxxxx21","notify":true}]}'::jsonb,
   '{"crash":"2026-12-17T10:00:00Z","dispatch":"2026-12-17T10:02:00Z","on_scene":"2026-12-17T10:06:00Z","pickup":"2026-12-17T10:08:00Z"}'::jsonb,
   array['Trauma Surgeon','Neurosurgeon','Emergency Physician']),
  (9.9470, 78.1100, 'manual_sos', 'Reported', 'moderate', 1, 2,
   '{}'::jsonb, null, '{}'::jsonb,
   '{"full_name":"Meena S","blood_group":"B+","aadhaar_last4":"9034","conditions":"Asthma","allergies":"None","medications":"Inhaler"}'::jsonb,
   '{"crash":"2026-12-17T10:20:00Z"}'::jsonb,
   array['Emergency Physician']);

insert into reports (lat, lng, category, description, status) values
  (9.9360, 78.1220, 'Pothole', 'Large pothole near bus stand', 'new'),
  (9.9050, 78.1300, 'Signal fault', 'Traffic signal dead at junction', 'reviewed'),
  (9.9520, 78.0880, 'Road hazard', 'Fallen tree branch blocking road', 'resolved');

insert into scheme_rules (scheme, rules) values
  ('pm_rahat', '{"cover_up_to_inr":150000,"requires":"aadhaar_last4"}'),
  ('abha', '{"requires":"aadhaar_last4"}'),
  ('tms_claim', '{"requires":"vehicle.number","max_inr":200000}'),
  ('edar', '{"always":true}'),
  ('motor_insurance', '{"requires":"vehicle_insurance.policy_no"}'),
  ('health_insurance', '{"requires":"health_insurance.policy_no"}');

-- demo patient case for the seeded critical incident at Rajaji (h1)
insert into patient_cases (incident_id, hospital_id, status, eta_at, arrived_at, admitted_at, identity_status)
select i.id, h.id, 'incoming', now() + interval '10 minutes', null, null, 'verified'
from incidents i, hospitals h
where i.severity = 'critical' and h.name = 'Govt. Rajaji Hospital'
on conflict do nothing;

insert into hospital_requests (case_id, type, detail, priority, status)
select c.id, r.t, r.d::jsonb, r.p, 'sent'
from patient_cases c
join (values
  ('blood', '{"group":"O+","units":2}', 'urgent'),
  ('ct', '{}', 'normal'),
  ('specialist', '{"specialty":"Neurosurgeon"}', 'urgent')
) as r(t, d, p) on true
where c.status = 'incoming'
on conflict do nothing;

insert into accident_records (case_id, auto_data)
select c.id, '{"detected_by":"auto_crash","peak_g":5.8}'::jsonb
from patient_cases c where c.status = 'incoming'
on conflict do nothing;
