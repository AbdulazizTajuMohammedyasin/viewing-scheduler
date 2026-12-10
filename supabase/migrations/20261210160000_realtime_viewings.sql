-- Live calendar: publish changes to viewings through Supabase Realtime.
--
-- Realtime reads the database's change stream for the tables in this
-- publication. Before it sends a change to a subscriber, it checks the row
-- against that subscriber's row-level security policies, using their login
-- (JWT). So each browser only hears about viewings it is allowed to read
-- (admin: agency; agent: own diary; landlord: own properties), the same rule
-- as every other read. Viewings are never deleted (cancelling is an update),
-- so every change carries a row that can be checked.
alter publication supabase_realtime add table public.viewings;
