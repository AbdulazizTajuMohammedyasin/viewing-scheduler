-- Audit log: who changed which viewing, how, and when. Agency admins can read
-- their own agency's entries; nobody can change or delete them.
--
-- - Written only by triggers, inside the same transaction as the change. A
--   change cannot happen without its log entry, and the app cannot forget to
--   write one: this holds for the staff forms, the applicant's link and any
--   other way the database functions are called.
-- - Each entry keeps a snapshot (who, what time, which property and agent),
--   so it stays readable when the viewing changes later or is removed.
-- - Who did it:
--     staff      the logged-in user (auth.uid()), by name
--     applicant  a request without a login. The only functions such a request
--                can call that change anything are the applicant-link
--                functions (pinned by tests/isolation.test.ts), so a change
--                made without a login was made through an applicant's link.
--     system     no API request at all: SQL run by the database owner, such as
--                the demo-data seed or tests.
-- - Append-only: the API roles get SELECT only (admins of the agency, through
--   row-level security), and a trigger refuses UPDATE, DELETE and TRUNCATE for
--   every role, the database owner included. The one exception is deleting a
--   whole agency, which removes its log with it (cascade).

create table public.audit_log (
  id          bigint generated always as identity primary key,
  agency_id   uuid not null references public.agencies (id) on delete cascade,
  occurred_at timestamptz not null default now(),
  actor_type  text not null check (actor_type in ('staff', 'applicant', 'system')),
  actor_id    uuid,                -- the staff member's profile id; null otherwise
  actor_name  text not null,
  action      text not null check (action in ('booked', 'moved', 'cancelled', 'confirmed', 'link_sent')),
  viewing_id  uuid not null,       -- no foreign key: the entry outlives the viewing
  -- Snapshot: {"property": ..., "after": {"starts_at", "agent"}, "before": {...}}
  details     jsonb not null
);

create index audit_log_agency_time_idx on public.audit_log (agency_id, occurred_at desc);
create index audit_log_viewing_idx on public.audit_log (viewing_id);

alter table public.audit_log enable row level security;

-- Supabase grants every API role full rights on new tables; take them back.
revoke all on table public.audit_log from anon, authenticated;
grant select on table public.audit_log to authenticated;

create policy audit_log_admin_read on public.audit_log
  for select to authenticated
  using (
    agency_id = (select app_private.current_agency_id())
    and (select app_private.current_app_role()) = 'admin'
  );

-- Append-only -----------------------------------------------------------------------

create function app_private.audit_log_is_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A delete started by deleting the agency (the foreign key's cascade runs as
  -- a trigger, so this one is nested) is allowed; nothing else is.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'The audit log cannot be changed or deleted.' using errcode = '42501';
end;
$$;

revoke all on function app_private.audit_log_is_append_only() from public;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function app_private.audit_log_is_append_only();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function app_private.audit_log_is_append_only();

-- Writing entries --------------------------------------------------------------------

-- Who is making the current change (see the header), as (type, id, name).
create function app_private.audit_actor(p_applicant_id uuid, out actor_type text, out actor_id uuid, out actor_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := current_setting('request.jwt.claims', true)::jsonb ->> 'role';
begin
  if auth.uid() is not null then
    actor_type := 'staff';
    actor_id := auth.uid();
    select coalesce(p.full_name, 'Unknown user') into actor_name from public.profiles p where p.id = auth.uid();
    actor_name := coalesce(actor_name, 'Unknown user');
  elsif v_role = 'anon' then
    actor_type := 'applicant';
    select a.full_name into actor_name from public.applicants a where a.id = p_applicant_id;
    actor_name := coalesce(actor_name, 'Applicant');
  else
    actor_type := 'system';
    actor_name := 'System';
  end if;
end;
$$;

-- The readable state of a viewing for an entry: time and agent.
create function app_private.audit_state(p_viewing public.viewings)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'starts_at', p_viewing.starts_at,
    'agent', (select full_name from public.profiles where id = p_viewing.agent_id)
  );
$$;

create function app_private.audit_property(p_property_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select address_line || ', ' || postcode from public.properties where id = p_property_id;
$$;

create function app_private.write_audit(p_viewing public.viewings, p_action text, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor record;
begin
  select * into v_actor from app_private.audit_actor(p_viewing.applicant_id);
  insert into public.audit_log (agency_id, actor_type, actor_id, actor_name, action, viewing_id, details)
  values (p_viewing.agency_id, v_actor.actor_type, v_actor.actor_id, v_actor.actor_name, p_action, p_viewing.id,
          jsonb_build_object('property', app_private.audit_property(p_viewing.property_id)) || p_details);
end;
$$;

-- One entry per meaningful change of a viewing. An update that changes nothing
-- the log cares about writes nothing.
create function app_private.audit_viewing_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform app_private.write_audit(new, 'booked', jsonb_build_object('after', app_private.audit_state(new)));
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    perform app_private.write_audit(new, 'cancelled', jsonb_build_object('before', app_private.audit_state(old)));
  elsif new.starts_at is distinct from old.starts_at or new.agent_id is distinct from old.agent_id then
    perform app_private.write_audit(new, 'moved', jsonb_build_object(
      'before', app_private.audit_state(old),
      'after', app_private.audit_state(new),
      'confirmed', new.applicant_confirmed_at is not null));
  elsif new.applicant_confirmed_at is not null and old.applicant_confirmed_at is null then
    perform app_private.write_audit(new, 'confirmed', jsonb_build_object('after', app_private.audit_state(new)));
  end if;
  return null;
end;
$$;

create trigger viewings_audit
  after insert or update on public.viewings
  for each row execute function app_private.audit_viewing_change();

-- A new applicant link was issued (and, by the app, emailed).
create function app_private.audit_link_sent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viewing public.viewings;
begin
  select * into v_viewing from public.viewings where id = new.viewing_id;
  perform app_private.write_audit(v_viewing, 'link_sent', jsonb_build_object('after', app_private.audit_state(v_viewing)));
  return null;
end;
$$;

create trigger viewing_links_audit
  after insert on app_private.viewing_links
  for each row execute function app_private.audit_link_sent();

revoke all on function app_private.audit_actor(uuid) from public;
revoke all on function app_private.audit_state(public.viewings) from public;
revoke all on function app_private.audit_property(uuid) from public;
revoke all on function app_private.write_audit(public.viewings, text, jsonb) from public;
revoke all on function app_private.audit_viewing_change() from public;
revoke all on function app_private.audit_link_sent() from public;
