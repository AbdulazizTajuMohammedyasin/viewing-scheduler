-- Applicant links ("magic links"): an applicant has no login. They get an email
-- with a link that lets them see, confirm, reschedule or cancel one viewing.
--
-- How a link is protected:
-- - The token is 32 random bytes from the database's secure random generator,
--   written as 43 URL-safe characters. Guessing one is not feasible.
-- - Only its SHA-256 hash is stored. Someone who can read the table (a backup,
--   a leaked dump) still cannot build a working link from it.
-- - A link works only while: it has not been replaced by a newer link for the
--   same viewing, it is less than 14 days old, the viewing is still scheduled,
--   and the viewing has not started yet. The last two are checked live, so a
--   viewing moved to a later time keeps its link valid until the new start.
-- - The token is the only input. The functions below look up the one viewing
--   it belongs to and can change nothing else: no viewing id, agency id or
--   applicant id is accepted from the caller.
-- - Every failure (unknown, edited, replaced, expired, cancelled, started)
--   gives the same answer, so trying tokens reveals nothing:
--   PT404 -> 404 "This link is not valid or has expired."

-- Set when the applicant confirms they will attend. Cleared when the viewing
-- moves to another time (they confirmed the old time, not the new one).
alter table public.viewings add column applicant_confirmed_at timestamptz;

-- In app_private, which the API does not expose. RLS is on with no policies and
-- no grants as a second layer: no API role can read or write it, only the
-- functions below (running as their owner) can.
create table app_private.viewing_links (
  id          uuid primary key default gen_random_uuid(),
  viewing_id  uuid not null references public.viewings (id) on delete cascade,
  token_hash  bytea not null unique check (octet_length(token_hash) = 32),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);

create index viewing_links_viewing_idx on app_private.viewing_links (viewing_id);

alter table app_private.viewing_links enable row level security;
revoke all on table app_private.viewing_links from public, anon, authenticated;

-- Clears the applicant's confirmation when a viewing moves to another time,
-- whoever moves it. An update that sets the confirmation itself (the applicant
-- rescheduling through their link) keeps its own value.
create function app_private.reset_confirmation_on_move()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.starts_at is distinct from old.starts_at
     and new.applicant_confirmed_at is not distinct from old.applicant_confirmed_at then
    new.applicant_confirmed_at := null;
  end if;
  return new;
end;
$$;

revoke all on function app_private.reset_confirmation_on_move() from public;

create trigger viewings_reset_confirmation
  before update of starts_at on public.viewings
  for each row execute function app_private.reset_confirmation_on_move();

-- Internal helpers ----------------------------------------------------------------

create function app_private.raise_invalid_link()
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'This link is not valid or has expired.' using errcode = 'PT404';
end;
$$;

