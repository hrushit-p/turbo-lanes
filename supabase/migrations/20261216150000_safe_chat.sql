-- Turbo Lanes: safe chat for kids (aged 10 to 12).
--
--   * Quick phrases and emojis from a fixed list work for every signed-in player: in a friend lobby, and
--     one-to-one with an accepted friend.
--   * Typed chat is only one-to-one between accepted friends, and only when BOTH players have entered a
--     birth date that makes them 12 or older. The birth date (month and year only) can be entered once and
--     never changed. It is a self-declared check, not a verified one.
--   * Every typed message is checked here on the server: only plain letters, punctuation and emojis (no
--     numbers, so no phone numbers or addresses), no links, @names or app names, no bad words, 80 letters
--     at most, and a rate limit. Messages are deleted after 7 days.
--   * Players can block (hides the other player and ends the friendship) and report (also blocks).
--     Reports keep a copy of the recent conversation and are only visible to admins.
--
-- Messages reach players through Supabase Realtime: the server sends them to private topics
-- "inbox:<user id>" and "lobbychat:<lobby id>". Players can only read those topics, never write to them,
-- so nobody can push unchecked text to anyone.

-- ---------------------------------------------------------------- age (self-declared, set once)
create table public.player_ages (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  birth_month date not null check (birth_month = date_trunc('month', birth_month)::date and birth_month >= date '1990-01-01'),
  set_at timestamptz not null default now()
);
alter table public.player_ages enable row level security;
create policy "see own age" on public.player_ages for select to authenticated using (user_id = (select auth.uid()));

