-- Core schema: agencies, people, properties, working hours, applicants, viewings.
--
-- Agency isolation starts here, in the table design:
-- - Every table carries its own agency_id.
-- - References between tables include agency_id, e.g. a viewing points at
--   (agency_id, property_id), not just property_id. A row can therefore only
--   reference rows of its own agency; a viewing that mixes Agency A's property
--   with Agency B's agent cannot be stored.
-- - Where a reference needs a particular role (a viewing's agent, a property's
--   landlord), the referencing table has a fixed generated column holding that
--   role, and the reference includes it. The database then rejects, for
--   example, a landlord as a viewing's agent, and also rejects changing the role
--   of a person who is still referenced in that role.
--
-- Times: timestamptz is stored in UTC. Working hours are UK local wall-clock
-- times (Europe/London), so 09:00 stays 09:00 across clock changes.

create type public.app_role as enum ('admin', 'agent', 'landlord');
create type public.viewing_status as enum ('scheduled', 'cancelled');

create table public.agencies (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

-- One row per login user (auth.users). A user belongs to exactly one agency.
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  agency_id  uuid not null references public.agencies (id) on delete cascade,
  role       public.app_role not null,
  full_name  text not null check (btrim(full_name) <> ''),
  created_at timestamptz not null default now(),
  -- Target for agency- and role-checked references from other tables.
  unique (agency_id, id, role)
);

create index profiles_agency_id_idx on public.profiles (agency_id);

create table public.properties (
  id            uuid primary key default gen_random_uuid(),
  agency_id     uuid not null references public.agencies (id) on delete cascade,
  landlord_id   uuid not null,
  landlord_role public.app_role not null generated always as ('landlord'::public.app_role) stored,
  address_line  text not null check (btrim(address_line) <> ''),
  city          text not null check (btrim(city) <> ''),
  postcode      text not null check (btrim(postcode) <> ''),
  -- Used to estimate travel time between viewings (no maps API).
  latitude      double precision not null check (latitude between -90 and 90),
  longitude     double precision not null check (longitude between -180 and 180),
  created_at    timestamptz not null default now(),
  unique (agency_id, id),
  foreign key (agency_id, landlord_id, landlord_role)
    references public.profiles (agency_id, id, role)
);

create index properties_landlord_idx on public.properties (agency_id, landlord_id);

-- One working period per agent per weekday, in UK local time.
create table public.agent_working_hours (
  agency_id  uuid not null,
  agent_id   uuid not null,
  agent_role public.app_role not null generated always as ('agent'::public.app_role) stored,
  weekday    smallint not null check (weekday between 1 and 5), -- ISO: 1 = Monday … 5 = Friday
  start_time time not null,
  end_time   time not null,
  check (start_time < end_time),
  primary key (agent_id, weekday),
  foreign key (agency_id, agent_id, agent_role)
    references public.profiles (agency_id, id, role) on delete cascade
);

-- People who book viewings. They have no login; one record per email per agency.
create table public.applicants (
  id         uuid primary key default gen_random_uuid(),
  agency_id  uuid not null references public.agencies (id) on delete cascade,
  full_name  text not null check (btrim(full_name) <> ''),
  email      text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone      text,
  created_at timestamptz not null default now(),
  unique (agency_id, id)
);

create unique index applicants_agency_email_key on public.applicants (agency_id, lower(email));

create table public.viewings (
  id           uuid primary key default gen_random_uuid(),
  agency_id    uuid not null references public.agencies (id) on delete cascade,
  property_id  uuid not null,
  agent_id     uuid not null,
  agent_role   public.app_role not null generated always as ('agent'::public.app_role) stored,
  applicant_id uuid not null,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  status       public.viewing_status not null default 'scheduled',
  created_at   timestamptz not null default now(),
  check (starts_at < ends_at),
  foreign key (agency_id, property_id)
    references public.properties (agency_id, id),
  foreign key (agency_id, agent_id, agent_role)
    references public.profiles (agency_id, id, role),
  foreign key (agency_id, applicant_id)
    references public.applicants (agency_id, id)
);

create index viewings_agency_starts_idx   on public.viewings (agency_id, starts_at);
create index viewings_agent_starts_idx    on public.viewings (agent_id, starts_at);
create index viewings_property_starts_idx on public.viewings (property_id, starts_at);
create index viewings_applicant_idx       on public.viewings (agency_id, applicant_id);

-- Supabase grants the API roles (anon, authenticated) full rights on every new
-- table in public. Row-level security is switched on here, in the same
-- migration that creates the tables, so they are never open through the API:
-- with RLS on and no policies, API users see no rows and cannot write. The
-- access policies per role follow in the next migration.
alter table public.agencies            enable row level security;
alter table public.profiles            enable row level security;
alter table public.properties          enable row level security;
alter table public.agent_working_hours enable row level security;
alter table public.applicants          enable row level security;
alter table public.viewings            enable row level security;