-- The viewing a token belongs to, if the link is currently valid; otherwise
-- the one "not valid" error. Does not lock. Callers assign the result to a
-- variable before using it (never call it inside a WHERE clause), so the
-- check always runs, whatever plan Postgres picks for the query.
create function app_private.link_viewing_id(p_token text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewing_id uuid;
begin
  -- Anything that is not a well-formed token is rejected before the lookup.
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    perform app_private.raise_invalid_link();
  end if;

  select l.viewing_id into v_viewing_id
  from app_private.viewing_links l
  join public.viewings v on v.id = l.viewing_id
  where l.token_hash = sha256(convert_to(p_token, 'UTF8'))
    and l.revoked_at is null
    and l.expires_at > now()
    and v.status = 'scheduled'
    and v.starts_at > now();
  if not found then
    perform app_private.raise_invalid_link();
  end if;
  return v_viewing_id;
end;
$$;

-- Locks the link's viewing for a change. The link is checked twice: first to
-- find the viewing, and again once the lock is held. While waiting for the
-- lock, staff may have replaced the link (issuing a new link locks the
-- viewing without changing it), cancelled the viewing or moved it. The second
-- check is a new statement, so it sees those committed changes; and with the
-- lock held, nobody can change the viewing until this transaction ends.
create function app_private.lock_link_viewing(p_token text)
returns public.viewings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viewing_id uuid := app_private.link_viewing_id(p_token);
  v_viewing    public.viewings;
begin
  select * into v_viewing from public.viewings where id = v_viewing_id for update;
  perform app_private.link_viewing_id(p_token);  -- check again, with the lock held
  return v_viewing;
end;
$$;

revoke all on function app_private.raise_invalid_link() from public;
revoke all on function app_private.link_viewing_id(text) from public;
revoke all on function app_private.lock_link_viewing(text) from public;

-- For staff: create a link -------------------------------------------------------

-- Creates a new link for a viewing and returns its token. This is the only
-- time the token exists in readable form; the caller puts it in the email.
-- Older links for the same viewing stop working. Admins for any viewing of
-- their agency, agents only for their own viewings.
create function public.issue_applicant_link(p_viewing_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agency_id uuid := app_private.require_staff();
  v_is_agent  boolean := app_private.current_app_role() = 'agent';
  v_viewing   public.viewings;
  v_token     text;
begin
  select * into v_viewing from public.viewings
  where id = p_viewing_id and agency_id = v_agency_id
    and (not v_is_agent or agent_id = auth.uid())
  for update;
  if not found then
    raise exception 'Viewing not found.' using errcode = 'PT404';
  end if;
  if v_viewing.status <> 'scheduled' or v_viewing.starts_at <= now() then
    raise exception 'Links can only be sent for upcoming viewings.';
  end if;

  update app_private.viewing_links set revoked_at = now()
  where viewing_id = v_viewing.id and revoked_at is null;

  -- base64url without padding: 32 bytes -> 43 characters.
  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
  insert into app_private.viewing_links (viewing_id, token_hash, expires_at)
  values (v_viewing.id, sha256(convert_to(v_token, 'UTF8')), now() + interval '14 days');
  return v_token;
end;
$$;

-- For applicants: everything takes only the token --------------------------------

-- What the applicant's page shows. Only what they need: no ids, no other
-- people's contact details, only the agent's first name.
create function public.applicant_viewing(p_token text)
returns table (
  starts_at        timestamptz,
  ends_at          timestamptz,
  confirmed_at     timestamptz,
  applicant_name   text,
  address_line     text,
  city             text,
  postcode         text,
  agency_name      text,
  agent_first_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewing_id uuid := app_private.link_viewing_id(p_token);
begin
  return query
  select v.starts_at, v.ends_at, v.applicant_confirmed_at,
         a.full_name, p.address_line, p.city, p.postcode,
         ag.name, split_part(btrim(pr.full_name), ' ', 1)
  from public.viewings v
  join public.applicants a  on a.id = v.applicant_id
  join public.properties p  on p.id = v.property_id
  join public.agencies ag   on ag.id = v.agency_id
  join public.profiles pr   on pr.id = v.agent_id
  where v.id = v_viewing_id;
end;
$$;

-- The applicant confirms they will attend. Confirming twice is harmless.
create function public.applicant_confirm(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viewing public.viewings := app_private.lock_link_viewing(p_token);
begin
  update public.viewings set applicant_confirmed_at = coalesce(applicant_confirmed_at, now())
  where id = v_viewing.id;
end;
$$;

-- The applicant cancels. The slot becomes free and the link stops working.
create function public.applicant_cancel(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viewing public.viewings := app_private.lock_link_viewing(p_token);
begin
  update public.viewings set status = 'cancelled' where id = v_viewing.id;
end;
$$;

-- The applicant moves the viewing to another time with the same agent and
-- property. Same rules as staff moves: working hours, the 30-minute grid, the
-- booking queue and the no-overlap constraints. Choosing the new time counts
-- as confirming it.
create function public.applicant_reschedule(p_token text, p_starts_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_viewing    public.viewings := app_private.lock_link_viewing(p_token);
  v_agent      public.profiles;
  v_constraint text;
begin
  select * into v_agent from public.profiles where id = v_viewing.agent_id;
  perform app_private.check_start_time(v_agent, p_starts_at);
  perform app_private.lock_booking_slot(v_viewing.agent_id, v_viewing.property_id);

  begin
    update public.viewings
    set starts_at = p_starts_at, ends_at = p_starts_at + interval '30 minutes',
        applicant_confirmed_at = now()
    where id = v_viewing.id;
  exception when exclusion_violation then
    get stacked diagnostics v_constraint = constraint_name;
    perform app_private.raise_slot_taken(v_constraint);
  end;
end;
$$;

-- Start times the applicant can move to on a UK calendar date: inside the
-- agent's working hours, in the future, and free for both the agent and the
-- property. The viewing's current time is left out.
create function public.applicant_free_times(p_token text, p_date date)
returns setof timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewing_id uuid := app_private.link_viewing_id(p_token);
  v_viewing    public.viewings;
  v_hours      public.agent_working_hours;
begin
  select * into v_viewing from public.viewings where id = v_viewing_id;
  if p_date is null then
    return;
  end if;
  select * into v_hours from public.agent_working_hours
  where agent_id = v_viewing.agent_id and weekday = extract(isodow from p_date);
  if not found then
    return;
  end if;

  return query
  select s.starts_at
  from (
    -- Every half hour from the start of the working day; the last one ends at
    -- the end of the working day. UK wall-clock time turned into an instant.
    select (p_date + v_hours.start_time + n * interval '30 minutes') at time zone 'Europe/London' as starts_at
    from generate_series(0, (extract(epoch from v_hours.end_time - v_hours.start_time) / 1800)::int - 1) n
  ) s
  where s.starts_at > now()
    and s.starts_at <> v_viewing.starts_at
    and not exists (
      select 1 from public.viewings o
      where o.status = 'scheduled'
        and o.id <> v_viewing.id
        and (o.agent_id = v_viewing.agent_id or o.property_id = v_viewing.property_id)
        and tstzrange(o.starts_at, o.ends_at, '[)') && tstzrange(s.starts_at, s.starts_at + interval '30 minutes', '[)')
    )
  order by s.starts_at;
end;
$$;

-- Staff call issue_applicant_link when logged in. The applicant functions are
-- the only functions in public that anon may call: an applicant has no login,
-- and the token is their only key.
revoke all on function public.issue_applicant_link(uuid) from public, anon;
grant execute on function public.issue_applicant_link(uuid) to authenticated;

revoke all on function public.applicant_viewing(text) from public;
revoke all on function public.applicant_confirm(text) from public;
revoke all on function public.applicant_cancel(text) from public;
revoke all on function public.applicant_reschedule(text, timestamptz) from public;
revoke all on function public.applicant_free_times(text, date) from public;
grant execute on function public.applicant_viewing(text) to anon, authenticated;
grant execute on function public.applicant_confirm(text) to anon, authenticated;
grant execute on function public.applicant_cancel(text) to anon, authenticated;
grant execute on function public.applicant_reschedule(text, timestamptz) to anon, authenticated;
grant execute on function public.applicant_free_times(text, date) to anon, authenticated;