-- age in whole years, counting a birthday month as complete once that month starts
create function public.player_age(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select extract(year from age(date_trunc('month', now())::date, a.birth_month))::int
  from public.player_ages a where a.user_id = p_user
$$;
create function public.can_type_chat(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.player_age(p_user) >= 12, false)
$$;

create function public.set_birth_month(p_year int, p_month int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  d date;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if exists (select 1 from public.player_ages where user_id = me) then
    raise exception 'Your birthday is already saved and can''t be changed.';
  end if;
  if p_month not between 1 and 12 or p_year < 1990 then raise exception 'Please pick a real month and year'; end if;
  d := make_date(p_year, p_month, 1);
  if d > now()::date - interval '4 years' then raise exception 'Please pick a real month and year'; end if;
  insert into public.player_ages (user_id, birth_month) values (me, d);
  return public.player_age(me);
end $$;

-- ---------------------------------------------------------------- blocks
create table public.blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  blocked_name text not null default '', -- so you can still see who you blocked (their profile is hidden once you aren't friends)
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index blocks_blocked_idx on public.blocks (blocked);
alter table public.blocks enable row level security;
create policy "see who I blocked" on public.blocks for select to authenticated using (blocker = (select auth.uid()));
create policy "unblock" on public.blocks for delete to authenticated using (blocker = (select auth.uid()));

create function public.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;

-- Block a player: ends the friendship and any pending request, and splits any lobby you share.
create function public.block_player(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  l uuid;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if p_user = me then raise exception 'That is you!'; end if;
  if not public.are_connected(me, p_user)
     and not exists (select 1 from public.lobby_members a join public.lobby_members b using (lobby_id) where a.user_id = me and b.user_id = p_user) then
    raise exception 'You can only block players you know';
  end if;
  insert into public.blocks (blocker, blocked, blocked_name) values (me, p_user, coalesce((select username from public.profiles where id = p_user), ''))
  on conflict do nothing;
  delete from public.friendships where (requester = me and addressee = p_user) or (requester = p_user and addressee = me);
  -- they leave lobbies I host; I leave lobbies they host or share with them
  delete from public.lobby_members m using public.lobbies x where x.id = m.lobby_id and x.host = me and m.user_id = p_user;
  for l in select a.lobby_id from public.lobby_members a join public.lobby_members b using (lobby_id) where a.user_id = me and b.user_id = p_user loop
    perform public.leave_lobby(l);
  end loop;
end $$;

-- Blocked players can't send each other friend requests (and can't tell they were blocked).
create or replace function public.send_friend_request(target_username text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  select id into them from public.profiles where username = lower(trim(target_username));
  if them is null or public.is_blocked(me, them) then raise exception 'No player called %', lower(trim(target_username)); end if;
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

-- Blocked players can't end up in the same lobby.
create or replace function public.join_lobby(p_lobby uuid) returns void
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
  if h is null or (h <> me and not public.are_friends(me, h)) then
    delete from public.lobby_members where lobby_id = p_lobby and user_id = me;
    raise exception 'That invite has gone. Ask your friend to invite you again.';
  end if;
  if exists (select 1 from public.lobby_members m where m.lobby_id = p_lobby and m.state = 'joined' and public.is_blocked(me, m.user_id)) then
    delete from public.lobby_members where lobby_id = p_lobby and user_id = me;
    raise exception 'You can''t join that lobby.';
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

-- ---------------------------------------------------------------- messages
create table public.messages (
  id bigint generated always as identity primary key,
  sender uuid not null references public.profiles (id) on delete cascade,
  to_user uuid references public.profiles (id) on delete cascade,
  lobby_id uuid references public.lobbies (id) on delete cascade,
  kind text not null check (kind in ('phrase', 'text')),
  body text not null check (length(body) between 1 and 80),
  created_at timestamptz not null default now(),
  check ((to_user is null) <> (lobby_id is null))
);
create index messages_to_idx on public.messages (to_user, created_at);
create index messages_sender_idx on public.messages (sender, created_at);
create index messages_lobby_idx on public.messages (lobby_id, created_at);
alter table public.messages enable row level security;
create policy "see my chats" on public.messages
  for select to authenticated
  using (
    (sender = (select auth.uid()) or to_user = (select auth.uid())
     or (lobby_id is not null and public.in_lobby(lobby_id, (select auth.uid()), true)))
    and not exists (select 1 from public.blocks b where b.blocker = (select auth.uid()) and b.blocked = sender));
-- No insert policy: messages only go in through send_phrase() and send_chat().

create table public.chat_mutes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  until timestamptz not null
);
alter table public.chat_mutes enable row level security;
create policy "see own mute" on public.chat_mutes for select to authenticated using (user_id = (select auth.uid()));

-- The quick phrases. The game shows the same list (CHAT_PHRASES in game.js).
create function public.chat_phrase_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p = any (array['hi', 'gg', 'goodrace', 'rematch', 'ready', 'wait', 'go', 'nice', 'wow', 'lol', 'oops', 'thanks',
                        'bye', 'close', 'again', 'fire', 'trophy', 'thumbs', 'car', 'party'])
$$;

-- Bad-word check for one word (or for letters typed apart, like "f u c k" joined back together).
create function public.chat_bad(x text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  y text := regexp_replace(x, '(.)\1+', '\1', 'g'); -- "baaad" -> "bad"
  -- whole words that aren't allowed
  words text[] := array[
    'ass', 'asses', 'arse', 'damn', 'dammit', 'crap', 'piss', 'pissed', 'turd', 'shit', 'shits', 'shitty', 'whore', 'hoe', 'hoes',
    'dick', 'dicks', 'cock', 'cocks', 'penis', 'vagina', 'boob', 'boobs', 'tit', 'tits', 'titty', 'nude', 'nudes', 'naked', 'sexy', 'sex',
    'porn', 'horny', 'cum', 'boner', 'rape', 'raped', 'rapist', 'pedo', 'pedophile', 'kys', 'fag', 'fags', 'homo', 'tranny', 'nazi', 'hitler',
    'idiot', 'stupid', 'dumb', 'loser', 'ugly', 'moron', 'retard', 'retarded', 'kill'];
  -- parts of words that aren't allowed anywhere inside a word
  parts text[] := array[
    'fuck', 'fuk', 'fck', 'phuck', 'bitch', 'biatch', 'bastard', 'cunt', 'slut', 'wank', 'twat', 'bollock', 'nigg', 'niga', 'faggot',
    'fagot', 'dildo', 'pussy', 'pussies', 'asshole', 'arsehole', 'jackass', 'dumbass', 'motherf', 'killyourself', 'killurself',
    'suicide', 'molest', 'jizz', 'blowjob', 'handjob', 'orgasm', 'masturb', 'shithead', 'bullshit'];
  w text;
begin
  if x = '' then return false; end if;
  if x = any (words) or y = any (words) then return true; end if;
  foreach w in array parts loop
    if position(w in x) > 0 or position(w in y) > 0 then return true; end if;
  end loop;
  return false;
end $$;

-- Checks a typed message. Returns the tidied text, or raises a friendly reason.
create function public.chat_clean(p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  t text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
  low text;
  w text;
  run text := '';
begin
  if t = '' then raise exception 'Type something first.'; end if;
  if length(t) > 80 then raise exception 'Keep messages under 80 letters.'; end if;
  if t ~ '[0-9]' or t ~ '[０-９①-⑳]' then
    raise exception 'No numbers in chat, so nobody can share phone numbers or addresses.';
  end if;
  -- plain letters, spaces, simple punctuation and emojis only (this also stops look-alike letters)
  if regexp_replace(t, '[A-Za-z .,!?''":;()&+*=~-]|[☀-➿]|[🌀-🫿]|[️‍]', '', 'g') <> '' then
    raise exception 'Use plain letters and emojis only.';
  end if;
  low := lower(t);
  if low ~ '(https?|www|\.\s*(com|net|org|io|gg|ly|co|uk|me|tv|app|link)\M|@|\m(at|dot)\M.*\m(dot|com)\M)' then
    raise exception 'No links or emails in chat.';
  end if;
  if low ~ '\m(discord|snap|snapchat|insta|instagram|tiktok|whatsapp|telegram|kik|signal|facebook|fb|messenger|youtube|yt|twitch|roblox|minecraft|fortnite|skype|zoom|email|gmail|hotmail|outlook|imessage|facetime|text me|dm me|call me|add me|my user|username)\M' then
    raise exception 'Don''t share other apps or usernames in chat. Keep it in the game!';
  end if;
  if low ~ '\m(address|phone|school|street|road|pic|pics|photo|photos|selfie|meet|meetup|date|dating|bf|gf|boyfriend|girlfriend|kiss|secret|password)\M'
     or low ~ 'where (do )?(you|u) live|how old|what grade|your real name|ur real name' then
    raise exception 'Keep personal stuff out of chat: no real names, ages, schools, places, photos or meeting up.';
  end if;
  if (select count(*) from regexp_matches(low, '\m(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|thousand)\M', 'g')) >= 3 then
    raise exception 'No numbers in chat, so nobody can share phone numbers or addresses.';
  end if;
  -- bad words, one word at a time; single letters typed apart ("f u c k") are joined back up first
  foreach w in array regexp_split_to_array(btrim(regexp_replace(translate(low, '$@!|', 'saii'), '[^a-z]+', ' ', 'g')), ' ') || array['--'] loop
    if length(w) = 1 then run := run || w; continue; end if;
    if length(run) >= 2 and public.chat_bad(run) then raise exception 'That message has a word that isn''t allowed. Keep it friendly!'; end if;
    run := '';
    if public.chat_bad(w) then raise exception 'That message has a word that isn''t allowed. Keep it friendly!'; end if;
  end loop;
  return t;
end $$;

-- sends a message to a private realtime topic; chat still works (by refreshing) if realtime is unavailable
create function public.chat_push(p_topic text, p_msg jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(p_msg, 'chat', p_topic, true);
exception when others then
  null;
end $$;

-- shared checks before any message goes out; returns the message as the game shows it
create function public.chat_insert(p_to uuid, p_lobby uuid, p_kind text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  m public.messages;
  msg jsonb;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if exists (select 1 from public.chat_mutes where user_id = me and until > now()) then
    raise exception 'Your chat is switched off for a while.';
  end if;
  if (select count(*) from public.messages where sender = me and created_at > now() - interval '10 seconds') >= 4 then
    raise exception 'Slow down a little!';
  end if;
  if (select count(*) from public.messages where sender = me and created_at > now() - interval '1 hour') >= 150 then
    raise exception 'That''s a lot of chat! Take a break and race for a while.';
  end if;
  if p_to is not null then
    if not public.are_friends(me, p_to) or public.is_blocked(me, p_to) then raise exception 'You can only chat with your friends.'; end if;
  elsif not public.in_lobby(p_lobby, me, true) then
    raise exception 'You are not in that lobby.';
  end if;
  -- old messages go after 7 days
  delete from public.messages where created_at < now() - interval '7 days';
  insert into public.messages (sender, to_user, lobby_id, kind, body) values (me, p_to, p_lobby, p_kind, p_body) returning * into m;
  msg := jsonb_build_object('id', m.id, 'from', me, 'from_name', (select username from public.profiles where id = me),
                            'to', m.to_user, 'lobby', m.lobby_id, 'kind', m.kind, 'body', m.body, 'at', m.created_at);
  if p_to is not null then
    perform public.chat_push('inbox:' || p_to, msg);
    perform public.chat_push('inbox:' || me, msg);
  else
    perform public.chat_push('lobbychat:' || p_lobby, msg);
  end if;
  return msg;
end $$;

-- quick phrase to a friend (p_to) or to your lobby (p_lobby)
create function public.send_phrase(p_to uuid, p_lobby uuid, p_phrase text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.chat_phrase_ok(p_phrase) then raise exception 'Pick one of the quick messages'; end if;
  if (p_to is null) = (p_lobby is null) then raise exception 'Pick a friend or a lobby'; end if;
  return public.chat_insert(p_to, p_lobby, 'phrase', p_phrase);
end $$;

-- typed message to one friend; both of you must be 12 or older
create function public.send_chat(p_to uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  t text;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if not public.are_friends(me, p_to) or public.is_blocked(me, p_to) then raise exception 'You can only chat with your friends.'; end if;
  if not public.can_type_chat(me) then raise exception 'Typed chat is for players aged 12 and older.'; end if;
  if not public.can_type_chat(p_to) then raise exception 'Your friend can''t use typed chat yet. Send a quick message instead!'; end if;
  t := public.chat_clean(p_text);
  return public.chat_insert(p_to, null, 'text', t);
end $$;

-- recent one-to-one messages with a friend, oldest first
create function public.chat_with(p_friend uuid) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select x.j from (
    select jsonb_build_object('id', m.id, 'from', m.sender, 'to', m.to_user, 'kind', m.kind, 'body', m.body, 'at', m.created_at) as j
    from public.messages m
    where auth.uid() is not null
      and ((m.sender = auth.uid() and m.to_user = p_friend) or (m.sender = p_friend and m.to_user = auth.uid()))
      and not exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = m.sender)
    order by m.id desc limit 50) x
  order by (x.j ->> 'id')::bigint
$$;

-- recent messages in a lobby you have joined, oldest first
create function public.lobby_chat(p_lobby uuid) returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select x.j from (
    select jsonb_build_object('id', m.id, 'from', m.sender, 'from_name', p.username, 'kind', m.kind, 'body', m.body, 'at', m.created_at) as j
    from public.messages m join public.profiles p on p.id = m.sender
    where m.lobby_id = p_lobby and public.in_lobby(p_lobby, auth.uid(), true)
      and not exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = m.sender)
    order by m.id desc limit 30) x
  order by (x.j ->> 'id')::bigint
$$;

-- what the chat screen needs to know about you and a friend
create function public.chat_status(p_friend uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'age_set', exists (select 1 from public.player_ages where user_id = auth.uid()),
    'me_typed', public.can_type_chat(auth.uid()),
    'friend_typed', case when p_friend is null then null else public.can_type_chat(p_friend) end,
    'muted_until', (select until from public.chat_mutes where user_id = auth.uid() and until > now()))
$$;

-- ---------------------------------------------------------------- reports (admins only)
create table public.admins (
  user_id uuid primary key references public.profiles (id) on delete cascade
);
alter table public.admins enable row level security;
-- No policies: only security-definer functions read it.

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references public.profiles (id) on delete set null,
  reported uuid references public.profiles (id) on delete set null,
  reporter_name text not null,
  reported_name text not null,
  reason text not null check (reason in ('mean', 'rude', 'personal', 'scary', 'other')),
  context jsonb not null default '[]',
  status text not null default 'open' check (status in ('open', 'dismissed', 'muted')),
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;
-- No policies: players can't read reports. Admins read them through admin_reports().

-- Report a player. This also blocks them, and keeps a copy of your recent chat with them for the admin.
create function public.report_player(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ctx jsonb;
begin
  if me is null then raise exception 'Please sign in first'; end if;
  if (select count(*) from public.reports where reporter = me and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have sent a lot of reports today. A grown-up will look at them soon.';
  end if;
  select coalesce(jsonb_agg(x order by x ->> 'at'), '[]') into ctx from (
    select jsonb_build_object('from', p.username, 'kind', m.kind, 'body', m.body, 'at', m.created_at,
                              'where', case when m.lobby_id is null then 'friend chat' else 'lobby' end) as x
    from public.messages m join public.profiles p on p.id = m.sender
    where ((m.sender = me and m.to_user = p_user) or (m.sender = p_user and m.to_user = me)
           or (m.sender = p_user and m.lobby_id is not null and public.in_lobby(m.lobby_id, me)))
    order by m.id desc limit 30) s;
  insert into public.reports (reporter, reported, reporter_name, reported_name, reason, context)
  values (me, p_user, (select username from public.profiles where id = me),
          coalesce((select username from public.profiles where id = p_user), '?'),
          case when p_reason in ('mean', 'rude', 'personal', 'scary') then p_reason else 'other' end, ctx);
  perform public.block_player(p_user);
end $$;

create function public.admin_reports() returns setof public.reports
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query select * from public.reports where created_at > now() - interval '90 days' order by (status = 'open') desc, id desc limit 100;
end $$;

-- dismiss a report, or switch the reported player's chat off for some days
create function public.admin_resolve(p_report bigint, p_mute_days int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select reported into who from public.reports where id = p_report;
  if coalesce(p_mute_days, 0) > 0 and who is not null then
    insert into public.chat_mutes (user_id, until) values (who, now() + make_interval(days => least(p_mute_days, 3650)))
    on conflict (user_id) do update set until = excluded.until;
    update public.reports set status = 'muted' where id = p_report;
  else
    update public.reports set status = 'dismissed' where id = p_report;
  end if;
end $$;

-- ---------------------------------------------------------------- realtime (read only for players)
create function public.chat_topic_ok(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_topic = 'inbox:' || auth.uid()::text then return true; end if;
  if p_topic ~ '^lobbychat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return public.in_lobby(substr(p_topic, 11)::uuid, auth.uid(), true);
  end if;
  return false;
end $$;
create policy "players read their own chat topics" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.chat_topic_ok((select realtime.topic())));

-- ---------------------------------------------------------------- grants
revoke all on function public.player_age(uuid) from public, anon, authenticated;
revoke all on function public.can_type_chat(uuid) from public, anon, authenticated;
revoke all on function public.is_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.chat_phrase_ok(text) from public, anon, authenticated;
revoke all on function public.chat_clean(text) from public, anon, authenticated;
revoke all on function public.chat_bad(text) from public, anon, authenticated;
revoke all on function public.chat_push(text, jsonb) from public, anon, authenticated;
revoke all on function public.chat_insert(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.set_birth_month(int, int) from public, anon;
revoke all on function public.block_player(uuid) from public, anon;
revoke all on function public.send_phrase(uuid, uuid, text) from public, anon;
revoke all on function public.send_chat(uuid, text) from public, anon;
revoke all on function public.chat_with(uuid) from public, anon;
revoke all on function public.lobby_chat(uuid) from public, anon;
revoke all on function public.chat_status(uuid) from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.report_player(uuid, text) from public, anon;
revoke all on function public.admin_reports() from public, anon;
revoke all on function public.admin_resolve(bigint, int) from public, anon;
revoke all on function public.chat_topic_ok(text) from public, anon;
grant execute on function public.set_birth_month(int, int) to authenticated;
grant execute on function public.block_player(uuid) to authenticated;
grant execute on function public.send_phrase(uuid, uuid, text) to authenticated;
grant execute on function public.send_chat(uuid, text) to authenticated;
grant execute on function public.chat_with(uuid) to authenticated;
grant execute on function public.lobby_chat(uuid) to authenticated;
grant execute on function public.chat_status(uuid) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.report_player(uuid, text) to authenticated;
grant execute on function public.admin_reports() to authenticated;
grant execute on function public.admin_resolve(bigint, int) to authenticated;
grant execute on function public.chat_topic_ok(text) to authenticated;

revoke all on public.player_ages, public.blocks, public.messages, public.chat_mutes, public.admins, public.reports from anon;
grant select on public.player_ages, public.blocks, public.messages, public.chat_mutes to authenticated;
grant delete on public.blocks to authenticated;
