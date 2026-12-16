-- Turbo Lanes: friend lobbies for live multiplayer races.
--
-- A host starts a lobby and invites their friends (accepted friends only). Up to 4 players race the same
-- track, built on every device from a shared seed. Positions travel over Supabase Realtime on a private
-- channel "lobby:<lobby id>", which only joined members of that lobby can open (see the realtime policies
-- at the bottom). Other players' cars are see-through and can't crash into you.
--
-- All writes go through the functions below, so the rules (friends only, max 4, host-only settings)
-- can't be skipped by a modified game.

create table public.lobbies (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'racing')),
  circuit text not null default 'meadow' check (circuit ~ '^[a-z]{1,16}$'),
  level int not null default 1 check (level between 1 and 10),
  mods text[] not null default '{}' check (mods <@ array['night', 'rain', 'reverse', 'mirror']::text[]),
  equal_cars boolean not null default true,
  seed int not null default 0,
  race_no int not null default 0,
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.lobbies enable row level security;

create table public.lobby_members (
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  state text not null default 'invited' check (state in ('invited', 'joined')),
  finish_ms int check (finish_ms between 1000 and 3600000),
  finish_race int,
  created_at timestamptz not null default now(),
  primary key (lobby_id, user_id)
);
create index lobby_members_user_idx on public.lobby_members (user_id);
alter table public.lobby_members enable row level security;

create function public.in_lobby(p_lobby uuid, p_user uuid, p_joined_only boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lobby_members m
                 where m.lobby_id = p_lobby and m.user_id = p_user and (not p_joined_only or m.state = 'joined'))
$$;

create policy "see lobbies I'm in or invited to" on public.lobbies
  for select to authenticated using (public.in_lobby(id, (select auth.uid())));
create policy "see the members of my lobbies" on public.lobby_members
  for select to authenticated using (public.in_lobby(lobby_id, (select auth.uid())));

