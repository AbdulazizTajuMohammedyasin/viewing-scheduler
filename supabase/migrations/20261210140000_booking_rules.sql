-- Booking rules: no double bookings, enforced by the database.
--
-- 1. Exclusion constraints. Two scheduled viewings may not overlap in time for
--    the same agent, nor for the same property. PostgreSQL checks this as part
--    of each insert or update, also when many arrive at the same moment: the
--    first one wins, every other one fails. No "check, then insert" in app code,
--    so there is no gap between the check and the write for a race to slip in.
-- 2. Every viewing lasts exactly 30 minutes and starts on the hour or half hour.
-- 3. Bookings are made through three functions (book, reschedule, cancel) that
--    check who may do what and the agent's working hours in UK time.
--
-- Errors the functions raise, and the HTTP status the API (PostgREST) returns:
--   PT409 -> 409  slot taken (an exclusion constraint fired)
--   P0001 -> 400  invalid request (past, outside working hours, off the grid ...)
--   42501 -> 403  not allowed for this role
--   PT404 -> 404  unknown id, or an id of another agency (same answer, so the
--                 response does not reveal that the record exists)

-- Weekend working hours (D-017): UK clocks change on Sundays.
alter table public.agent_working_hours drop constraint agent_working_hours_weekday_check;
alter table public.agent_working_hours
  add constraint agent_working_hours_weekday_check check (weekday between 1 and 7); -- ISO: 1 = Monday … 7 = Sunday

-- Lets a GiST index (used by exclusion constraints) compare uuids with "=".
create extension if not exists btree_gist with schema extensions;

