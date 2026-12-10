-- Agency isolation: who may read which rows.
--
-- Two layers, both enforced by PostgreSQL for every query that arrives through
-- the Supabase API (the API runs each query as the logged-in user's database
-- role, `authenticated`, or as `anon` without a login):
--
-- 1. Table privileges decide which operations a role may use at all.
--    Supabase grants anon and authenticated every privilege on new tables in
--    `public`. We take those away: anon gets nothing, authenticated may only
--    SELECT. Writes arrive later through dedicated database functions (booking
--    in M2), which check the rules themselves. This also removes TRUNCATE,
--    which row-level security does not cover.
--
-- 2. Row-level security policies decide which rows a SELECT returns. A row
--    that no policy allows is simply not there for that user: asking for it by
--    id returns nothing.
--
-- Who sees what (D-013):
--   admin    everything in their agency
--   agent    their agency's properties, applicants, people and working hours;
--            only their own viewings
--   landlord their own properties and the viewings of those properties, their
--            own profile and the agency's staff; no applicants (contact
--            details), no working hours, no other landlords
-- A login without a profile (no agency) sees nothing.
--
-- The service_role key (server only, never in the browser) bypasses RLS; it
-- is used for seeding and tests.

-- Helper functions -------------------------------------------------------------
-- Kept in a schema the API does not expose (PGRST_DB_SCHEMAS = public,
-- graphql_public), so they cannot be called as API endpoints.
create schema app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

-- The logged-in user's agency and role, from their profile. SECURITY DEFINER:
-- the function runs as its owner, which is not subject to RLS, so reading
-- `profiles` here does not re-apply the `profiles` policy (that would loop).
-- `search_path = ''` stops anyone from substituting their own objects for the
-- ones named here.
create function app_private.current_agency_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.agency_id from public.profiles p where p.id = auth.uid()
$$;

create function app_private.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

revoke all on function app_private.current_agency_id() from public;
revoke all on function app_private.current_app_role() from public;
grant execute on function app_private.current_agency_id() to authenticated;
grant execute on function app_private.current_app_role() to authenticated;

-- Table privileges ---------------------------------------------------------------
revoke all on public.agencies, public.profiles, public.properties,
              public.agent_working_hours, public.applicants, public.viewings
  from anon, authenticated;
grant select on public.agencies, public.profiles, public.properties,
                public.agent_working_hours, public.applicants, public.viewings
  to authenticated;

-- Policies -----------------------------------------------------------------------
-- Function calls are wrapped in (select ...) so PostgreSQL evaluates them once
-- per query instead of once per row.

create policy agencies_select_own on public.agencies
  for select to authenticated
  using (id = (select app_private.current_agency_id()));

create policy profiles_select on public.profiles
  for select to authenticated
  using (
    agency_id = (select app_private.current_agency_id())
    and (
      (select app_private.current_app_role()) in ('admin', 'agent')
      -- landlords: themselves and the agency's staff, not other landlords
      or id = (select auth.uid())
      or role in ('admin', 'agent')
    )
  );

create policy properties_select on public.properties
  for select to authenticated
  using (
    agency_id = (select app_private.current_agency_id())
    and (
      (select app_private.current_app_role()) in ('admin', 'agent')
      or landlord_id = (select auth.uid())
    )
  );

create policy agent_working_hours_select on public.agent_working_hours
  for select to authenticated
  using (
    agency_id = (select app_private.current_agency_id())
    and (select app_private.current_app_role()) in ('admin', 'agent')
  );

create policy applicants_select on public.applicants
  for select to authenticated
  using (
    agency_id = (select app_private.current_agency_id())
    and (select app_private.current_app_role()) in ('admin', 'agent')
  );

create policy viewings_select on public.viewings
  for select to authenticated
  using (
    agency_id = (select app_private.current_agency_id())
    and (
      (select app_private.current_app_role()) = 'admin'
      or (
        (select app_private.current_app_role()) = 'agent'
        and agent_id = (select auth.uid())
      )
      or (
        (select app_private.current_app_role()) = 'landlord'
        and exists (
          select 1 from public.properties p
          where p.agency_id = viewings.agency_id
            and p.id = viewings.property_id
            and p.landlord_id = (select auth.uid())
        )
      )
    )
  );