-- Leave a lobby (or turn down an invite). A leaving host hands the lobby to the next player; an empty lobby closes.
create function public.leave_lobby(p_lobby uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  next_host uuid;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  delete from public.lobby_members where lobby_id = p_lobby and user_id = me;
  if exists (select 1 from public.lobbies where id = p_lobby and host = me) then
    select user_id into next_host from public.lobby_members
      where lobby_id = p_lobby and state = 'joined' order by created_at limit 1;
    if next_host is null then
      delete from public.lobbies where id = p_lobby;
    else
      update public.lobbies set host = next_host, updated_at = now() where id = p_lobby;
    end if;
  end if;
end $$;

-- leave every lobby you have joined (you can only be in one at a time)
create function public.leave_all_lobbies(p_except uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l uuid;
begin
  for l in select lobby_id from public.lobby_members
           where user_id = auth.uid() and state = 'joined' and lobby_id is distinct from p_except loop
    perform public.leave_lobby(l);
  end loop;
end $$;

create function public.create_lobby() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  lid uuid;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  -- tidy up lobbies nobody has touched for a day
  delete from public.lobbies where updated_at < now() - interval '1 day';
  perform public.leave_all_lobbies();
  insert into public.lobbies (host) values (me) returning id into lid;
  insert into public.lobby_members (lobby_id, user_id, state) values (lid, me, 'joined');
  return lid;
end $$;

-- Invite a friend. Only the host invites, and only their accepted friends.
create function public.invite_to_lobby(p_lobby uuid, p_friend uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if not exists (select 1 from public.lobbies where id = p_lobby and host = me) then
    raise exception 'Only the host can invite players';
  end if;
  if not public.are_friends(me, p_friend) then raise exception 'You can only invite your friends'; end if;
  if (select count(*) from public.lobby_members where lobby_id = p_lobby) >= 8 then
    raise exception 'Too many invites waiting';
  end if;
  insert into public.lobby_members (lobby_id, user_id) values (p_lobby, p_friend) on conflict do nothing;
  update public.lobbies set updated_at = now() where id = p_lobby;
end $$;

create function public.join_lobby(p_lobby uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  h uuid;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if not exists (select 1 from public.lobby_members where lobby_id = p_lobby and user_id = me) then
    raise exception 'That invite has gone. Ask your friend to invite you again.';
  end if;
  select host into h from public.lobbies where id = p_lobby;
  -- the host may have stopped being your friend since the invite
  if h is null or (h <> me and not public.are_friends(me, h)) then
    delete from public.lobby_members where lobby_id = p_lobby and user_id = me;
    raise exception 'That invite has gone. Ask your friend to invite you again.';
  end if;
  if exists (select 1 from public.lobby_members where lobby_id = p_lobby and user_id = me and state = 'joined') then return; end if;
  if (select count(*) from public.lobby_members where lobby_id = p_lobby and state = 'joined') >= 4 then
    raise exception 'That lobby is full (4 players)';
  end if;
  perform public.leave_all_lobbies(p_lobby);
  update public.lobby_members set state = 'joined', created_at = now(), finish_ms = null, finish_race = null
    where lobby_id = p_lobby and user_id = me;
  update public.lobbies set updated_at = now() where id = p_lobby;
end $$;

-- The host picks the track and whether everyone drives an equal car.
create function public.set_lobby_track(p_lobby uuid, p_circuit text, p_level int, p_mods text[], p_equal boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.lobbies
    set circuit = p_circuit, level = p_level, mods = coalesce(p_mods, '{}'), equal_cars = coalesce(p_equal, true), updated_at = now()
    where id = p_lobby and host = auth.uid() and status = 'open';
  if not found then raise exception 'Only the host can change the track'; end if;
end $$;

-- The host starts a race: a fresh seed means a fresh obstacle layout, the same on every device.
create function public.start_lobby_race(p_lobby uuid) returns table (seed int, race_no int)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lobbies l where l.id = p_lobby and l.host = auth.uid()) then
    raise exception 'Only the host can start the race';
  end if;
  if (select count(*) from public.lobby_members m where m.lobby_id = p_lobby and m.state = 'joined') < 2 then
    raise exception 'Wait for at least one friend to join';
  end if;
  return query
    update public.lobbies l
      set status = 'racing', seed = 1 + floor(random() * 2000000000)::int, race_no = l.race_no + 1, started_at = now(), updated_at = now()
      where l.id = p_lobby
      returning l.seed, l.race_no;
end $$;

-- Record your finishing time. When everyone has finished (or 15 minutes have passed) the lobby opens again.
create function public.finish_lobby_race(p_lobby uuid, p_race int, p_ms int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  update public.lobby_members m set finish_ms = p_ms, finish_race = p_race
    from public.lobbies l
    where m.lobby_id = p_lobby and m.user_id = me and m.state = 'joined'
      and l.id = m.lobby_id and l.race_no = p_race and l.status = 'racing';
  update public.lobbies l set status = 'open', updated_at = now()
    where l.id = p_lobby and l.status = 'racing'
      and (l.started_at < now() - interval '15 minutes'
           or not exists (select 1 from public.lobby_members m
                          where m.lobby_id = p_lobby and m.state = 'joined' and m.finish_race is distinct from l.race_no));
end $$;

-- The host sends everyone back to the lobby (for example when someone left mid-race).
create function public.end_lobby_race(p_lobby uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.lobbies set status = 'open', updated_at = now() where id = p_lobby and host = auth.uid();
end $$;

-- Everything the lobby screen needs, in one call. Usernames are only shared inside the lobby.
create function public.lobby_state(p_lobby uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.in_lobby(p_lobby, auth.uid()) then (
    select jsonb_build_object(
      'id', l.id, 'host', l.host, 'status', l.status, 'circuit', l.circuit, 'level', l.level, 'mods', to_jsonb(l.mods),
      'equal', l.equal_cars, 'seed', l.seed, 'race_no', l.race_no, 'started_at', l.started_at,
      'members', coalesce((select jsonb_agg(jsonb_build_object(
          'id', m.user_id, 'username', p.username, 'state', m.state,
          'finish_ms', case when m.finish_race = l.race_no then m.finish_ms end) order by m.created_at)
        from public.lobby_members m join public.profiles p on p.id = m.user_id
        where m.lobby_id = l.id and (m.state = 'joined' or l.host = auth.uid() or m.user_id = auth.uid())), '[]'::jsonb))
    from public.lobbies l where l.id = p_lobby)
  end
$$;

-- Lobbies you have joined or been invited to, newest first.
create function public.my_lobbies()
returns table (lobby_id uuid, host_name text, state text, players int, is_host boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, p.username, m.state,
         (select count(*)::int from public.lobby_members x where x.lobby_id = l.id and x.state = 'joined'),
         l.host = auth.uid()
  from public.lobby_members m
  join public.lobbies l on l.id = m.lobby_id
  join public.profiles p on p.id = l.host
  where m.user_id = auth.uid() and l.updated_at > now() - interval '1 day'
  order by (m.state = 'joined') desc, l.updated_at desc
  limit 10
$$;

-- Unfriending someone also takes them out of any lobby you host, and you out of theirs.
create function public.drop_lobbies_on_unfriend() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.lobby_members m using public.lobbies l
    where l.id = m.lobby_id and m.state = 'invited'
      and ((l.host = old.requester and m.user_id = old.addressee) or (l.host = old.addressee and m.user_id = old.requester));
  return old;
end $$;
create trigger friendships_drop_lobby_invites after delete on public.friendships
  for each row execute function public.drop_lobbies_on_unfriend();

-- ---------------------------------------------------------------- realtime
-- Only joined members of a lobby may open its channel, to send and receive positions and presence.
create function public.lobby_topic_ok(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  lid uuid;
begin
  if p_topic !~ '^lobby:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  lid := substr(p_topic, 7)::uuid;
  return public.in_lobby(lid, auth.uid(), true);
end $$;

create policy "lobby members read their lobby channel" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension in ('broadcast', 'presence') and public.lobby_topic_ok((select realtime.topic())));
create policy "lobby members write their lobby channel" on realtime.messages
  for insert to authenticated
  with check (realtime.messages.extension in ('broadcast', 'presence') and public.lobby_topic_ok((select realtime.topic())));

-- ---------------------------------------------------------------- grants
revoke all on function public.in_lobby(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.leave_all_lobbies(uuid) from public, anon, authenticated;
revoke all on function public.drop_lobbies_on_unfriend() from public, anon, authenticated;
revoke all on function public.leave_lobby(uuid) from public, anon;
revoke all on function public.create_lobby() from public, anon;
revoke all on function public.invite_to_lobby(uuid, uuid) from public, anon;
revoke all on function public.join_lobby(uuid) from public, anon;
revoke all on function public.set_lobby_track(uuid, text, int, text[], boolean) from public, anon;
revoke all on function public.start_lobby_race(uuid) from public, anon;
revoke all on function public.finish_lobby_race(uuid, int, int) from public, anon;
revoke all on function public.end_lobby_race(uuid) from public, anon;
revoke all on function public.lobby_state(uuid) from public, anon;
revoke all on function public.my_lobbies() from public, anon;
revoke all on function public.lobby_topic_ok(text) from public, anon;
grant execute on function public.in_lobby(uuid, uuid, boolean) to authenticated; -- used by the RLS policies
grant execute on function public.leave_lobby(uuid) to authenticated;
grant execute on function public.create_lobby() to authenticated;
grant execute on function public.invite_to_lobby(uuid, uuid) to authenticated;
grant execute on function public.join_lobby(uuid) to authenticated;
grant execute on function public.set_lobby_track(uuid, text, int, text[], boolean) to authenticated;
grant execute on function public.start_lobby_race(uuid) to authenticated;
grant execute on function public.finish_lobby_race(uuid, int, int) to authenticated;
grant execute on function public.end_lobby_race(uuid) to authenticated;
grant execute on function public.lobby_state(uuid) to authenticated;
grant execute on function public.my_lobbies() to authenticated;
grant execute on function public.lobby_topic_ok(text) to authenticated;

revoke all on public.lobbies, public.lobby_members from anon;
grant select on public.lobbies, public.lobby_members to authenticated;
