-- New Supabase projects don't grant table access to the API roles by default, so grant exactly what the
-- game needs. Row-level security policies still decide which rows each player can touch.
grant select on public.profiles to authenticated;
grant select, delete on public.friendships to authenticated;
grant update (status) on public.friendships to authenticated;
grant select, insert, update on public.saves to authenticated;
grant select on public.scores to authenticated;

-- One-off cleanup: two throwaway test accounts left behind by a failed test run on 2026-12-14.
delete from auth.users
where email ~ '^test_[ab][0-9]{3}@players\.turbolanes\.invalid$'
  and created_at < '2026-12-15';
