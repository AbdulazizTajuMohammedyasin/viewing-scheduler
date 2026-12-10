-- Smart suggestions: the three best (agent, start time) options for a viewing
-- of one property on one UK date.
--
-- An option is offered only if a booking there would be accepted and the agent
-- can get there and away in time:
--   * inside the agent's working hours (UK time), 30 minutes, on the half hour,
--     in the future;
--   * no scheduled viewing of the agent or of the property overlaps it;
--   * travel: the agent's previous viewing that day ends early enough to travel
--     from there, and the next one starts late enough to travel on to it. The
--     first viewing of the day needs no travel before it (we do not know where
--     the agent starts their day).
--
-- Travel time is estimated from the straight-line distance between the two
-- properties at 15 km/h, plus a 10 minute buffer (parking, finding the door).
-- Between two viewings at the same property it is 0.
--
-- Ranking: least extra travel first, i.e. how much travel the new viewing adds
-- to the agent's day: travel(previous -> here) + travel(here -> next)
-- - travel(previous -> next). Ties go to the earlier time, then the agent's name.
--
-- Suggestions only advise; booking still goes through book_viewing, whose rules
-- and constraints stay the guarantee. The travel rule is not enforced on booking:
-- staff may still book a tighter slot deliberately.

-- Minutes to travel from one property to another (see above).
create function app_private.travel_minutes(p_from uuid, p_to uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_from = p_to then 0
    else ceil(
      -- Haversine distance in km (Earth radius 6371 km), at 15 km/h = 4 min per km.
      2 * 6371 * asin(sqrt(
        power(sin(radians(b.latitude - a.latitude) / 2), 2)
        + cos(radians(a.latitude)) * cos(radians(b.latitude))
          * power(sin(radians(b.longitude - a.longitude) / 2), 2)
      )) * 4
    )::integer + 10
  end
  from public.properties a, public.properties b
  where a.id = p_from and b.id = p_to;
$$;

revoke all on function app_private.travel_minutes(uuid, uuid) from public;

-- The top three options. Admins get options for every agent of their agency,
-- agents only for themselves; landlords are refused (require_staff).
create function public.suggest_viewings(p_property_id uuid, p_date date)
returns table (
  agent_id              uuid,
  agent_name            text,
  starts_at             timestamptz,
  travel_before_minutes integer,  -- null: first viewing of the agent's day
  travel_after_minutes  integer,  -- null: last viewing of the agent's day
  extra_travel_minutes  integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_agency_id uuid := app_private.require_staff();
  v_role      public.app_role := app_private.current_app_role();
begin
  if not exists (select 1 from public.properties p where p.id = p_property_id and p.agency_id = v_agency_id) then
    raise exception 'Property not found.' using errcode = 'PT404';
  end if;
  if p_date is null then
    raise exception 'Choose a date.';
  end if;

  return query
  with agents as (
    select a.id, a.full_name
    from public.profiles a
    where a.agency_id = v_agency_id
      and a.role = 'agent'
      and (v_role = 'admin' or a.id = auth.uid())
  ),
  slots as (
    -- Every half hour of each agent's working day; the last one ends at the end
    -- of the working day. UK wall-clock time turned into an instant, so a
    -- clock-change day is handled by the time zone rules.
    select ag.id as agent_id, ag.full_name,
           (p_date + h.start_time + n * interval '30 minutes') at time zone 'Europe/London' as starts_at
    from agents ag
    join public.agent_working_hours h on h.agent_id = ag.id and h.weekday = extract(isodow from p_date)
    cross join lateral generate_series(0, (extract(epoch from h.end_time - h.start_time) / 1800)::int - 1) n
  ),
  free as (
    select s.*
    from slots s
    where s.starts_at > now()
      and not exists (
        select 1 from public.viewings o
        where o.status = 'scheduled'
          and (o.agent_id = s.agent_id or o.property_id = p_property_id)
          and tstzrange(o.starts_at, o.ends_at, '[)') && tstzrange(s.starts_at, s.starts_at + interval '30 minutes', '[)')
      )
  ),
  neighbours as (
    -- The agent's viewings just before and just after the slot, on the same UK day.
    select f.*, prev.property_id as prev_property, prev.ends_at as prev_ends_at,
           nxt.property_id as next_property, nxt.starts_at as next_starts_at
    from free f
    left join lateral (
      select o.property_id, o.ends_at from public.viewings o
      where o.status = 'scheduled' and o.agent_id = f.agent_id
        and (o.starts_at at time zone 'Europe/London')::date = p_date
        and o.ends_at <= f.starts_at
      order by o.ends_at desc limit 1
    ) prev on true
    left join lateral (
      select o.property_id, o.starts_at from public.viewings o
      where o.status = 'scheduled' and o.agent_id = f.agent_id
        and (o.starts_at at time zone 'Europe/London')::date = p_date
        and o.starts_at >= f.starts_at + interval '30 minutes'
      order by o.starts_at limit 1
    ) nxt on true
  ),
  travel as (
    select nb.*,
           app_private.travel_minutes(nb.prev_property, p_property_id) as before_m,
           app_private.travel_minutes(p_property_id, nb.next_property) as after_m,
           app_private.travel_minutes(nb.prev_property, nb.next_property) as between_m
    from neighbours nb
  )
  select t.agent_id, t.full_name, t.starts_at, t.before_m, t.after_m,
         coalesce(t.before_m, 0) + coalesce(t.after_m, 0) - coalesce(t.between_m, 0)
  from travel t
  where (t.before_m is null or t.prev_ends_at + make_interval(mins => t.before_m) <= t.starts_at)
    and (t.after_m is null or t.starts_at + interval '30 minutes' + make_interval(mins => t.after_m) <= t.next_starts_at)
  order by 6, t.starts_at, t.full_name
  limit 3;
end;
$$;

revoke all on function public.suggest_viewings(uuid, date) from public, anon;
grant execute on function public.suggest_viewings(uuid, date) to authenticated;
