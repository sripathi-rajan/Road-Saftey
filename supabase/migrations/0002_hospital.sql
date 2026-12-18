-- SETU112 hospital module tables (F1–F6) + RLS + Realtime.

create table if not exists hospital_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  hospital_id uuid not null references hospitals(id) on delete cascade,
  name text not null,
  role text not null check (role in ('doctor','nurse','billing','admin'))
);

create table if not exists patient_cases (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references incidents(id) on delete cascade,
  hospital_id uuid not null references hospitals(id) on delete cascade,
  status text not null default 'incoming' check (status in
    ('incoming','arrived','admitted','in_treatment','in_ot_icu','discharged','transferred')),
  eta_at timestamptz, arrived_at timestamptz, admitted_at timestamptz,
  identity_status text not null default 'verified' check (identity_status in ('verified','unknown')),
  version int not null default 1,
  created_at timestamptz not null default now(),
  unique (incident_id, hospital_id)
);

create table if not exists hospital_requests (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references patient_cases(id) on delete cascade,
  type text not null check (type in ('blood','ct','ot','icu_bed','ventilator','specialist','custom')),
  detail jsonb not null default '{}',
  priority text not null default 'normal' check (priority in ('normal','urgent')),
  status text not null default 'sent' check (status in ('sent','accepted','ready','cannot_do')),
  reason text,
  sent_at timestamptz not null default now(),
  answered_at timestamptz
);

create table if not exists case_notes (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references patient_cases(id) on delete cascade,
  author_id uuid, text text not null,
  created_at timestamptz not null default now()
);

create table if not exists case_documents (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references patient_cases(id) on delete cascade,
  kind text not null, storage_path text not null,
  uploaded_by uuid, created_at timestamptz not null default now()
);

create table if not exists accident_records (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references patient_cases(id) on delete cascade unique,
  auto_data jsonb not null default '{}',
  mechanism text, injuries text, brought_by text,
  police_informed boolean, notes text,
  witnesses jsonb not null default '[]',
  locked boolean not null default false,
  addenda jsonb not null default '[]',
  updated_at timestamptz not null default now()
);

create table if not exists scheme_rules (
  id uuid primary key default gen_random_uuid(),
  scheme text not null unique,
  rules jsonb not null default '{}',
  version int not null default 1
);

create index if not exists idx_cases_hospital on patient_cases(hospital_id, status);
create index if not exists idx_requests_case on hospital_requests(case_id, status);
create index if not exists idx_requests_urgent on hospital_requests(priority, status) where priority = 'urgent';

-- Status-order enforcement trigger
create or replace function enforce_case_status_order() returns trigger as $$
begin
  if old.status is distinct from new.status then
    if not (
      (old.status = 'incoming' and new.status in ('arrived','transferred')) or
      (old.status = 'arrived' and new.status in ('admitted','in_treatment','transferred')) or
      (old.status = 'admitted' and new.status in ('in_treatment','discharged','transferred')) or
      (old.status = 'in_treatment' and new.status in ('in_ot_icu','discharged','transferred')) or
      (old.status = 'in_ot_icu' and new.status in ('in_treatment','discharged','transferred'))
    ) then
      raise exception 'invalid case status transition: % -> %', old.status, new.status;
    end if;
  end if;
  return new;
end $$ language plpgsql;

drop trigger if exists trg_case_status_order on patient_cases;
create trigger trg_case_status_order before update on patient_cases
  for each row execute function enforce_case_status_order();

-- RLS: demo-open; tighten to hospital_id = staff's hospital when auth wired
alter table hospital_staff enable row level security;
alter table patient_cases enable row level security;
alter table hospital_requests enable row level security;
alter table case_notes enable row level security;
alter table case_documents enable row level security;
alter table accident_records enable row level security;
alter table scheme_rules enable row level security;

do $$
declare t text;
begin
  foreach t in array array['hospital_staff','patient_cases','hospital_requests','case_notes','case_documents','accident_records','scheme_rules'] loop
    execute format('drop policy if exists demo_all on %I', t);
    execute format('create policy demo_all on %I for all using (true) with check (true)', t);
  end loop;
end $$;
