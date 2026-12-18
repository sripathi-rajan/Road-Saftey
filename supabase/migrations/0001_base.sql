-- SETU112 base schema (A1): minimal shared tables + RLS + Realtime.
-- Demo mode: open policies; tighten with auth.uid() role checks when auth is wired.

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('user','driver','hospital_staff','admin')),
  full_name text not null default '',
  blood_group text, dob date, aadhaar_last4 text,
  medical_conditions text, allergies text, medications text,
  vehicle jsonb not null default '{}', vehicle_insurance jsonb not null default '{}',
  health_insurance jsonb not null default '{}', insurance jsonb not null default '{}',
  relatives jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table if not exists hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null, lat double precision not null, lng double precision not null,
  trauma_level text not null check (trauma_level in ('L1','L2','PHC')),
  icu_beds int not null default 0, ventilators int not null default 0,
  ot_ready boolean not null default false, ct_ready boolean not null default false,
  blood_ready boolean not null default false, pm_rahat_active boolean not null default false,
  last_heartbeat timestamptz not null default now()
);

create table if not exists doctors_on_duty (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references hospitals(id) on delete cascade,
  specialty text not null, available_count int not null default 0,
  shift_end timestamptz not null default (now() + interval '8 hours'),
  updated_at timestamptz not null default now()
);

create table if not exists ambulances (
  id uuid primary key default gen_random_uuid(),
  unit_code text not null unique, type text not null check (type in ('ALS','BLS')),
  driver_id uuid, driver_name text,
  lat double precision not null, lng double precision not null,
  status text not null default 'idle' check (status in ('idle','assigned','on_scene','en_route','offline'))
);

create table if not exists incidents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid, lat double precision not null, lng double precision not null,
  source text not null default 'manual_sos' check (source in ('auto_crash','manual_sos')),
  status text not null default 'Reported' check (status in ('Reported','Dispatched','On Scene','En Route','Admitted','Closed')),
  severity text not null default 'moderate' check (severity in ('low','moderate','critical')),
  units_required int not null default 1, victims_count int,
  triage jsonb not null default '{}', shock_index double precision,
  mist jsonb not null default '{}',
  assigned_ambulance_ids uuid[] not null default '{}',
  assigned_hospital_id uuid references hospitals(id),
  required_specialties text[] not null default '{}',
  timestamps jsonb not null default '{}',
  patient_snapshot jsonb not null default '{}',
  crash_telemetry jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists scheme_packets (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references incidents(id) on delete cascade,
  hospital_id uuid references hospitals(id),
  eligible_schemes jsonb not null default '{}',
  pm_rahat jsonb not null default '{}', abha jsonb not null default '{}',
  tms_claim jsonb not null default '{}', edar jsonb not null default '{}',
  insurance_claim jsonb not null default '{}',
  documents text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','ready','submitted')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid, role text not null, action text not null,
  created_at timestamptz not null default now()
);

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid, lat double precision, lng double precision,
  category text not null, description text, photo_url text,
  status text not null default 'new' check (status in ('new','reviewed','resolved')),
  created_at timestamptz not null default now()
);

create index if not exists idx_incidents_status on incidents(status);

-- RLS open for demo
alter table profiles enable row level security;
alter table hospitals enable row level security;
alter table doctors_on_duty enable row level security;
alter table ambulances enable row level security;
alter table incidents enable row level security;
alter table scheme_packets enable row level security;
alter table audit_logs enable row level security;
alter table reports enable row level security;

do $$
declare t text;
begin
  foreach t in array array['profiles','hospitals','doctors_on_duty','ambulances','incidents','scheme_packets','audit_logs','reports'] loop
    execute format('drop policy if exists demo_all on %I', t);
    execute format('create policy demo_all on %I for all using (true) with check (true)', t);
  end loop;
end $$;