alter table public.viewings
  add constraint viewings_30_minutes
    check (ends_at = starts_at + interval '30 minutes'),
  -- Checked in UTC so the result does not depend on the session's time zone.
  -- UK offsets are whole hours, so :00/:30 in UTC is :00/:30 in UK time.
  add constraint viewings_on_half_hour
    check (date_trunc('minute', starts_at at time zone 'UTC') = (starts_at at time zone 'UTC')
           and extract(minute from starts_at at time zone 'UTC') in (0, 30)),
  add constraint viewings_no_agent_overlap
    exclude using gist (agent_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
    where (status = 'scheduled'),
  add constraint viewings_no_property_overlap
    exclude using gist (property_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
    where (status = 'scheduled');

-- Internal helpers ----------------------------------------------------------------
-- In app_private (not exposed by the API). Only the booking functions below call
-- them, running as their owner, so nobody else gets EXECUTE.

-- The caller's agency, for staff (admin/agent) only.
create function app_private.require_staff()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app_private.current_app_role();
begin
  if v_role is null then
    raise exception 'Your account is not linked to an agency.' using errcode = '42501';
  elsif v_role = 'landlord' then
    raise exception 'Landlords have read-only access and cannot change viewings.' using errcode = '42501';
  end if;
  return app_private.current_agency_id();
end;
$$;

-- An agent of the given agency, or "not found".
create function app_private.require_agent(p_agency_id uuid, p_agent_id uuid)
returns public.profiles
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_agent public.profiles;
begin
  select * into v_agent from public.profiles
  where id = p_agent_id and agency_id = p_agency_id and role = 'agent';
  if not found then
    raise exception 'Agent not found.' using errcode = 'PT404';
  end if;
  return v_agent;
end;
$$;

-- A start time is bookable for this agent: in the future, on the half hour,
-- and the whole 30 minutes inside the agent's working hours on that UK day.
create function app_private.check_start_time(p_agent public.profiles, p_starts_at timestamptz)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_local     timestamp := p_starts_at at time zone 'Europe/London';
  v_local_end timestamp := (p_starts_at + interval '30 minutes') at time zone 'Europe/London';
  v_hours     public.agent_working_hours;
begin
  if p_starts_at is null then
    raise exception 'Choose a start time.';
  end if;
  if p_starts_at <= now() then
    raise exception 'Viewings can only be booked for a time in the future.';
  end if;
  if extract(minute from v_local) not in (0, 30) or extract(second from v_local) <> 0 then
    raise exception 'Viewings start on the hour or half hour.';
  end if;

  select * into v_hours from public.agent_working_hours
  where agent_id = p_agent.id and weekday = extract(isodow from v_local);
  if not found then
    raise exception '% does not work on %s.', p_agent.full_name, trim(to_char(v_local, 'Day'));
  end if;
  if v_local::time < v_hours.start_time
     or v_local_end::date <> v_local::date
     or v_local_end::time > v_hours.end_time then
    raise exception '% works % to % (UK time) on %s.',
      p_agent.full_name, to_char(v_hours.start_time, 'HH24:MI'), to_char(v_hours.end_time, 'HH24:MI'),
      trim(to_char(v_local, 'Day'));
  end if;
end;
$$;

-- Turns an exclusion-constraint failure into a clear 409 message.
create function app_private.raise_slot_taken(p_constraint text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_constraint = 'viewings_no_agent_overlap' then
    raise exception 'This agent already has a viewing at that time.' using errcode = 'PT409';
  elsif p_constraint = 'viewings_no_property_overlap' then
    raise exception 'This property already has a viewing at that time.' using errcode = 'PT409';
  end if;
  raise exception 'That time is no longer available.' using errcode = 'PT409';
end;
$$;

revoke all on function app_private.require_staff() from public;
revoke all on function app_private.require_agent(uuid, uuid) from public;
revoke all on function app_private.check_start_time(public.profiles, timestamptz) from public;
revoke all on function app_private.raise_slot_taken(text) from public;

-- Booking functions (the API: POST /rest/v1/rpc/<name>) -----------------------------

-- Books a viewing. Admins book for any agent of their agency, agents only for
-- themselves. The applicant is found by email within the agency, or created.
create function public.book_viewing(
  p_property_id     uuid,
  p_agent_id        uuid,
  p_starts_at       timestamptz,
  p_applicant_name  text,
  p_applicant_email text,
  p_applicant_phone text default null
)
returns public.viewings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agency_id    uuid := app_private.require_staff();
  v_agent        public.profiles;
  v_applicant_id uuid;
  v_viewing      public.viewings;
  v_constraint   text;
begin
  if app_private.current_app_role() = 'agent' and p_agent_id is distinct from auth.uid() then
    raise exception 'Agents can only book viewings into their own diary.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.properties where id = p_property_id and agency_id = v_agency_id) then
    raise exception 'Property not found.' using errcode = 'PT404';
  end if;
  v_agent := app_private.require_agent(v_agency_id, p_agent_id);
  perform app_private.check_start_time(v_agent, p_starts_at);

  if coalesce(btrim(p_applicant_name), '') = '' then
    raise exception 'Enter the applicant''s name.';
  end if;
  if coalesce(p_applicant_email, '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter a valid email address for the applicant.';
  end if;

  -- One applicant record per email per agency; an existing record is kept as is.
  insert into public.applicants (agency_id, full_name, email, phone)
  values (v_agency_id, btrim(p_applicant_name), btrim(p_applicant_email), nullif(btrim(p_applicant_phone), ''))
  on conflict (agency_id, lower(email)) do update set email = public.applicants.email
  returning id into v_applicant_id;

  begin
    insert into public.viewings (agency_id, property_id, agent_id, applicant_id, starts_at, ends_at)
    values (v_agency_id, p_property_id, p_agent_id, v_applicant_id, p_starts_at, p_starts_at + interval '30 minutes')
    returning * into v_viewing;
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    perform app_private.raise_slot_taken(v_constraint);
  end;
  return v_viewing;
end;
$$;

-- Moves a viewing to another time and, for admins, optionally another agent.
create function public.reschedule_viewing(
  p_viewing_id uuid,
  p_starts_at  timestamptz,
  p_agent_id   uuid default null
)
returns public.viewings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agency_id  uuid := app_private.require_staff();
  v_is_agent   boolean := app_private.current_app_role() = 'agent';
  v_viewing    public.viewings;
  v_agent      public.profiles;
  v_constraint text;
begin
  select * into v_viewing from public.viewings
  where id = p_viewing_id and agency_id = v_agency_id
    and (not v_is_agent or agent_id = auth.uid())   -- agents only see their own diary
  for update;
  if not found then
    raise exception 'Viewing not found.' using errcode = 'PT404';
  end if;
  if v_viewing.status = 'cancelled' then
    raise exception 'This viewing has been cancelled and cannot be moved.';
  end if;
  if v_viewing.starts_at <= now() then
    raise exception 'Past viewings cannot be changed.';
  end if;
  if v_is_agent and p_agent_id is not null and p_agent_id <> auth.uid() then
    raise exception 'Agents cannot hand a viewing to another agent.' using errcode = '42501';
  end if;

  v_agent := app_private.require_agent(v_agency_id, coalesce(p_agent_id, v_viewing.agent_id));
  perform app_private.check_start_time(v_agent, p_starts_at);

  begin
    update public.viewings
    set starts_at = p_starts_at, ends_at = p_starts_at + interval '30 minutes', agent_id = v_agent.id
    where id = v_viewing.id
    returning * into v_viewing;
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    perform app_private.raise_slot_taken(v_constraint);
  end;
  return v_viewing;
end;
$$;

-- Cancels a viewing; its slot becomes free. Cancelling twice is harmless.
create function public.cancel_viewing(p_viewing_id uuid)
returns public.viewings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agency_id uuid := app_private.require_staff();
  v_is_agent  boolean := app_private.current_app_role() = 'agent';
  v_viewing   public.viewings;
begin
  select * into v_viewing from public.viewings
  where id = p_viewing_id and agency_id = v_agency_id
    and (not v_is_agent or agent_id = auth.uid())
  for update;
  if not found then
    raise exception 'Viewing not found.' using errcode = 'PT404';
  end if;
  if v_viewing.status = 'cancelled' then
    return v_viewing;
  end if;
  if v_viewing.starts_at <= now() then
    raise exception 'Past viewings cannot be changed.';
  end if;

  update public.viewings set status = 'cancelled' where id = v_viewing.id
  returning * into v_viewing;
  return v_viewing;
end;
$$;

-- Supabase lets anon and authenticated execute every new function in public by
-- default. Only logged-in users may call these (and the functions then check
-- the role themselves).
revoke all on function public.book_viewing(uuid, uuid, timestamptz, text, text, text) from public, anon;
revoke all on function public.reschedule_viewing(uuid, timestamptz, uuid) from public, anon;
revoke all on function public.cancel_viewing(uuid) from public, anon;
grant execute on function public.book_viewing(uuid, uuid, timestamptz, text, text, text) to authenticated;
grant execute on function public.reschedule_viewing(uuid, timestamptz, uuid) to authenticated;
grant execute on function public.cancel_viewing(uuid) to authenticated;
