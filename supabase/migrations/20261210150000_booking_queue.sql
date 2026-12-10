-- Booking functions: queue competing bookings instead of letting them deadlock.
--
-- What broke: the 20-requests test showed that simultaneous bookings for one
-- slot never produced a double booking (the exclusion constraints held), but
-- the losers sometimes did not get a quick 409. All 20 insert their row into the
-- constraint's index and wait for the first one to finish. When it commits, the
-- 19 others re-check, and one can find another loser's row (still in progress)
-- before the winner's and wait for that one, while that loser waits for it:
-- a deadlock. PostgreSQL resolves each deadlock only after deadlock_timeout
-- (1 s), the waits cascade, and requests ran into the 8 s statement timeout or
-- found the API's connection pool exhausted (HTTP 500/504 instead of 409).
--
-- Fix: before writing, a booking takes a transaction-level advisory lock for
-- the agent, then for the property (always in that order, one of each, so two
-- bookings can never wait for each other in a circle). Competing bookings for
-- the same agent or property now run one after the other; each sees only
-- finished rows and fails at once with the clean 409. The locks are released
-- automatically when the transaction ends. The exclusion constraints remain the
-- guarantee; the locks only make the losers fail fast and cleanly.

create function app_private.lock_booking_slot(p_agent_id uuid, p_property_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Two-number keys: 1 = agent, 2 = property; hashtext maps the uuid to an int.
  -- A hash collision only makes two unrelated bookings wait briefly for each other.
  perform pg_advisory_xact_lock(1, hashtext(p_agent_id::text));
  perform pg_advisory_xact_lock(2, hashtext(p_property_id::text));
end;
$$;

revoke all on function app_private.lock_booking_slot(uuid, uuid) from public;

create or replace function public.book_viewing(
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

  -- Queue behind other bookings for the same agent or property (see above).
  perform app_private.lock_booking_slot(p_agent_id, p_property_id);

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

create or replace function public.reschedule_viewing(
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

  -- Queue behind other bookings for the same agent or property (see above).
  perform app_private.lock_booking_slot(v_agent.id, v_viewing.property_id);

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
