-- Turbo Lanes: ghost laps for Time Trial.
--
-- Each player keeps their best lap per track (circuit + level + modifiers) as a "ghost": a small
-- recording of where their car was, about 2 KB of base64. Friends can download each other's ghosts
-- and race against them. Like scores, ghosts are only visible to the player and accepted friends.

create table public.ghosts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- e.g. 'meadow.l3' or 'neon.l7.night.mirror'
  track_key text not null check (length(track_key) <= 48 and track_key ~ '^[a-z]{1,16}\.l([1-9]|10)(\.[a-z]{1,8}){0,4}$'),
  lap_ms int not null check (lap_ms between 10000 and 600000),
  car text not null default '' check (car ~ '^[a-z]{0,16}$'),
  data text not null check (length(data) <= 12000 and data ~ '^[A-Za-z0-9+/=]*$'),
  created_at timestamptz not null default now(),
  primary key (user_id, track_key)
);
create index ghosts_track_idx on public.ghosts (track_key, lap_ms);
alter table public.ghosts enable row level security;

create policy "see own and friends' ghosts" on public.ghosts
  for select to authenticated
  using (user_id = (select auth.uid()) or public.are_friends((select auth.uid()), user_id));
-- No insert/update policy: ghosts go through submit_ghost(), which only keeps a faster lap.

create function public.submit_ghost(p_track text, p_lap_ms int, p_car text, p_data text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  best int;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  insert into public.ghosts (user_id, track_key, lap_ms, car, data)
  values (me, p_track, p_lap_ms, coalesce(p_car, ''), p_data)
  on conflict (user_id, track_key) do update
    set lap_ms = excluded.lap_ms, car = excluded.car, data = excluded.data, created_at = now()
    where public.ghosts.lap_ms > excluded.lap_ms;
  select lap_ms into best from public.ghosts where user_id = me and track_key = p_track;
  return best;
end $$;

-- Ghosts on one track for you and your friends, fastest first (with the recording, to race against).
create function public.friends_ghosts(p_track text)
returns table (username text, lap_ms int, car text, data text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select p.username, g.lap_ms, g.car, g.data, g.user_id = auth.uid()
  from public.ghosts g
  join public.profiles p on p.id = g.user_id
  where auth.uid() is not null
    and g.track_key = p_track
    and (g.user_id = auth.uid() or public.are_friends(auth.uid(), g.user_id))
  order by g.lap_ms, g.created_at
  limit 20
$$;

-- Fastest-laps board: who among you and your friends holds the record on each track (no recordings).
create function public.friends_fastest_laps()
returns table (track_key text, username text, lap_ms int, car text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select distinct on (g.track_key) g.track_key, p.username, g.lap_ms, g.car, g.user_id = auth.uid()
  from public.ghosts g
  join public.profiles p on p.id = g.user_id
  where auth.uid() is not null
    and (g.user_id = auth.uid() or public.are_friends(auth.uid(), g.user_id))
  order by g.track_key, g.lap_ms, g.created_at
  limit 200
$$;

-- ---------------------------------------------------------------- grants
revoke all on function public.submit_ghost(text, int, text, text) from public, anon;
revoke all on function public.friends_ghosts(text) from public, anon;
revoke all on function public.friends_fastest_laps() from public, anon;
grant execute on function public.submit_ghost(text, int, text, text) to authenticated;
grant execute on function public.friends_ghosts(text) to authenticated;
grant execute on function public.friends_fastest_laps() to authenticated;

revoke all on public.ghosts from anon;
grant select on public.ghosts to authenticated;
