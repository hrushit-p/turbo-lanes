// Track Titans online features: accounts, friends, cloud saves and the friends leaderboard.
// Uses Supabase (see supabase/migrations). If config.js has no Supabase keys, or the network is down,
// the game simply runs in guest mode with saves kept in this browser.
//
// Players sign up with a username and password only. Supabase needs an email address, so we build a
// made-up one from the username (it is never shown and never receives mail).
(function () {
  const cfg = window.TL_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase && window.supabase.createClient);
  const sb = enabled ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'turboLanes.auth' },
  }) : null;
  const DOMAIN = cfg.emailDomain || 'players.turbolanes.invalid';
  const USER_RE = /^[a-z0-9_]{3,16}$/;

  const listeners = [];
  const state = { user: null, ready: !enabled };

  const cleanName = s => String(s || '').trim().toLowerCase();
  const toEmail = u => cleanName(u) + '@' + DOMAIN;
  function friendly(err) {
    const m = (err && (err.message || err.error_description || err.msg)) || String(err || 'Something went wrong');
    if (/invalid login credentials/i.test(m)) return 'Wrong username or password.';
    if (/already registered|already exists|duplicate key|profiles_username_key/i.test(m)) return 'That username is taken. Try another one!';
    if (/password should be at least/i.test(m)) return 'Your password needs at least 6 characters.';
    if (/failed to fetch|network/i.test(m)) return 'Could not reach the game server. Check your internet.';
    if (/rate limit|too many/i.test(m) && !/requests waiting/i.test(m)) return 'Too many tries. Wait a minute and try again.';
    if (/email not confirmed/i.test(m)) return 'This account is not switched on yet. Ask a grown-up to check the game settings.';
    return m.replace(/^.*?ERROR:\s*/, '');
  }
  const must = r => { if (r.error) throw new Error(friendly(r.error)); return r.data; };

  async function loadUser(session) {
    if (!session || !session.user) { state.user = null; return; }
    const id = session.user.id;
    let username = (session.user.user_metadata || {}).username || '';
    try {
      const r = await sb.from('profiles').select('username').eq('id', id).maybeSingle();
      if (r.data && r.data.username) username = r.data.username;
    } catch (e) { /* offline: keep metadata name */ }
    state.user = { id, username };
  }
  function emit() { for (const f of listeners) { try { f(state.user); } catch (e) { console.error(e); } } }

  const api = {
    enabled,
    get user() { return state.user; },
    get ready() { return state.ready; },
    onChange(f) { listeners.push(f); },
    validUsername: u => USER_RE.test(cleanName(u)),

    async init() {
      if (!enabled) return null;
      try {
        const { data } = await sb.auth.getSession();
        await loadUser(data.session);
      } catch (e) { state.user = null; }
      state.ready = true;
      sb.auth.onAuthStateChange((ev, session) => {
        if (ev === 'SIGNED_OUT') { state.user = null; emit(); }
        else if (ev === 'TOKEN_REFRESHED' || ev === 'INITIAL_SESSION') { /* no change of player */ }
      });
      return state.user;
    },

    async signUp(username, password) {
      const u = cleanName(username);
      if (!USER_RE.test(u)) throw new Error('Usernames are 3 to 16 letters, numbers or _ (no spaces).');
      if (String(password).length < 6) throw new Error('Your password needs at least 6 characters.');
      const data = must(await sb.auth.signUp({ email: toEmail(u), password, options: { data: { username: u } } }));
      if (!data.session) {
        // Email confirmation is switched on in Supabase, so the account can't be used yet.
        throw new Error('Account made, but it needs switching on. Ask a grown-up to turn off "Confirm email" in Supabase.');
      }
      await loadUser(data.session); emit();
      return state.user;
    },

    async signIn(username, password) {
      const u = cleanName(username);
      if (!USER_RE.test(u)) throw new Error('Wrong username or password.');
      const data = must(await sb.auth.signInWithPassword({ email: toEmail(u), password }));
      await loadUser(data.session); emit();
      return state.user;
    },

    async signOut() {
      try { await sb.auth.signOut(); } catch (e) { /* ignore */ }
      state.user = null; emit();
    },

    async deleteAccount() {
      must(await sb.rpc('delete_my_account'));
      try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* ignore */ }
      state.user = null; emit();
    },

    // ---- saves
    async loadSave() {
      if (!state.user) return null;
      const row = must(await sb.from('saves').select('data').eq('user_id', state.user.id).maybeSingle());
      return row ? row.data : null;
    },
    _pending: null, _busy: false,
    pushSave(save) {
      if (!state.user) return;
      api._pending = { uid: state.user.id, data: JSON.parse(JSON.stringify(save)) };
      if (api._busy) return;
      api._busy = true;
      setTimeout(async function flush() {
        const job = api._pending; api._pending = null;
        if (job && state.user && state.user.id === job.uid) {
          try {
            const r = await sb.from('saves').upsert({ user_id: job.uid, data: job.data, updated_at: new Date().toISOString() });
            if (r.error) console.warn('save sync failed', r.error);
          } catch (e) { console.warn('save sync failed', e); }
        }
        if (api._pending) setTimeout(flush, 1500); else api._busy = false;
      }, 800);
    },

    // ---- scores
    async submitScore(circuit, level, score, car) {
      if (!state.user) return null;
      return must(await sb.rpc('submit_score', { p_circuit: circuit, p_level: level, p_score: Math.round(score), p_car: String(car || '').slice(0, 24) }));
    },
    async leaderboard() {
      return must(await sb.rpc('friends_leaderboard', { max_rows: 20 })) || [];
    },

    // ---- ghosts (best Time Trial laps, shared with friends)
    async submitGhost(track, lapMs, car, data) {
      if (!state.user) return null;
      return must(await sb.rpc('submit_ghost', { p_track: track, p_lap_ms: Math.round(lapMs), p_car: String(car || ''), p_data: data }));
    },
    async friendGhosts(track) {
      if (!state.user) return [];
      return must(await sb.rpc('friends_ghosts', { p_track: track })) || [];
    },
    async fastestLaps() {
      if (!state.user) return [];
      return must(await sb.rpc('friends_fastest_laps')) || [];
    },

    // ---- friend lobbies (live races). All rules are checked by the server functions.
    async myLobbies() { return state.user ? must(await sb.rpc('my_lobbies')) || [] : []; },
    async createLobby() { return must(await sb.rpc('create_lobby')); },
    async inviteToLobby(lobby, friend) { must(await sb.rpc('invite_to_lobby', { p_lobby: lobby, p_friend: friend })); },
    async joinLobby(lobby) { must(await sb.rpc('join_lobby', { p_lobby: lobby })); },
    async leaveLobby(lobby) { must(await sb.rpc('leave_lobby', { p_lobby: lobby })); },
    async lobbyState(lobby) { return must(await sb.rpc('lobby_state', { p_lobby: lobby })); },
    async setLobbyTrack(lobby, circuit, level, mods, equal) {
      must(await sb.rpc('set_lobby_track', { p_lobby: lobby, p_circuit: circuit, p_level: level, p_mods: mods, p_equal: equal }));
    },
    async startLobbyRace(lobby) { const r = must(await sb.rpc('start_lobby_race', { p_lobby: lobby })); return Array.isArray(r) ? r[0] : r; },
    async finishLobbyRace(lobby, raceNo, ms) { must(await sb.rpc('finish_lobby_race', { p_lobby: lobby, p_race: raceNo, p_ms: Math.round(ms) })); },
    async endLobbyRace(lobby) { must(await sb.rpc('end_lobby_race', { p_lobby: lobby })); },

    // Open the lobby's private realtime channel. Only joined members get in (realtime policies in the
    // database). on.msg(event, payload) gets broadcasts from the others; on.presence(ids) gets who is here.
    async lobbyChannel(lobby, on) {
      if (!state.user) throw new Error('Please sign in first');
      try { await sb.realtime.setAuth(); } catch (e) { /* the client sets the token itself on newer versions */ }
      const ch = sb.channel('lobby:' + lobby, { config: { private: true, broadcast: { self: false }, presence: { key: state.user.id } } });
      ch.on('broadcast', { event: '*' }, m => { try { on.msg(m.event, m.payload || {}); } catch (e) { console.error(e); } })
        .on('presence', { event: 'sync' }, () => { try { on.presence(Object.keys(ch.presenceState())); } catch (e) { console.error(e); } })
        .subscribe(async status => {
          if (status === 'SUBSCRIBED') { try { await ch.track({ at: Date.now() }); } catch (e) { /* ignore */ } }
          if (on.status) on.status(status);
        });
      return {
        send(event, payload) { ch.send({ type: 'broadcast', event, payload }).catch(() => {}); },
        close() { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } },
      };
    },

    // ---- chat (every message is checked by the server; see supabase/migrations/*_safe_chat.sql)
    async chatStatus(friend) { return must(await sb.rpc('chat_status', { p_friend: friend || null })); },
    async setBirthMonth(year, month) { return must(await sb.rpc('set_birth_month', { p_year: year, p_month: month })); },
    async chatWith(friend) { return must(await sb.rpc('chat_with', { p_friend: friend })) || []; },
    async lobbyChat(lobby) { return must(await sb.rpc('lobby_chat', { p_lobby: lobby })) || []; },
    async sendPhrase(to, lobby, phrase) { return must(await sb.rpc('send_phrase', { p_to: to || null, p_lobby: lobby || null, p_phrase: phrase })); },
    async sendChat(to, text) { return must(await sb.rpc('send_chat', { p_to: to, p_text: String(text || '').slice(0, 80) })); },
    async blockPlayer(id) { must(await sb.rpc('block_player', { p_user: id })); },
    async unblock(id) { must(await sb.from('blocks').delete().eq('blocker', state.user.id).eq('blocked', id)); },
    async blocked() { return state.user ? must(await sb.from('blocks').select('blocked, blocked_name').eq('blocker', state.user.id)) || [] : []; },
    async reportPlayer(id, reason) { must(await sb.rpc('report_player', { p_user: id, p_reason: reason })); },
    async isAdmin() { try { return !!must(await sb.rpc('is_admin')); } catch (e) { return false; } },
    async adminReports() { return must(await sb.rpc('admin_reports')) || []; },
    async adminResolve(id, muteDays) { must(await sb.rpc('admin_resolve', { p_report: id, p_mute_days: muteDays })); },
    // Listen on a read-only topic the server sends chat to: 'inbox:<my id>' or 'lobbychat:<lobby id>'.
    async chatChannel(topic, onMsg) {
      if (!state.user) return { close() {} };
      try { await sb.realtime.setAuth(); } catch (e) { /* ignore */ }
      const ch = sb.channel(topic, { config: { private: true } });
      ch.on('broadcast', { event: 'chat' }, m => { try { onMsg(m.payload || {}); } catch (e) { console.error(e); } }).subscribe();
      return { close() { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } } };
    },

    // ---- friends
    async friends() {
      const me = state.user && state.user.id; if (!me) return { friends: [], incoming: [], outgoing: [] };
      const rows = must(await sb.from('friendships').select('requester, addressee, status, created_at'));
      const ids = [...new Set(rows.flatMap(r => [r.requester, r.addressee]).filter(id => id !== me))];
      const names = {};
      if (ids.length) for (const p of must(await sb.from('profiles').select('id, username').in('id', ids))) names[p.id] = p.username;
      const out = { friends: [], incoming: [], outgoing: [] };
      for (const r of rows) {
        const other = r.requester === me ? r.addressee : r.requester;
        const item = { id: other, username: names[other] || '?' };
        if (r.status === 'accepted') out.friends.push(item);
        else if (r.addressee === me) out.incoming.push(item);
        else out.outgoing.push(item);
      }
      for (const k in out) out[k].sort((a, b) => a.username.localeCompare(b.username));
      return out;
    },
    async addFriend(username) {
      const u = cleanName(username);
      if (!USER_RE.test(u)) throw new Error('Usernames are 3 to 16 letters, numbers or _.');
      return must(await sb.rpc('send_friend_request', { target_username: u }));
    },
    async accept(otherId) {
      must(await sb.from('friendships').update({ status: 'accepted' }).eq('requester', otherId).eq('addressee', state.user.id));
    },
    async remove(otherId) {
      const me = state.user.id;
      must(await sb.from('friendships').delete().or(`and(requester.eq.${me},addressee.eq.${otherId}),and(requester.eq.${otherId},addressee.eq.${me})`));
    },
  };
  window.TLOnline = api;
})();
