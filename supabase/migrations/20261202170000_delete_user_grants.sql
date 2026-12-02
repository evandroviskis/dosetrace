-- Account deletion (delete-user, run as service_role) must be able to erase every row of the account.
-- Found 2026-12-02 while testing the AP9 change on a throwaway test account: service_role had only
-- SELECT on team_messages (since the A-163 migration, 2026-10-22), so EVERY account deletion failed
-- with "permission denied for table team_messages" after delete-user started naming that table.
-- creator_attributions and rc_events (creators program, 2026-11-20) had the same gap.
-- Only service_role gets DELETE; nothing changes for app users (authenticated / anon).
grant delete on table public.team_messages to service_role;
grant delete on table public.creator_attributions to service_role;
grant delete on table public.rc_events to service_role;
