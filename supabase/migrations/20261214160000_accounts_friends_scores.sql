-- Turbo Lanes: player accounts, friends, cloud saves and a friends leaderboard.
--
-- Players are children, so we keep as little data as possible:
--   * a username (no real name, no real email; sign-in uses a made-up address built from the username)
--   * game progress and race scores
-- A username is only visible to the player, to accepted friends, and to someone with a pending
-- friend request to or from them. Nobody can list or search all players.

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Every new auth user gets a profile from the username passed at sign-up.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uname text := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
begin
  if uname !~ '^[a-z0-9_]{3,16}$' then
    raise exception 'Usernames are 3 to 16 letters, numbers or _';
  end if;
  insert into public.profiles (id, username) values (new.id, uname);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- friendships
create table public.friendships (
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index friendships_addressee_idx on public.friendships (addressee);
alter table public.friendships enable row level security;

create policy "see own friendships" on public.friendships
  for select to authenticated using ((select auth.uid()) in (requester, addressee));
-- Only the person who received a request can accept it.
create policy "accept requests sent to me" on public.friendships
  for update to authenticated
  using (addressee = (select auth.uid()) and status = 'pending')
  with check (addressee = (select auth.uid()) and status = 'accepted');
-- Either side can decline, cancel or unfriend.
create policy "remove own friendships" on public.friendships
  for delete to authenticated using ((select auth.uid()) in (requester, addressee));
-- No insert policy: requests are only created through send_friend_request().

-- true when a and b are friends (accepted)
create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a)))
$$;

-- true when a and b have any friendship row (pending or accepted)
create function public.are_connected(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.friendships f
    where (f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
$$;

create policy "see self and connected players" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.are_connected((select auth.uid()), id));

-- Send a friend request by exact username. If they already asked you, this accepts it.
create function public.send_friend_request(target_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  select id into them from public.profiles where username = lower(trim(target_username));
  if them is null then raise exception 'No player called %', lower(trim(target_username)); end if;
  if them = me then raise exception 'That is you!'; end if;
  if exists (select 1 from public.friendships where requester = them and addressee = me) then
    update public.friendships set status = 'accepted' where requester = them and addressee = me;
    return 'accepted';
  end if;
  if exists (select 1 from public.friendships where requester = me and addressee = them) then
    return 'already_sent';
  end if;
  if (select count(*) from public.friendships where requester = me and status = 'pending') >= 20 then
    raise exception 'Too many requests waiting. Ask your friends to accept first.';
  end if;
  insert into public.friendships (requester, addressee) values (me, them);
  return 'sent';
end $$;

-- ---------------------------------------------------------------- cloud saves
create table public.saves (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  check (pg_column_size(data) < 65536)
);
alter table public.saves enable row level security;
create policy "own save: read" on public.saves for select to authenticated using (user_id = (select auth.uid()));
create policy "own save: insert" on public.saves for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own save: update" on public.saves for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- scores (best per circuit + level)
create table public.scores (
  user_id uuid not null references public.profiles (id) on delete cascade,
  circuit text not null check (circuit ~ '^[a-z]{1,16}$'),
  level int not null check (level between 1 and 10),
  score int not null check (score between 0 and 100000),
  car text not null default '' check (length(car) <= 24),
  created_at timestamptz not null default now(),
  primary key (user_id, circuit, level)
);
alter table public.scores enable row level security;
create policy "see own and friends' scores" on public.scores
  for select to authenticated
  using (user_id = (select auth.uid()) or public.are_friends((select auth.uid()), user_id));
-- No insert/update policy: scores go through submit_score(), which keeps only your best.

create function public.submit_score(p_circuit text, p_level int, p_score int, p_car text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  best int;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  insert into public.scores (user_id, circuit, level, score, car)
  values (me, p_circuit, p_level, p_score, coalesce(p_car, ''))
  on conflict (user_id, circuit, level) do update
    set score = excluded.score, car = excluded.car, created_at = now()
    where public.scores.score < excluded.score;
  select score into best from public.scores where user_id = me and circuit = p_circuit and level = p_level;
  return best;
end $$;

-- Leaderboard for you and your friends: top single-race scores.
create function public.friends_leaderboard(max_rows int default 20)
returns table (username text, circuit text, level int, score int, car text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select p.username, s.circuit, s.level, s.score, s.car, s.user_id = auth.uid()
  from public.scores s
  join public.profiles p on p.id = s.user_id
  where auth.uid() is not null
    and (s.user_id = auth.uid() or public.are_friends(auth.uid(), s.user_id))
  order by s.score desc, s.created_at
  limit least(greatest(max_rows, 1), 50)
$$;

-- Lets a player delete their own account and everything in it.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.are_friends(uuid, uuid) from public, anon;
revoke all on function public.are_connected(uuid, uuid) from public, anon;
revoke all on function public.send_friend_request(text) from public, anon;
revoke all on function public.submit_score(text, int, int, text) from public, anon;
revoke all on function public.friends_leaderboard(int) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;
grant execute on function public.are_connected(uuid, uuid) to authenticated;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.submit_score(text, int, int, text) to authenticated;
grant execute on function public.friends_leaderboard(int) to authenticated;
grant execute on function public.delete_my_account() to authenticated;

revoke all on public.profiles, public.friendships, public.saves, public.scores from anon;
