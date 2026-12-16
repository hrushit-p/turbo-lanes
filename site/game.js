/* Track Titans: a 3-lane 3D arcade racer. Three.js r149 (UMD). */
(() => {
'use strict';
const T = THREE;
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const approach = (v, t, s) => v < t ? Math.min(t, v + s) : Math.max(t, v - s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ord = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const fmtT = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
const fmtN = n => Math.round(n).toLocaleString('en-US');
let seed = 1;
const srnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// seeded random numbers from a text key, so a track layout can be rebuilt exactly (time trials, ghosts, cups)
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const mkRng = key => { let a = hashStr(String(key)) || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const LANE_W = 4.6, HALF = 7.4, CAR_HW = 0.95;
const laneOff = l => (l - 1) * LANE_W;
const REACTION = 0.95;          // seconds a young player gets to react, on top of lane-change time
const VIEW_AHEAD = 420, VIEW_BEHIND = 20;

// ---------------------------------------------------------------- data
const CARS = [
  { id: 'pebble', name: 'Pebble', price: 0, shape: 'hatch', color: 0x2f8cff, accent: 0xffffff, speed: 1.00, handling: 0.24, accel: 1.0, blurb: 'Friendly hatchback. Easy to drive.', perk: 'Bubble Lap', perkTxt: 'Starts every lap with a free Shield.' },
  { id: 'zip', name: 'Zipster', price: 4000, shape: 'buggy', color: 0x27c24c, accent: 0xffe14d, speed: 1.04, handling: 0.20, accel: 1.2, blurb: 'Bouncy buggy with quick steering.', perk: 'Coin Collector', perkTxt: 'Every coin is worth double.' },
  { id: 'blaze', name: 'Blaze', price: 10000, shape: 'muscle', color: 0xff5a1f, accent: 0x111111, speed: 1.09, handling: 0.22, accel: 1.3, blurb: 'Loud muscle car with big power.', perk: 'Big Turbo', perkTxt: 'Turbo power-ups last twice as long.' },
  { id: 'comet', name: 'Comet', price: 20000, shape: 'sport', color: 0xf5c400, accent: 0x111111, speed: 1.14, handling: 0.17, accel: 1.45, blurb: 'Sleek sports car. Fast and sharp.', perk: 'Bounce Back', perkTxt: 'Crashes cost far less speed and it recovers twice as fast.' },
  { id: 'vortex', name: 'Vortex', price: 35000, shape: 'formula', color: 0xa23cff, accent: 0xffffff, speed: 1.20, handling: 0.15, accel: 1.65, blurb: 'Race-bred rocket. The fastest of all.', perk: 'Push-to-Pass', perkTxt: 'One Turbo per lap you fire yourself (Space or Turbo button).' },
];
const RIVALS = [
  { name: 'Rocket Rosa', shape: 'muscle', color: 0xe0245e, accent: 0xffffff, dot: '#e0245e' },
  { name: 'Turbo Tom', shape: 'sport', color: 0x13b5a6, accent: 0x111111, dot: '#13b5a6' },
  { name: 'Dizzy Dev', shape: 'buggy', color: 0xff9f1c, accent: 0x222222, dot: '#ff9f1c' },
];
const CIRCUITS = [
  { id: 'meadow', name: 'Thunder Ridge', blurb: 'Rolling green hills, big ridges and friendly bends.', R: 200, shape: [[2, .16, .4], [3, .1, 1.7], [5, .06, .3]], hills: [[2, 13, 0], [5, 3.5, 1]],
    th: { sky: 0x4aa8f0, hor: 0xdff2ff, fog: 0xcfe7f7, g1: 0x6cbd4c, g2: 0x57a33e, steep: 0x7c8f3a, road: 0x474b53, curb: [0xe53b2f, 0xf4f4f4], shoulder: 0xc2a77a, hill: 7, hemi: [0xffffff, 0x6a8a4a, .8], sun: .7, scen: 'meadow', obs: ['cone', 'barrel', 'barrier', 'crate'], mtn: 0x6f93b0, cap: 0xffffff } },
  { id: 'canyon', name: 'Volcano Loop', blurb: 'Red-hot rocks, big sandy hills and long sweeping curves.', R: 215, shape: [[3, .17, 0], [5, .06, 2], [7, .025, 1]], hills: [[3, 15, .5], [7, 3, 0]],
    th: { sky: 0x4f9fe6, hor: 0xffe6bb, fog: 0xf2dbb2, g1: 0xe4b46f, g2: 0xd6a05c, steep: 0xc0703f, road: 0x4b4440, curb: [0xd84315, 0xfff3e0], shoulder: 0xc98d52, hill: 5, hemi: [0xfff4e0, 0xa0703a, .8], sun: .75, scen: 'canyon', obs: ['cone', 'barrel', 'rock', 'crate'], mtn: 0xb35a32, cap: 0xd98a52 } },
  { id: 'frost', name: 'Frostbite Pass', blurb: 'Hairpin mountain pass at sunset, in falling snow.', R: 190, shape: [[4, .15, .7], [2, .1, 0], [6, .03, 1.2]], hills: [[1, 20, 1], [3, 6, 0], [6, 2.5, .4]],
    th: { sky: 0x2c2f73, hor: 0xffa9c0, fog: 0xd6c4e4, g1: 0xf7f6ff, g2: 0xe6e4f6, steep: 0x8b8fc0, road: 0x5b6a86, curb: [0x7b4dff, 0xffffff], shoulder: 0xffffff, hill: 18, hemi: [0xffe4f0, 0x7d86c8, .85], sun: .7, sunC: 0xffb38a, scen: 'frost', snow: true, banks: true, obs: ['cone', 'snowman', 'barrier', 'barrel'], mtn: 0x4d4f8f, cap: 0xffe6f2 } },
  { id: 'neon', name: 'Neon City Circuit', blurb: 'Night race through glowing city streets.', R: 205, shape: [[4, .12, .25], [8, .03, 0], [5, .04, 1]], hills: [[2, 7, 0], [3, 3, 1]],
    th: { sky: 0x070a24, hor: 0x40206a, fog: 0x1c1540, g1: 0x2a2c40, g2: 0x232536, steep: 0x2a2c40, road: 0x2c2e3c, curb: [0xff2fa0, 0x2ff3ff], shoulder: 0x3a3c52, hill: 0, hemi: [0x9a9aff, 0x303050, .85], sun: .35, night: true, scen: 'neon', obs: ['cone', 'barrier', 'barrel', 'crate'], mtn: 0x1b1d36, cap: 0x1b1d36 } },
];
const MAXLV = 10;
function LV(n) {
  const si = n >> 1, di = (n - 1) >> 1;   // even levels: faster; odd levels: more obstacles
  return { n, speed: 32 * (1 + 0.1 * si), gap: n === 1 ? 2.1 : 1.85 - 0.17 * di, dbl: n === 1 ? 0.12 : Math.min(0.8, 0.3 + 0.13 * di), laps: n <= 2 ? 2 : 3,
    tag: n === 1 ? 'Warm-up' : (n % 2 === 0 ? 'Faster cars' : 'More obstacles'), rival: [0.9 + 0.006 * n, 0.935 + 0.006 * n, 0.965 + 0.007 * n] };
}

// ---------------------------------------------------------------- game modes
const MODES = [
  { id: 'race', name: 'Race', blurb: 'Race three rivals. Finish in the top 3 to unlock the next level.' },
  { id: 'elim', name: 'Elimination', blurb: 'Each time the leader finishes a lap, the car in last place is out. Be the last car racing!' },
  { id: 'tt', name: 'Time Trial', blurb: 'No rivals, just you, the clock and your ghost. Same obstacles every lap. Win medals!' },
];
MODES.splice(1, 0, { id: 'cup', name: 'Championship', blurb: 'Four races in a row against a cup rival. Score points in each race and win a trophy!', picker: true });
const modeDef = id => MODES.find(m => m.id === id) || MODES[0];

// ---------------------------------------------------------------- unlocks: paint, trails, horns, upgrades
// Paint, trails and horns are just for looks and sound. Upgrades are small on purpose: a fully upgraded car
// stays slower than the next car up, and rivals speed up with your car anyway (see the rival speed in update()).
const PAINTS = [
  { id: 'stock', name: 'Factory', price: 0 },
  { id: 'cherry', name: 'Cherry', color: 0xe8261c, accent: 0xffffff, price: 600 },
  { id: 'lime', name: 'Lime', color: 0x7ed321, accent: 0x1b1b1b, price: 600 },
  { id: 'ocean', name: 'Ocean', color: 0x1e88e5, accent: 0xffeb3b, price: 600 },
  { id: 'bubblegum', name: 'Bubblegum', color: 0xff6ec7, accent: 0xffffff, price: 900 },
  { id: 'midnight', name: 'Midnight', color: 0x1b1f3b, accent: 0x2ff3ff, price: 900 },
  { id: 'sunset', name: 'Sunset', color: 0xff7a00, accent: 0x7b2ff7, price: 1200 },
  { id: 'snow', name: 'Snowy', color: 0xf4f6f8, accent: 0xe8261c, price: 1200 },
  { id: 'bronze', name: 'Bronze', color: 0xcd7f32, accent: 0x3a2410, cup: 'bronze' },
  { id: 'silver', name: 'Silver', color: 0xc0c6cc, accent: 0x1c1c1c, cup: 'silver' },
  { id: 'gold', name: 'Gold', color: 0xe0a800, accent: 0x111111, cup: 'gold' },
  { id: 'galaxy', name: 'Galaxy', color: 0x2a0a5e, accent: 0xffc61a, cup: 'turbo' },
];
const TRAILS = [
  { id: 'none', name: 'No trail', price: 0, cols: [] },
  { id: 'sparkle', name: 'Sparkles', price: 800, cols: [0xffe14d, 0xffffff, 0xfff2a8], kind: 'spark' },
  { id: 'bubbles', name: 'Bubbles', price: 1000, cols: [0x9be7ff, 0xd6f6ff, 0xffffff], kind: 'rise' },
  { id: 'snowflakes', name: 'Snowflakes', price: 1000, cols: [0xffffff, 0xdfefff], kind: 'fall' },
  { id: 'flames', name: 'Flames', price: 1500, cols: [0xff3d00, 0xff9100, 0xffd600], kind: 'rise' },
  { id: 'rainbow', name: 'Rainbow', price: 1500, cols: [0xff3b30, 0xff9500, 0xffcc00, 0x34c759, 0x007aff, 0xaf52de], kind: 'line' },
];
const HORNS = [
  { id: 'classic', name: 'Classic beep', price: 0 },
  { id: 'clown', name: 'Clown honk', price: 500 },
  { id: 'duck', name: 'Duck quack', price: 500 },
  { id: 'train', name: 'Train', price: 800 },
  { id: 'laser', name: 'Laser', price: 800 },
  { id: 'fanfare', name: 'Fanfare', price: 1200 },
];
const UPG = [
  { id: 'eng', name: 'Engine', what: 'Top speed' },
  { id: 'grip', name: 'Grip', what: 'Steering' },
  { id: 'turbo', name: 'Turbo', what: 'Acceleration and Turbo time' },
];
const UPG_MAX = 4, UPG_COST = [1000, 2500, 5000, 8000];
const upgCost = (carId, tier) => Math.round(UPG_COST[tier] * (1 + .25 * CARS.findIndex(c => c.id === carId)) / 50) * 50;
const hasGold = () => Object.values(save.cups || {}).some(r => r.trophy === 3);
const paintOpen = pt => !pt.cup || ((save.cups[pt.cup] || {}).trophy || 0) > 0;
const upgOf = id => Object.assign({ eng: 0, grip: 0, turbo: 0 }, (save.upg || {})[id]);
// the car as it drives: base stats plus upgrades, painted in the chosen colours
function carStats(id, paintId) {
  const d = carDef(id), u = upgOf(id), pt = PAINTS.find(x => x.id === (paintId || (save.look.paint || {})[id])) || PAINTS[0];
  return { ...d, speed: d.speed + .01 * u.eng, handling: d.handling * (1 - .05 * u.grip), accel: d.accel * (1 + .05 * u.turbo), boostX: .25 * u.turbo,
    color: pt.color !== undefined ? pt.color : d.color, accent: pt.accent !== undefined ? pt.accent : d.accent };
}
// a car's special (Bubble Lap, Coin Collector...). Friend races with equal cars switch the specials off.
const perk = (car, id) => !car.noPerks && car.id === id;
// friend races with "equal cars": everyone gets the same middle-of-the-road car, so the best driver wins
const EQUAL_CAR = { speed: 1.1, handling: .2, accel: 1.3, boostX: 0, noPerks: true };

// ---------------------------------------------------------------- championship cups
const BOSS = { name: 'Nitro Nova', shape: 'formula', color: 0x16161c, accent: 0xffc61a, dot: '#ffc61a' };
const CUPS = [
  { id: 'bronze', name: 'Bronze Cup', color: '#cd7f32', rival: 0, races: [['meadow', 1], ['canyon', 1], ['frost', 2], ['neon', 2]] },
  { id: 'silver', name: 'Silver Cup', color: '#9aa4ae', rival: 1, races: [['canyon', 3], ['meadow', 4, ['mirror']], ['neon', 4], ['frost', 3, ['night']]] },
  { id: 'gold', name: 'Gold Cup', color: '#e0a800', rival: 2, races: [['frost', 5, ['reverse']], ['meadow', 6, ['rain']], ['neon', 6, ['mirror']], ['canyon', 7, ['night']]] },
  { id: 'turbo', name: 'Turbo Cup', color: '#a23cff', rival: 2, boss: true, races: [['neon', 8, ['rain']], ['canyon', 8, ['reverse', 'night']], ['frost', 9, ['mirror']], ['meadow', 10, ['night', 'rain']]] },
];
const CUP_PTS = [10, 7, 5, 3], TROPHY = ['', '🥉', '🥈', '🏆'], TROPHY_NAMES = ['', 'Bronze', 'Silver', 'Gold'];
const cupDef = id => CUPS.find(c => c.id === id);
const cupRivals = cup => cup && cup.boss ? [RIVALS[0], RIVALS[1], BOSS] : RIVALS;
const cupOpen = i => i === 0 || ((save.cups[CUPS[i - 1].id] || {}).trophy || 0) > 0;
const TAUNTS = {
  'Rocket Rosa': { start: "Rosa: Ready to eat my dust?", win: "Rosa: Too slow! See you next race.", lose: "Rosa: Hmph. Lucky lap. I'll get you next time!" },
  'Turbo Tom': { start: "Tom: I've been practising all week!", win: "Tom: Turbo Tom strikes again!", lose: "Tom: Whoa, where did you learn to drive like that?" },
  'Dizzy Dev': { start: "Dev: Wheee! Try to keep up!", win: "Dev: Hee hee, I didn't even get dizzy!", lose: "Dev: My head is spinning. Nice driving!" },
  'Nitro Nova': { start: "Nova: Nobody has ever beaten me. Nobody.", win: "Nova: As expected. Come back when you're faster.", lose: "Nova: Impossible... You're the real champion!" },
};
const TT_LAPS = 3, GHOST_STEP = 2;            // ghosts record the car every 2 m of track
const TT_GEN_SPEED = 1.25, TT_GEN_LANE = 0.25; // time-trial layouts are made for the fastest car with the slowest steering, so they are fair for every car
// ---------------------------------------------------------------- track modifiers
// Night and Rain make it harder to see, so the obstacle generator gives extra reaction time for each.
const MODS = [
  { id: 'night', name: 'Night', icon: '🌙', stars: 6, react: .15, blurb: 'Race after dark. Obstacles glow.' },
  { id: 'mirror', name: 'Mirror', icon: '🪞', stars: 6, react: 0, blurb: 'The track is flipped left to right.' },
  { id: 'rain', name: 'Rain', icon: '🌧', stars: 12, react: .15, blurb: 'Pouring rain and misty air.' },
  { id: 'reverse', name: 'Reverse', icon: '🔄', stars: 12, react: 0, blurb: 'Drive the circuit the other way round.' },
];
const MOD_IDS = MODS.map(m => m.id);
const modDef = id => MODS.find(m => m.id === id);
const normMods = (mods, cid) => MOD_IDS.filter(id => (mods || []).includes(id) && !(id === 'night' && circDef(cid).th.night));
const modReact = mods => mods.reduce((a, id) => a + modDef(id).react, 0);
const circStars = cid => { let n = 0; for (let l = 1; l <= MAXLV; l++) n += save.stars[cid + ':' + l] || 0; return n; };
const modOpen = (cid, id) => circStars(cid) >= modDef(id).stars;
// a circuit with modifiers applied: same layout maths, flipped/reversed geometry and a new sky
const variants = {};
function circVariant(cid, mods) {
  const c = circDef(cid), ms = normMods(mods, cid), vk = [cid, ...ms].join('.');
  if (!ms.length) return c;
  if (variants[vk]) return variants[vk];
  const th = { ...c.th };
  if (ms.includes('night')) Object.assign(th, { sky: 0x070b22, hor: 0x283060, fog: 0x121733, hemi: [0x9aa8ff, 0x1a1f33, .62], sun: .28, sunC: 0x9fb4ff, night: true, mtn: 0x1f2648, cap: 0x5a6390 });
  if (ms.includes('rain')) {
    const mix = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t).getHex();
    Object.assign(th, { sky: mix(th.sky, 0x5d6670, .7), hor: mix(th.hor, 0x9aa4ae, .6), fog: mix(th.fog, th.night ? 0x1c2230 : 0x9aa6b2, .7), hemi: [th.hemi[0], th.hemi[1], th.hemi[2] * .85], sun: th.sun * .5, rain: true, snow: false, fogN: 40, fogF: 340, road: mix(th.road, 0x22262c, .35) });
  }
  return (variants[vk] = { ...c, th, vkey: vk, mods: ms, rev: ms.includes('reverse'), mir: ms.includes('mirror') });
}
const trackKey = (cid, n, mods = []) => [cid, 'l' + n, ...normMods(mods, cid)].join('.');
const trackLabel = key => { const [cid, l, ...mods] = String(key).split('.'), c = CIRCUITS.find(x => x.id === cid); return (c ? c.name : cid) + ' · Level ' + String(l).slice(1) + mods.map(m => ' · ' + m[0].toUpperCase() + m.slice(1)).join(''); };
// medal times for one lap, from Pebble's flat-out lap time at the level's speed: [bronze, silver, gold] in seconds
const ttTargets = (L, lv) => { const ref = L / lv.speed; return [ref * 1.18, ref * 1.06, ref * 0.98]; };
const MEDALS = ['', '🥉', '🥈', '🥇'], MEDAL_NAMES = ['No medal', 'Bronze', 'Silver', 'Gold'];
const medalFor = (t, tg) => t <= tg[2] ? 3 : t <= tg[1] ? 2 : t <= tg[0] ? 1 : 0;
const fmtLap = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };

// ---------------------------------------------------------------- save
const SAVE_KEY = 'turboLanes.v1';           // guest progress on this device
const acctKey = uid => 'turboLanes.acct.' + uid; // signed-in player's progress, cached on this device
const defSave = () => ({ points: 0, owned: ['pebble'], car: 'pebble', circuit: 'meadow', unlocked: {}, stars: {}, best: {}, board: [], name: '', sound: false, music: false, races: 0, tt: {}, cups: {}, cupRun: null,
  cos: { paint: ['stock'], trail: ['none'], horn: ['classic'] }, look: { paint: {}, trail: 'none', horn: 'classic' }, upg: {} });
const readLocal = k => { try { const s = JSON.parse(localStorage.getItem(k) || 'null'); return s && typeof s === 'object' ? s : null; } catch (e) { return null; } };
const writeLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } };
const Online = window.TLOnline || { enabled: false, user: null, onChange() {}, pushSave() {} };
let saveKey = SAVE_KEY;
let save = Object.assign(defSave(), readLocal(SAVE_KEY) || {});
// Signed-in players' progress is also kept in the cloud (Supabase), so it follows them to any device.
// Guests (and everyone when offline) use this browser's storage only.
const persist = () => { save.updated = Date.now(); writeLocal(saveKey, save); if (Online.user && saveKey === acctKey(Online.user.id)) Online.pushSave(save); };
function useSave(key, obj) {
  saveKey = key; save = Object.assign(defSave(), JSON.parse(JSON.stringify(obj || {})));
  view.circuit = save.circuit; view.garageSel = save.car;
  Snd.apply();
}
// Switch to the signed-in player's progress (or back to guest progress when signed out).
// fromSignUp: a brand-new account starts with this device's guest progress.
async function syncAccount(fromSignUp) {
  const u = Online.user;
  if (!u) { useSave(SAVE_KEY, readLocal(SAVE_KEY)); chatInboxClose(); return; }
  if (!chat.inbox) chatInboxOpen().catch(e => console.warn('chat inbox', e));
  const key = acctKey(u.id), cached = readLocal(key);
  let remote = null, remoteOk = false;
  try { remote = await Online.loadSave(); remoteOk = true; } catch (e) { console.warn('could not load cloud save', e); }
  if (!Online.user || Online.user.id !== u.id) return; // signed out meanwhile
  let pick = cached;
  if (remote && (!pick || (remote.updated || 0) >= (pick.updated || 0))) pick = remote;
  if (!pick && fromSignUp) { pick = Object.assign(readLocal(SAVE_KEY) || defSave(), { name: u.username }); pick.updated = Date.now(); }
  if (!pick) pick = Object.assign(defSave(), { name: u.username });
  useSave(key, pick); writeLocal(key, save);
  if (remoteOk && (!remote || (save.updated || 0) > (remote.updated || 0))) Online.pushSave(save);
}
// ghosts (recorded laps) are kept apart from the save, which must stay small for the cloud
const ghostStoreKey = () => saveKey + '.ghosts';
const loadGhosts = () => readLocal(ghostStoreKey()) || {};
function storeGhost(key, g) { const all = loadGhosts(); all[key] = g; writeLocal(ghostStoreKey(), all); }
// A ghost is a list of samples, one every GHOST_STEP metres of a lap: time since the lap started and lane offset.
// Packed as bytes (time step in 1/100 s as a varint, lane offset in 1/10 m) and base64: about 2 KB a lap.
function encodeGhost(ts, ds) {
  const b = [1]; let prev = 0;
  for (let i = 0; i < ts.length; i++) {
    const cs = Math.round(ts[i] * 100); let v = Math.max(0, cs - prev); prev += v;
    while (v > 127) { b.push((v & 127) | 128); v >>>= 7; } b.push(v);
    b.push(clamp(Math.round(ds[i] * 10), -120, 120) + 128);
  }
  let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
}
function decodeGhost(str) {
  try {
    const s = atob(str); if (s.charCodeAt(0) !== 1) return null;
    const ts = [], ds = []; let i = 1, cs = 0;
    while (i < s.length) {
      let v = 0, sh = 0, c; do { c = s.charCodeAt(i++); v |= (c & 127) << sh; sh += 7; } while (c & 128 && i < s.length);
      cs += v; if (i >= s.length) break; ts.push(cs / 100); ds.push((s.charCodeAt(i++) - 128) / 10);
    }
    return ts.length > 1 ? { ts, ds } : null;
  } catch (e) { return null; }
}
const unlockedLv = cid => clamp(save.unlocked[cid] || 1, 1, MAXLV);
const carDef = id => CARS.find(c => c.id === id) || CARS[0];
const circDef = id => CIRCUITS.find(c => c.id === id) || CIRCUITS[0];

// ---------------------------------------------------------------- sound
const Snd = {
  ctx: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = .7; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.connect(this.master);
    const len = c.sampleRate; this.nb = c.createBuffer(1, len, c.sampleRate);
    const d = this.nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.apply(); this.startMusic();
  },
  apply() { if (!this.ctx) return; this.sfx.gain.value = save.sound ? 1 : 0; this.mus.gain.value = save.music ? .16 : 0; },
  tone(f, d, type = 'square', v = .12, slide = 0, when = 0, dest) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d);
    o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + d + .03);
  },
  noise(d, v = .3, f = 900, when = 0, dest) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.nb; fl.type = 'lowpass'; fl.frequency.value = f;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d);
    s.connect(fl); fl.connect(g); g.connect(dest || this.sfx); s.start(t, Math.random() * .5); s.stop(t + d + .03);
  },
  coin() { this.tone(988, .07, 'square', .06); this.tone(1319, .15, 'square', .06, 0, .06); },
  crash() { this.noise(.6, .55, 700); this.tone(160, .45, 'sawtooth', .18, 40); },
  smash() { this.noise(.25, .35, 1800); this.tone(520, .15, 'square', .08, 200); },
  bump() { this.noise(.12, .25, 400); },
  power() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .14, 'triangle', .14, 0, i * .07)); },
  shield() { this.tone(300, .35, 'triangle', .18, 900); },
  dodge() { this.tone(700, .09, 'triangle', .07, 1100); },
  whoosh() { this.noise(.18, .12, 2500); },
  beep(hi) { this.tone(hi ? 880 : 440, hi ? .6 : .25, 'square', .12); },
  horn(id) {
    const T0 = (f, d, type, v, slide, w) => this.tone(f, d, type, v, slide, w);
    if (id === 'clown') { T0(520, .18, 'sawtooth', .16, 380); T0(520, .22, 'sawtooth', .16, 340, .22); }
    else if (id === 'duck') { T0(620, .16, 'sawtooth', .14, 300); T0(600, .18, 'sawtooth', .14, 280, .2); }
    else if (id === 'train') { for (const f of [277, 349, 415]) T0(f, .9, 'sawtooth', .07); }
    else if (id === 'laser') { T0(1800, .25, 'square', .1, 200); T0(1500, .25, 'square', .08, 150, .18); }
    else if (id === 'fanfare') [392, 523, 659, 784].forEach((f, i) => T0(f, i === 3 ? .4 : .12, 'square', .1, 0, i * .1));
    else { T0(400, .35, 'square', .1); T0(505, .35, 'square', .1); }
  },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, i === 5 ? .6 : .16, 'square', .1, 0, i * .13)); },
  engineOn() {
    if (!this.ctx || this.eng) return;
    const c = this.ctx, g = c.createGain(), fl = c.createBiquadFilter(), o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square'; fl.type = 'lowpass'; fl.frequency.value = 500; g.gain.value = 0;
    o1.connect(fl); o2.connect(fl); fl.connect(g); g.connect(this.sfx); o1.start(); o2.start();
    this.eng = { g, fl, o1, o2 };
  },
  engineSet(n) {
    if (!this.eng) return; const t = this.ctx.currentTime;
    this.eng.o1.frequency.setTargetAtTime(48 + 95 * n, t, .05); this.eng.o2.frequency.setTargetAtTime(24 + 48 * n, t, .05);
    this.eng.fl.frequency.setTargetAtTime(300 + 900 * n, t, .05); this.eng.g.gain.setTargetAtTime(.035 + .03 * n, t, .05);
  },
  engineOff() { if (!this.eng) return; const e = this.eng; e.g.gain.setTargetAtTime(0, this.ctx.currentTime, .05); setTimeout(() => { e.o1.stop(); e.o2.stop(); }, 300); this.eng = null; },
  startMusic() {
    // a small original chiptune loop: i-VI-III-VII in A minor, 132 bpm
    const step = 60 / 132 / 4, prog = [57, 53, 48, 55], arp = [0, 7, 12, 7, 3, 7, 12, 15];
    const mf = m => 440 * Math.pow(2, (m - 69) / 12);
    let n = 0, next = this.ctx.currentTime + .1;
    setInterval(() => {
      if (!this.ctx || !save.music) { next = this.ctx.currentTime + .1; return; }
      while (next < this.ctx.currentTime + .25) {
        const bar = (n >> 4) % 4, s = n % 16, root = prog[bar], when = next - this.ctx.currentTime;
        if (s % 2 === 0) this.tone(mf(root - 12), step * 1.8, 'triangle', .5, 0, when, this.mus);
        const third = (bar === 0 || bar === 3) ? 3 : 4;
        const a = arp[s % 8] === 3 ? third : arp[s % 8] === 15 ? 12 + third : arp[s % 8];
        this.tone(mf(root + 12 + a), step * .9, 'square', .16, 0, when, this.mus);
        if (s % 4 === 0) this.tone(150, .12, 'sine', .7, 45, when, this.mus);
        if (s % 4 === 2) this.noise(.05, .25, 7000, when, this.mus);
        next += step; n++;
      }
    }, 60);
  },
};

// ---------------------------------------------------------------- geometry helpers
const COL = new T.Color();
function part(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; }
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  const n = g.attributes.position.count, a = new Float32Array(n * 3); COL.set(color);
  for (let i = 0; i < n; i++) { a[i * 3] = COL.r; a[i * 3 + 1] = COL.g; a[i * 3 + 2] = COL.b; }
  g.setAttribute('color', new T.BufferAttribute(a, 3)); return g;
}
function merge(parts) {
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.attributes.position.array, o); col.set(p.attributes.color.array, o); o += p.attributes.position.count * 3; p.dispose(); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.computeVertexNormals(); return g;
}
const Bx = (w, h, d) => new T.BoxGeometry(w, h, d), Cy = (t, b, h, s = 8) => new T.CylinderGeometry(t, b, h, s), Co = (r, h, s = 8) => new T.ConeGeometry(r, h, s);
const Ic = r => new T.IcosahedronGeometry(r, 0), Dd = r => new T.DodecahedronGeometry(r, 0), Sp = (r, w = 9, h = 7) => new T.SphereGeometry(r, w, h);
const matVC = new T.MeshLambertMaterial({ vertexColors: true });
const matGlow = new T.MeshBasicMaterial({ vertexColors: true });

// ---------------------------------------------------------------- cars
function carGeo(shape, color, accent) {
  const P = [], L = [], dark = 0x23262c, glass = 0x24344a, tire = 0x17181b, rim = 0xc9ced6, head = 0xfff6c8, tail = 0xff2a2a;
  const wheel = (x, y, z, r, w) => { P.push(part(Cy(r, r, w, 10), tire, x, y, z, 0, 0, Math.PI / 2)); P.push(part(Cy(r * .55, r * .55, w + .04, 8), rim, x, y, z, 0, 0, Math.PI / 2)); };
  const lights = (hx, hy, hz, ty, tz, w = .45) => { for (const s of [-1, 1]) { L.push(part(Bx(w, .2, .08), head, s * hx, hy, hz)); L.push(part(Bx(w, .18, .08), tail, s * hx, ty, tz)); } };
  if (shape === 'hatch') {
    P.push(part(Bx(2, .75, 3.8), color, 0, .82, 0), part(Bx(1.76, .7, 2.1), glass, 0, 1.52, -.35), part(Bx(1.82, .14, 1.95), color, 0, 1.92, -.35));
    P.push(part(Bx(2.06, .28, .3), dark, 0, .55, 1.95), part(Bx(2.06, .28, .3), dark, 0, .55, -1.95), part(Bx(.35, .02, 1.4), accent, 0, 1.2, 1.15));
    for (const [x, z] of [[1, 1.25], [-1, 1.25], [1, -1.25], [-1, -1.25]]) wheel(x, .45, z, .45, .42);
    lights(.62, .92, 1.91, .98, -1.91);
  } else if (shape === 'buggy') {
    P.push(part(Bx(1.7, .55, 3.0), color, 0, 1.05, 0), part(Bx(1.5, .35, 1.2), color, 0, 1.35, 1.0), part(Bx(.9, .5, .7), dark, 0, 1.5, -.3));
    for (const s of [-1, 1]) { P.push(part(Bx(.12, 1.1, .12), dark, s * .75, 1.85, -.75), part(Bx(.12, 1.0, .12), dark, s * .75, 1.8, .35)); }
    P.push(part(Bx(1.62, .12, 1.25), accent, 0, 2.4, -.2), part(Bx(1.9, .2, .3), dark, 0, .9, 1.6));
    for (const [x, z] of [[1.15, 1.2], [-1.15, 1.2], [1.15, -1.2], [-1.15, -1.2]]) wheel(x, .62, z, .62, .55);
    lights(.45, 1.15, 1.52, 1.15, -1.52, .35);
  } else if (shape === 'muscle') {
    P.push(part(Bx(2.1, .62, 4.5), color, 0, .72, 0), part(Bx(1.8, .55, 1.8), glass, 0, 1.3, -.55), part(Bx(1.86, .12, 1.6), color, 0, 1.62, -.55));
    P.push(part(Bx(.28, .02, 4.52), accent, -.3, 1.04, 0), part(Bx(.28, .02, 4.52), accent, .3, 1.04, 0), part(Bx(.7, .25, .9), dark, 0, 1.15, 1.2));
    P.push(part(Bx(2.14, .25, .25), dark, 0, .5, 2.28), part(Bx(2.0, .1, .45), dark, 0, 1.2, -2.05), part(Bx(.12, .2, .12), dark, .8, 1.08, -2.05), part(Bx(.12, .2, .12), dark, -.8, 1.08, -2.05));
    for (const [x, z] of [[1.05, 1.5], [-1.05, 1.5], [1.05, -1.45], [-1.05, -1.45]]) wheel(x, .48, z, .5, .48);
    lights(.68, .8, 2.26, .85, -2.26, .5);
  } else if (shape === 'sport') {
    P.push(part(Bx(2.05, .5, 4.3), color, 0, .6, 0), part(Bx(1.7, .45, 1.9), glass, 0, 1.05, -.3, -.08), part(Bx(1.9, .25, 1.3), color, 0, .92, 1.45, .12));
    P.push(part(Bx(.35, .02, 4.32), accent, 0, .86, 0), part(Bx(2.1, .1, .5), dark, 0, 1.35, -2.0), part(Bx(.1, .5, .1), dark, .7, 1.05, -2.0), part(Bx(.1, .5, .1), dark, -.7, 1.05, -2.0));
    P.push(part(Bx(2.1, .2, .2), dark, 0, .42, 2.15));
    for (const [x, z] of [[1.03, 1.4], [-1.03, 1.4], [1.03, -1.4], [-1.03, -1.4]]) wheel(x, .44, z, .44, .46);
    lights(.68, .72, 2.16, .74, -2.16, .5);
  } else { // formula
    P.push(part(Bx(.85, .45, 3.6), color, 0, .55, .3), part(Bx(1.7, .45, 1.6), color, 0, .6, -.6), part(Bx(.7, .35, .9), dark, 0, .95, -.2));
    P.push(part(Co(.43, 1.2, 4), color, 0, .55, 2.6, Math.PI / 2, Math.PI / 4), part(Bx(2.3, .1, .55), accent, 0, .3, 2.55), part(Bx(2.0, .12, .6), accent, 0, 1.5, -2.0));
    P.push(part(Bx(.12, .8, .4), dark, .55, 1.05, -2.0), part(Bx(.12, .8, .4), dark, -.55, 1.05, -2.0), part(Bx(.5, .5, .5), 0xffffff, 0, 1.2, -.2));
    for (const [x, z] of [[1.15, 1.6], [-1.15, 1.6], [1.15, -1.45], [-1.15, -1.45]]) wheel(x, .5, z, .5, .6);
    for (const s of [-1, 1]) L.push(part(Bx(.3, .12, .08), tail, s * .5, 1.45, -2.32));
  }
  return { body: merge(P), lights: L.length ? merge(L) : null };
}
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c);
})();
const shadowMat = new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
function makeCar(def, ownMats = false) {
  const g = new T.Group(), tilt = new T.Group(); g.add(tilt);
  const { body, lights } = carGeo(def.shape, def.color, def.accent);
  const mb = ownMats ? matVC.clone() : matVC, ml = ownMats ? matGlow.clone() : matGlow;
  g.userData.mats = ownMats ? [mb, ml] : [];
  tilt.add(new T.Mesh(body, mb)); if (lights) tilt.add(new T.Mesh(lights, ml));
  const sh = new T.Mesh(new T.PlaneGeometry(3.2, 5.6), shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = .06; g.add(sh);
  g.userData.tilt = tilt; return g;
}

// ---------------------------------------------------------------- obstacles and pickups
const OBS = {
  cone: { hw: 1.6, geo: () => { const P = []; for (const s of [-.85, .85]) P.push(part(Bx(1.4, .16, 1.4), 0x222222, s, .08, 0), part(Co(.68, 1.9, 10), 0xff6a00, s, 1.1, 0), part(Cy(.4, .5, .3, 10), 0xffffff, s, 1.0, 0)); return merge(P); } },
  barrel: { hw: 1.6, geo: () => { const P = []; for (const s of [-.82, .82]) P.push(part(Cy(.75, .75, 1.7, 10), 0xff7a00, s, .85, 0), part(Cy(.77, .77, .22, 10), 0xffffff, s, .55, 0), part(Cy(.77, .77, .22, 10), 0xffffff, s, 1.2, 0)); return merge(P); } },
  barrier: { hw: 1.65, geo: () => { const P = []; for (let i = 0; i < 4; i++) P.push(part(Bx(.82, 1.3, .9), i % 2 ? 0xffffff : 0xe8261c, -1.23 + i * .82, .65, 0)); P.push(part(Bx(3.4, .2, 1.1), 0x888888, 0, .1, 0)); return merge(P); } },
  crate: { hw: 1.55, geo: () => { const P = []; for (const s of [-.78, .78]) P.push(part(Bx(1.5, 1.5, 1.5), 0xb9803e, s, .75, 0), part(Bx(1.56, .2, 1.56), 0x7d5124, s, 1.4, 0), part(Bx(1.56, .2, 1.56), 0x7d5124, s, .1, 0)); P.push(part(Bx(1.3, 1.3, 1.3), 0xc98f4a, 0, 2.15, 0, 0, .3)); return merge(P); } },
  rock: { hw: 1.6, geo: () => merge([part(Dd(1.5), 0x9a6a45, -.4, .9, 0, .3, .2, 0, 1.15, .85, 1), part(Dd(1.0), 0x86593a, 1.0, .6, .2, .5, .7, 0)]) },
  snowman: { hw: 1.4, geo: () => merge([part(Sp(1.05), 0xffffff, 0, .9, 0), part(Sp(.78), 0xf4f7fa, 0, 2.3, 0), part(Sp(.52), 0xffffff, 0, 3.3, 0), part(Co(.13, .7, 6), 0xff7a00, 0, 3.3, .75, Math.PI / 2), part(Cy(.42, .42, .55, 8), 0x1c1c1c, 0, 3.95, 0), part(Cy(.65, .65, .08, 10), 0x1c1c1c, 0, 3.7, 0), part(Bx(1.7, .12, .12), 0x7a4a22, 0, 2.3, 0, 0, 0, .4), part(Sp(1.0), 0xffffff, 1.3, .6, 0, 0, 0, 0, 1, .6, 1)]) },
};
const obsGeo = {}; for (const k in OBS) obsGeo[k] = OBS[k].geo();
const coinGeo = new T.CylinderGeometry(.75, .75, .2, 14); coinGeo.rotateX(Math.PI / 2);
const coinMat = new T.MeshLambertMaterial({ color: 0xffc61a, emissive: 0x7a5200 });
const PW = {
  boost: { name: 'Turbo', color: 0xff7a00, css: '#ff7a00' },
  shield: { name: 'Shield', color: 0x22c7ff, css: '#22c7ff' },
  magnet: { name: 'Magnet', color: 0xff2d55, css: '#ff2d55' },
};
const pwGeo = {
  boost: merge([part(Co(.7, 1.4, 6), 0xff7a00, 0, .35, 0), part(Co(.7, 1.4, 6), 0xffb000, 0, -.55, 0)]),
  shield: merge([part(Ic(.95), 0x22c7ff)]),
  magnet: merge([part(new T.TorusGeometry(.7, .26, 6, 12, Math.PI), 0xff2d55, 0, -.1, 0, 0, 0, Math.PI), part(Bx(.52, .4, .52), 0xdddddd, .7, .15, 0), part(Bx(.52, .4, .52), 0xdddddd, -.7, .15, 0)]),
};
const ringGeo = new T.RingGeometry(1.1, 1.5, 20); ringGeo.rotateX(-Math.PI / 2);

// ---------------------------------------------------------------- track
function buildTrack(c) {
  const M = 4096, raw = [];
  for (let i = 0; i <= M; i++) {
    const th = (c.rev ? -1 : 1) * i / M * Math.PI * 2; let r = c.R, h = 0;
    for (const [k, a, p] of c.shape) r += c.R * a * Math.sin(k * th + p);
    for (const [m, A, p] of c.hills) h += A * Math.sin(m * th + p);
    raw.push(new T.Vector3((c.mir ? -1 : 1) * Math.cos(th) * r, h, -Math.sin(th) * r));
  }
  const cum = [0]; for (let i = 1; i <= M; i++) cum.push(cum[i - 1] + raw[i].distanceTo(raw[i - 1]));
  const L = cum[M], N = Math.round(L / 1.5), ds = L / N, P = [];
  let j = 0;
  for (let i = 0; i < N; i++) { const s = i * ds; while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j]); P.push(raw[j].clone().lerp(raw[j + 1], f)); }
  const Tn = [], Rt = [], Up = [], Y = new T.Vector3(0, 1, 0);
  for (let i = 0; i < N; i++) {
    const t = P[(i + 1) % N].clone().sub(P[(i - 1 + N) % N]).normalize();
    const r = t.clone().cross(Y).normalize(); Tn.push(t); Rt.push(r); Up.push(r.clone().cross(t).normalize());
  }
  let maxR = 0, minY = 1e9, maxY = -1e9; for (const p of P) { maxR = Math.max(maxR, Math.hypot(p.x, p.z)); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const tr = { N, L, ds, P, Tn, Rt, Up, maxR, minY, maxY };
  tr.frame = (s, o) => {
    s = ((s % L) + L) % L; const x = s / ds, i = Math.floor(x) % N, k = (i + 1) % N, f = x - Math.floor(x);
    o.pos.copy(P[i]).lerp(P[k], f); o.tan.copy(Tn[i]).lerp(Tn[k], f).normalize(); o.right.copy(Rt[i]).lerp(Rt[k], f).normalize();
    o.up.copy(Up[i]).lerp(Up[k], f).normalize(); o.left.copy(o.right).negate(); return o;
  };
  return tr;
}
const mkFrame = () => ({ pos: new T.Vector3(), tan: new T.Vector3(), right: new T.Vector3(), up: new T.Vector3(), left: new T.Vector3() });
const F1 = mkFrame(), F2 = mkFrame(), F3 = mkFrame();
const M4 = new T.Matrix4();
function placeOn(obj, dist, d, lift = 0) {
  const f = track.frame(dist, F3);
  obj.position.copy(f.pos).addScaledVector(f.right, d).addScaledVector(f.up, lift);
  M4.makeBasis(f.left, f.up, f.tan); obj.quaternion.setFromRotationMatrix(M4);
}

// ---------------------------------------------------------------- renderer and scene
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
$('#view').appendChild(renderer.domElement);
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(64, 1, .3, 1600);
const hemi = new T.HemisphereLight(0xffffff, 0x444444, 1), sun = new T.DirectionalLight(0xffffff, .8);
sun.position.set(220, 320, 140); scene.add(hemi, sun);
const dyn = new T.Group(); scene.add(dyn);
let snowFx = null, rainFx = null, world = null, track = null, curC = null, sky = null, miniImg = null, miniXf = null;
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w / h < .8 ? 78 : 64; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

function disposeDeep(o) { o.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material && n.material.userData.own) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); } }); }
const ownMat = m => { m.userData.own = true; return m; };

function ribbon(d0, d1, lift, colorFn, filter, lift1 = lift) {
  const pos = [], col = [], N = track.N, a0 = new T.Vector3(), a1 = new T.Vector3(), b0 = new T.Vector3(), b1 = new T.Vector3();
  const pt = (o, i, d, l) => o.copy(track.P[i]).addScaledVector(track.Rt[i], d).addScaledVector(track.Up[i], l);
  for (let i = 0; i < N; i++) {
    if (filter && !filter(i)) continue;
    const j = (i + 1) % N; pt(a0, i, d0, lift); pt(a1, i, d1, lift1); pt(b0, j, d0, lift); pt(b1, j, d1, lift1);
    for (const v of [a0, a1, b0, a1, b1, b0]) pos.push(v.x, v.y, v.z);
    COL.set(colorFn(i)); for (let k = 0; k < 6; k++) col.push(COL.r, COL.g, COL.b);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
}

function buildWorld(c) {
  if (curC === c && world) return;
  if (world) { scene.remove(world); disposeDeep(world); } snowFx = null;
  curC = c; world = new T.Group(); scene.add(world);
  track = buildTrack(c); const th = c.th; seed = 1234 + c.R;
  scene.fog = new T.Fog(th.fog, th.fogN || 80, th.fogF || 560); renderer.setClearColor(th.fog);
  hemi.color.set(th.hemi[0]); hemi.groundColor.set(th.hemi[1]); hemi.intensity = th.hemi[2]; sun.intensity = th.sun; sun.color.set(th.sunC || 0xffffff);

  // sky dome
  const sg = new T.SphereGeometry(1200, 24, 14), sc = [], top = new T.Color(th.sky), hor = new T.Color(th.hor);
  for (let i = 0; i < sg.attributes.position.count; i++) { const y = sg.attributes.position.getY(i) / 1200; COL.copy(hor).lerp(top, clamp(y * 1.6, 0, 1)); sc.push(COL.r, COL.g, COL.b); }
  sg.setAttribute('color', new T.Float32BufferAttribute(sc, 3));
  sky = new T.Mesh(sg, ownMat(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })));
  world.add(sky);
  if (th.night) {
    const sp = []; for (let i = 0; i < 500; i++) { const a = srnd() * 6.283, e = .15 + srnd() * 1.3; sp.push(Math.cos(a) * Math.cos(e) * 1100, Math.sin(e) * 1100, Math.sin(a) * Math.cos(e) * 1100); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    sky.add(new T.Points(g, ownMat(new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }))));
  }

  // road surface, markings, curbs, shoulders
  const roadC = new T.Color(th.road), roadC2 = roadC.clone().offsetHSL(0, 0, .025);
  const lit = th.night ? matGlow : matVC;
  world.add(new T.Mesh(ribbon(-HALF, HALF, 0, i => (i >> 3) % 2 ? roadC : roadC2), matVC));
  for (const d of [-LANE_W / 2, LANE_W / 2]) world.add(new T.Mesh(ribbon(d - .14, d + .14, .03, () => 0xffffff, i => i % 6 < 3), lit));
  for (const s of [-1, 1]) {
    world.add(new T.Mesh(ribbon(s * (HALF - .55), s * (HALF - .3), .03, () => th.night ? th.curb[1] : 0xffffff), lit));
    const a = s < 0 ? -HALF - 1.3 : HALF, b = s < 0 ? -HALF : HALF + 1.3;
    world.add(new T.Mesh(ribbon(a, b, .12, i => th.curb[(i >> 2) % 2]), lit));
    const c0 = s < 0 ? -HALF - 4.5 : HALF + 1.3, c1 = s < 0 ? -HALF - 1.3 : HALF + 4.5;
    if (th.banks) world.add(new T.Mesh(s < 0 ? ribbon(-HALF - 4.5, -HALF - 1.3, 1.7, () => 0xffffff, null, .1) : ribbon(HALF + 1.3, HALF + 4.5, .1, () => 0xffffff, null, 1.7), matVC));
    else world.add(new T.Mesh(ribbon(c0, c1, -.05, () => th.shoulder), matVC));
  }
  // side skirts so the road never floats over a dip
  for (const s of [-1, 1]) world.add(new T.Mesh(ribbon(s * (HALF + 4.5), s * (HALF + 4.6), -2.5, () => th.shoulder), matVC));

  // terrain
  const pts = []; for (let i = 0; i < track.N; i += 2) pts.push(track.P[i]);
  const px = Float32Array.from(pts, p => p.x), pz = Float32Array.from(pts, p => p.z), py = Float32Array.from(pts, p => p.y);
  const Bd = track.maxR + 150, base = track.minY - 2;
  const noise = (x, z) => th.hill * (Math.sin(x * .013 + 1.3) * Math.cos(z * .011 - .7) + .55 * Math.sin(x * .029 + z * .023) + .3 * Math.cos(z * .051 - x * .017));
  const hinfo = { h: 0, dist: 0 };
  const H = (x, z) => {
    let best = 1e12, bh = 0;
    for (let i = 0; i < px.length; i++) { const dx = px[i] - x, dz = pz[i] - z, d = dx * dx + dz * dz; if (d < best) { best = d; bh = py[i]; } }
    const dist = Math.sqrt(best), w = smooth(HALF + 5, HALF + 70, dist);
    let h = lerp(bh - .6, noise(x, z) + bh * .35, w);
    if (dist < HALF + 12) h = Math.min(h, bh - .6);
    const e = Math.max(Math.abs(x), Math.abs(z)) / Bd; h = lerp(h, base, smooth(.8, 1, e));
    hinfo.h = h; hinfo.dist = dist; return hinfo;
  };
  const seg = Math.ceil(2 * Bd / 7), tg0 = new T.PlaneGeometry(2 * Bd, 2 * Bd, seg, seg); tg0.rotateX(-Math.PI / 2);
  const tp = tg0.attributes.position; for (let i = 0; i < tp.count; i++) tp.setY(i, H(tp.getX(i), tp.getZ(i)).h);
  const tg = tg0.toNonIndexed(); tg0.dispose(); tg.deleteAttribute('uv'); tg.computeVertexNormals();
  const tc = new Float32Array(tg.attributes.position.count * 3), nrm = tg.attributes.normal, g1 = new T.Color(th.g1), g2 = new T.Color(th.g2), st = new T.Color(th.steep);
  for (let t = 0; t < tc.length / 9; t++) {
    const ny = nrm.getY(t * 3); COL.copy(srnd() < .5 ? g1 : g2).lerp(st, smooth(.97, .85, ny)).offsetHSL(0, 0, (srnd() - .5) * .03);
    for (let k = 0; k < 3; k++) { tc[t * 9 + k * 3] = COL.r; tc[t * 9 + k * 3 + 1] = COL.g; tc[t * 9 + k * 3 + 2] = COL.b; }
  }
  tg.setAttribute('color', new T.BufferAttribute(tc, 3));
  world.add(new T.Mesh(tg, matVC));
  const far = new T.Mesh(new T.PlaneGeometry(5000, 5000), ownMat(new T.MeshLambertMaterial({ color: th.g2 })));
  far.rotation.x = -Math.PI / 2; far.position.y = base - .05; world.add(far);

  // start gate and grandstand
  const f0 = track.frame(0, F1), gate = new T.Group();
  gate.position.copy(f0.pos); M4.makeBasis(f0.left, f0.up, f0.tan); gate.quaternion.setFromRotationMatrix(M4);
  const cc = document.createElement('canvas'); cc.width = 256; cc.height = 32; const cx = cc.getContext('2d');
  for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { cx.fillStyle = (x + y) % 2 ? '#111' : '#fff'; cx.fillRect(x * 8, y * 8, 8, 8); }
  const line = new T.Mesh(new T.PlaneGeometry(2 * HALF, 2.4), ownMat(new T.MeshLambertMaterial({ map: new T.CanvasTexture(cc) })));
  line.rotation.x = -Math.PI / 2; line.position.y = .05; gate.add(line);
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 64; const bx = bc.getContext('2d');
  bx.fillStyle = '#e8261c'; bx.fillRect(0, 0, 512, 64); bx.fillStyle = '#fff'; bx.font = 'bold 40px "Russo One", sans-serif'; bx.textAlign = 'center'; bx.textBaseline = 'middle'; bx.fillText('TRACK  TITANS', 256, 34);
  for (let x = 0; x < 6; x++) for (let y = 0; y < 8; y++) { bx.fillStyle = (x + y) % 2 ? '#111' : '#fff'; bx.fillRect(x * 8, y * 8, 8, 8); bx.fillRect(464 + x * 8, y * 8, 8, 8); }
  const banner = new T.Mesh(new T.PlaneGeometry(2 * HALF + 3, 2.2), ownMat(new T.MeshBasicMaterial({ map: new T.CanvasTexture(bc), side: T.DoubleSide })));
  banner.position.set(0, 8.2, 0); banner.rotation.y = Math.PI; gate.add(banner);
  const gp = [part(Bx(.9, 9.4, .9), 0x2a2d33, HALF + 2, 4.6, 0), part(Bx(.9, 9.4, .9), 0x2a2d33, -HALF - 2, 4.6, 0), part(Bx(2 * HALF + 5, .5, .7), 0x2a2d33, 0, 9.5, 0)];
  const stand = [];
  for (let k = 0; k < 6; k++) stand.push(part(Bx(30, .8, 2.2), 0x9aa3ad, 0, .4 + k * .8, k * 2.2));
  for (let k = 0; k < 6; k++) for (let q = 0; q < 18; q++) if (srnd() < .8) stand.push(part(Bx(.8, 1.1, .7), new T.Color().setHSL(srnd(), .7, .55).getHex(), -13.5 + q * 1.6, 1.35 + k * .8, k * 2.2 - .3));
  stand.push(part(Bx(32, .4, 14), 0xd23a2a, 0, 6.2, 6.5, -.15));
  const sg2 = merge(stand); sg2.rotateY(-Math.PI / 2); sg2.translate(-(HALF + 13), 0, 0);
  gate.add(new T.Mesh(merge(gp), matVC), new T.Mesh(sg2, matVC));
  world.add(gate);

  // scenery
  const items = [], place = (n, minD, maxD, fn) => {
    let tries = 0;
    while (n > 0 && tries++ < n * 40) {
      const x = (srnd() * 2 - 1) * Bd * .97, z = (srnd() * 2 - 1) * Bd * .97, i = H(x, z);
      if (i.dist < minD || i.dist > maxD) continue;
      if (Math.hypot(x - f0.pos.x, z - f0.pos.z) < 40) continue;
      fn(x, i.h, z); n--;
    }
  };
  const inst = (geo, mat, list) => {
    if (!list.length) return; const im = new T.InstancedMesh(geo, mat, list.length), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sc = new T.Vector3();
    list.forEach((o, i) => { q.setFromEuler(e.set(0, o.r || 0, 0)); im.setMatrixAt(i, M4.compose(v.set(o.x, o.y, o.z), q, sc.set(o.s * (o.sx || 1), o.s * (o.sy || 1), o.s * (o.sz || 1)))); if (o.c !== undefined) im.setColorAt(i, COL.set(o.c)); });
    world.add(im);
  };
  const add = (arr, s0, s1) => (x, y, z) => arr.push({ x, y, z, s: lerp(s0, s1, srnd()), r: srnd() * 6.28 });
  if (th.scen === 'meadow' || th.scen === 'frost') {
    const snow = th.scen === 'frost';
    const pine = merge([part(Cy(.35, .45, 2.4, 5), 0x6b4423, 0, 1.2, 0), part(Co(2.4, 4, 7), snow ? 0x2f6b4a : 0x2e7d3a, 0, 3.6, 0), part(Co(1.8, 3.2, 7), snow ? 0x37805a : 0x38913f, 0, 5.4, 0), part(Co(1.0, 1.8, 7), snow ? 0xffffff : 0x43a347, 0, 6.9, 0)]);
    const round = merge([part(Cy(.35, .5, 2.4, 5), 0x6b4423, 0, 1.2, 0), part(Ic(2.3), 0x4caf50, 0, 3.8, 0), part(Ic(1.6), 0x66bb6a, .6, 5.1, .3)]);
    const bush = merge([part(Ic(1.3), snow ? 0xe8eef3 : 0x3f9a45, 0, .7, 0), part(Ic(.9), snow ? 0xffffff : 0x52b356, .9, .5, .3)]);
    const rock = merge([part(Dd(1.4), 0x8b8f96, 0, .6, 0, .3, .4, 0, 1, .7, 1)]);
    const A = [], Bq = [], Cq = [], Dq = [];
    place(snow ? 520 : 220, HALF + 9, 70, add(A, .8, 1.7)); place(snow ? 120 : 160, HALF + 9, 1e9, add(snow ? A : Bq, 1.2, 2.2));
    place(snow ? 60 : 140, HALF + 8, 1e9, add(Cq, .7, 1.3)); place(snow ? 140 : 60, HALF + 8, 1e9, add(Dq, .6, snow ? 2.6 : 1.6));
    inst(pine, matVC, A); inst(round, matVC, Bq); inst(bush, matVC, Cq); inst(rock, matVC, Dq);
    if (snow) {
      const sm = []; place(24, HALF + 9, 60, add(sm, .8, 1.1)); inst(obsGeo.snowman.clone(), matVC, sm);
      const cg = merge([part(new T.OctahedronGeometry(1, 0), 0xa8ecff, 0, 2, 0, 0, 0, 0, .8, 2.4, .8), part(new T.OctahedronGeometry(1, 0), 0x7fd8ff, 1, 1.2, .3, 0, 0, .5, .5, 1.5, .5), part(new T.OctahedronGeometry(1, 0), 0xc9f4ff, -.9, 1, -.2, 0, 0, -.4, .45, 1.3, .45)]);
      const cm = ownMat(new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a7fb0, transparent: true, opacity: .88 }));
      const cr = []; place(110, HALF + 7, 1e9, add(cr, .8, 2.2)); inst(cg, cm, cr);
      const sp = new Float32Array(2400 * 3); for (let i = 0; i < sp.length; i++) sp[i] = (srnd() - .5) * 160;
      const sgeo = new T.BufferGeometry(); sgeo.setAttribute('position', new T.BufferAttribute(sp, 3));
      if (th.snow !== false) { snowFx = new T.Points(sgeo, ownMat(new T.PointsMaterial({ color: 0xffffff, size: .35, transparent: true, opacity: .9 }))); snowFx.frustumCulled = false; world.add(snowFx); }
    }
    else {
      const house = merge([part(Bx(6, 4, 5), 0xfff3d6, 0, 2, 0), part(Co(5, 3, 4), 0xc0392b, 0, 5.5, 0, 0, Math.PI / 4, 0, 1, 1, .8), part(Bx(1.2, 2, .1), 0x6b4423, 0, 1, 2.52), part(Bx(1, 1, .1), 0x7fc8ff, 1.8, 2.4, 2.52), part(Bx(1, 1, .1), 0x7fc8ff, -1.8, 2.4, 2.52)]);
      const hs = []; place(14, HALF + 18, 1e9, add(hs, 1, 1.4)); inst(house, matVC, hs);
    }
  } else if (th.scen === 'canyon') {
    const cactus = merge([part(Cy(.55, .62, 5, 7), 0x3e8e41, 0, 2.5, 0), part(Cy(.33, .33, 1.3, 6), 0x3e8e41, .85, 2.2, 0, 0, 0, Math.PI / 2), part(Cy(.33, .33, 1.8, 6), 0x3e8e41, 1.5, 3.0, 0), part(Cy(.33, .33, 1.1, 6), 0x3e8e41, -.8, 3.0, 0, 0, 0, Math.PI / 2), part(Cy(.33, .33, 1.4, 6), 0x3e8e41, -1.35, 3.6, 0)]);
    const rock = merge([part(Dd(2), 0xb0643a, 0, .8, 0, .3, .4, 0, 1.3, .8, 1), part(Dd(1.2), 0xc47a48, 1.6, .5, .4)]);
    const bush = merge([part(Ic(.9), 0x9c8f4a, 0, .5, 0), part(Ic(.6), 0xb3a35a, .6, .4, .3)]);
    const A = [], Bq = [], Cq = [];
    place(170, HALF + 8, 1e9, add(A, .8, 1.5)); place(120, HALF + 8, 1e9, add(Bq, .6, 2.2)); place(140, HALF + 7, 1e9, add(Cq, .8, 1.4));
    inst(cactus, matVC, A); inst(rock, matVC, Bq); inst(bush, matVC, Cq);
  } else {
    const wc = document.createElement('canvas'); wc.width = 64; wc.height = 128; const wx = wc.getContext('2d');
    wx.fillStyle = '#111426'; wx.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 124; y += 8) for (let x = 4; x < 60; x += 8) { const r = srnd(); wx.fillStyle = r < .45 ? '#1c2038' : r < .8 ? '#ffd77a' : r < .9 ? '#5ff0ff' : '#ff6ad5'; wx.fillRect(x, y, 5, 5); }
    const wt = new T.CanvasTexture(wc); wt.magFilter = T.NearestFilter;
    const bm = ownMat(new T.MeshLambertMaterial({ map: wt, emissive: 0xffffff, emissiveMap: wt, emissiveIntensity: .95 }));
    const bg = new T.BoxGeometry(1, 1, 1); bg.translate(0, .5, 0);
    const bl = [], hue = [0xffffff, 0xd8e0ff, 0xffe0f0, 0xe0fff8];
    place(170, HALF + 16, 1e9, (x, y, z) => bl.push({ x, y: y - 1, z, s: 1, sx: 10 + srnd() * 14, sy: 14 + srnd() * 60, sz: 10 + srnd() * 14, r: srnd() * 3.14, c: hue[(srnd() * 4) | 0] }));
    for (let k = 0; k < 70; k++) { const a = k / 70 * 6.283 + srnd() * .05, rr = Bd + 40 + srnd() * 180; bl.push({ x: Math.cos(a) * rr, y: base, z: Math.sin(a) * rr, s: 1, sx: 18 + srnd() * 20, sy: 60 + srnd() * 150, sz: 18 + srnd() * 20, r: srnd() * 3, c: hue[k % 4] }); }
    inst(bg, bm, bl);
    const pole = merge([part(Cy(.15, .2, 7, 6), 0x555a66, 0, 3.5, 0), part(Bx(.2, .2, 2), 0x555a66, 0, 7, -1)]);
    const lamp = merge([part(Bx(.6, .25, 1.1), 0xfff0b0, 0, 6.85, -1.8)]);
    const pl = [];
    for (let i = 0; i < track.N; i += 16) for (const s of [-1, 1]) { const p = track.P[i], r = track.Rt[i], d = s * (HALF + 3); pl.push({ x: p.x + r.x * d, y: p.y - .1, z: p.z + r.z * d, s: 1, r: Math.atan2(r.x * s, r.z * s) }); }
    inst(pole, matVC, pl); inst(lamp, matGlow, pl);
  }

  // rain: streaks falling in a box that travels with the camera
  rainFx = null;
  if (th.rain) {
    const n = 1500, rp = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (srnd() - .5) * 120, y = srnd() * 60, z = (srnd() - .5) * 120; rp.set([x, y, z, x + .15, y - 1.6, z], i * 6); }
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.BufferAttribute(rp, 3));
    rainFx = new T.LineSegments(rg, ownMat(new T.LineBasicMaterial({ color: th.night ? 0x8a9ac8 : 0xd6e2ee, transparent: true, opacity: .55 }))); rainFx.frustumCulled = false; world.add(rainFx);
  }

  // distant mountains / mesas
  if (th.scen !== 'neon') {
    const mts = []; const mat = ownMat(new T.MeshLambertMaterial({ vertexColors: true, fog: false }));
    const mcol = new T.Color(th.mtn).lerp(new T.Color(th.fog), .35).getHex(), ccol = new T.Color(th.cap).lerp(new T.Color(th.fog), .25).getHex();
    for (let k = 0; k < 30; k++) {
      const a = k / 30 * 6.283 + srnd() * .15, rr = Bd + (th.snow ? 70 : 120) + srnd() * 220, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (th.scen === 'canyon') { const r = 40 + srnd() * 60, h = 40 + srnd() * 70; mts.push(part(Cy(r * .85, r, h, 7), mcol, x, base + h / 2, z, 0, srnd()), part(Cy(r * .8, r * .85, 4, 7), ccol, x, base + h + 2, z)); }
      else { const big = th.snow ? 1.5 : 1, r = (70 + srnd() * 90) * big, h = (90 + srnd() * 130) * big; mts.push(part(Co(r, h, 6), mcol, x, base + h / 2, z, 0, srnd()), part(Co(r * .32, h * .32, 6), ccol, x, base + h * .84 + .5, z, 0, srnd())); }
    }
    world.add(new T.Mesh(merge(mts), mat));
  }

  // minimap image
  const mc = document.createElement('canvas'); mc.width = mc.height = 260; const mx = mc.getContext('2d');
  const msc = 110 / track.maxR; miniXf = p => [130 + p.x * msc, 130 + p.z * msc];
  mx.lineJoin = 'round'; mx.lineWidth = 12; mx.strokeStyle = 'rgba(255,255,255,.9)'; mx.beginPath();
  track.P.forEach((p, i) => { const [x, y] = miniXf(p); i ? mx.lineTo(x, y) : mx.moveTo(x, y); }); mx.closePath(); mx.stroke();
  mx.lineWidth = 6; mx.strokeStyle = '#2b2f38'; mx.stroke();
  const [sx, sy] = miniXf(track.P[0]); mx.fillStyle = '#ffc61a'; mx.fillRect(sx - 7, sy - 7, 14, 14);
  miniImg = mc;
}
function trackPreview(c, canvas) {
  const tr = buildTrackLite(c), x = canvas.getContext('2d'), W = canvas.width, Hh = canvas.height, sc = Math.min(W, Hh) * .42 / tr.maxR;
  x.fillStyle = '#' + new T.Color(c.th.g1).getHexString(); if (c.th.night) x.fillStyle = '#1c1540'; x.fillRect(0, 0, W, Hh);
  x.lineJoin = 'round'; x.lineWidth = 9; x.strokeStyle = '#fff'; x.beginPath(); tr.pts.forEach((p, i) => { const px = W / 2 + p[0] * sc, py = Hh / 2 + p[1] * sc; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.closePath(); x.stroke();
  x.lineWidth = 5; x.strokeStyle = '#' + new T.Color(c.th.road).getHexString(); x.stroke();
}
function buildTrackLite(c) {
  const pts = []; let maxR = 0;
  for (let i = 0; i < 360; i++) { const th = i / 360 * 6.283; let r = c.R; for (const [k, a, p] of c.shape) r += c.R * a * Math.sin(k * th + p); pts.push([Math.cos(th) * r, -Math.sin(th) * r]); maxR = Math.max(maxR, r); }
  return { pts, maxR };
}

// ---------------------------------------------------------------- fair obstacle generator
// Rows of obstacles are spaced so that, from ANY free lane of the previous row, a free lane of the
// next row can be reached in time: reaction time + lane-change time per lane + the time it takes
// to drive past the obstacles themselves. Every row leaves at least one lane open.
function genRows(L, lv, speed, laneTime, rng = Math.random, extra = 0) {
  const rows = [], end = lv.laps * L - 60, clearT = 7 / speed;
  let d = 170, prevFree = [0, 1, 2];
  const steps = (A, Bs) => Math.max(...A.map(a => Math.min(...Bs.map(b => Math.abs(a - b)))));
  while (true) {
    let gapT = lv.gap * (0.85 + rng() * 0.4), blocked, free;
    for (let tries = 0; ; tries++) {
      const two = rng() < lv.dbl;
      if (two) { const open = (rng() * 3) | 0; blocked = [0, 1, 2].filter(l => l !== open); }
      else blocked = [(rng() * 3) | 0];
      free = [0, 1, 2].filter(l => !blocked.includes(l));
      const need = REACTION + extra + steps(prevFree, free) * laneTime * 1.35 + clearT;
      if (gapT >= need) break;
      if (tries > 6) { gapT = need; break; }
    }
    d += gapT * speed;
    if (d > end) break;
    rows.push({ dist: d, blocked, free, gapT });
    prevFree = free;
  }
  return rows;
}
function checkFair(rows, speed, laneTime, extra = 0) {
  let prev = [0, 1, 2], last = 170 - 0, bad = 0;
  for (const r of rows) {
    if (!r.free.length) bad++;
    const t = (r.dist - last) / speed, need = REACTION + extra + Math.max(...prev.map(a => Math.min(...r.free.map(b => Math.abs(a - b))))) * laneTime * 1.35 + 7 / speed;
    if (t + 1e-6 < need) bad++;
    prev = r.free; last = r.dist;
  }
  return bad;
}

// Time-trial layout: one lap of rows, repeated every lap, so a ghost meets the same obstacles you do.
// The gap from the last row of a lap to the first row of the next lap gets the same fairness check.
function lapRows(L, lv, speed, laneTime, rng, extra = 0) {
  const one = genRows(L + 60, { ...lv, laps: 1 }, speed, laneTime, rng, extra);
  const clearT = 7 / speed, steps = (A, Bs) => Math.max(...A.map(a => Math.min(...Bs.map(b => Math.abs(a - b)))));
  while (one.length > 1) {
    const a = one[one.length - 1], b = one[0];
    if ((b.dist + L - a.dist) / speed >= REACTION + extra + steps(a.free, b.free) * laneTime * 1.35 + clearT) break;
    one.pop();
  }
  return one;
}

// ---------------------------------------------------------------- race
let race = null, mode = 'menu', menuCar = null, menuCarId = null;
const input = { brake: false };
const particles = [];
{
  const pg = new T.BoxGeometry(.4, .4, .4);
  for (let i = 0; i < 40; i++) { const m = new T.Mesh(pg, new T.MeshBasicMaterial({ color: 0xffffff })); m.visible = false; scene.add(m); particles.push({ m, v: new T.Vector3(), life: 0 }); }
}
function burst(pos, colors, n = 14, power = 9) {
  let k = 0;
  for (const p of particles) { if (p.life > 0) continue; p.life = .9 + Math.random() * .4; p.m.visible = true; p.m.position.copy(pos); p.m.material.color.set(colors[k % colors.length]); p.v.set((Math.random() - .5) * power, Math.random() * power, (Math.random() - .5) * power); if (++k >= n) break; }
}

// car trails: a small pool of particles that puff out behind your car
const trailPool = [];
{
  const tg = new T.IcosahedronGeometry(.32, 0);
  for (let i = 0; i < 90; i++) { const m = new T.Mesh(tg, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, depthWrite: false })); m.visible = false; scene.add(m); trailPool.push({ m, v: new T.Vector3(), life: 0, max: 1 }); }
}
let trailAcc = 0, trailK = 0, trailIdx = 0;
const tmpTrail = new T.Vector3();
function updateTrail(dt, R) {
  const tr = TRAILS.find(t => t.id === save.look.trail);
  if (tr && tr.cols.length && R && (R.state === 'race' || R.state === 'finished') && R.p.speed > 6) {
    trailAcc += dt * (tr.kind === 'line' ? 60 : 32);
    while (trailAcc >= 1) {
      trailAcc--; const q = trailPool[trailIdx = (trailIdx + 1) % trailPool.length];
      R.p.m.localToWorld(tmpTrail.set((Math.random() - .5) * (tr.kind === 'line' ? .3 : 1.4), tr.kind === 'line' ? .5 : .6 + Math.random() * .4, -2.4));
      q.m.position.copy(tmpTrail); q.m.visible = true; q.m.material.color.set(tr.cols[trailK++ % tr.cols.length]);
      q.max = q.life = tr.kind === 'line' ? .55 : .8;
      q.v.set((Math.random() - .5) * 1.5, tr.kind === 'rise' ? 2.5 + Math.random() * 2 : tr.kind === 'fall' ? -1.5 : tr.kind === 'spark' ? (Math.random() - .3) * 4 : 0, (Math.random() - .5) * 1.5);
    }
  }
  for (const q of trailPool) if (q.life > 0) {
    q.life -= dt; q.m.position.addScaledVector(q.v, dt); const k = Math.max(0, q.life / q.max); q.m.scale.setScalar(.35 + .9 * k); q.m.material.opacity = .9 * k;
    if (q.life <= 0) q.m.visible = false;
  }
}
function clearTrail() { for (const q of trailPool) { q.life = 0; q.m.visible = false; } }
let hornCd = 0;
// your horn: the 📯 button or H. In a friend race the others hear it too (at most one honk every 0.6 s)
function honk() {
  const R = race; if (!R || mode !== 'race' || hornCd > 0 || R.state === 'results') return;
  hornCd = .6; Snd.init(); Snd.horn(save.look.horn); popup('📯 Honk!');
  if (!save.sound && !R.hornTip) { R.hornTip = true; popup('Sound is off. Turn it on in Pause to hear horns!', true); }
  if (R.mp && lob.ch) lob.ch.send('horn', { u: lobMe(), r: R.mp.race_no, h: save.look.horn });
}
function clearDyn() { while (dyn.children.length) dyn.remove(dyn.children[0]); }

function startRace(cid, n, opts = {}) {
  const mp = opts.mp || null, mods = normMods(opts.mods, cid), c = circVariant(cid, mods), lv = LV(n), modeId = mp ? 'mp' : modeDef(opts.mode).id, tt = modeId === 'tt', elim = modeId === 'elim';
  const car = mp && mp.equal ? { ...carStats(save.car), ...EQUAL_CAR } : carStats(save.car);
  const cfg = { mode: modeId, circuit: cid, level: n, mods, cup: opts.cup }, key = trackKey(cid, n, mods), extra = modReact(mods);
  save.circuit = cid; persist();
  buildWorld(c); clearDyn();
  const base = lv.speed, top = base * car.speed;
  const cup = modeId === 'cup' ? cupDef(opts.cup) : null;
  // friend races: every device builds the same layout from the lobby's seed
  const laps = tt ? TT_LAPS : elim ? RIVALS.length : lv.laps, rnd = tt ? mkRng('tt:' + key) : mp ? mkRng('mp:' + mp.seed + ':' + key) : Math.random;
  let rowsRaw;
  if (tt) { // the same lap layout repeated, built for the hardest case so it is fair for every car
    const one = lapRows(track.L, lv, base * TT_GEN_SPEED, TT_GEN_LANE, rnd, extra);
    rowsRaw = []; for (let k = 0; k < laps; k++) one.forEach((r, i) => rowsRaw.push({ ...r, dist: r.dist + k * track.L, lapIdx: i }));
  } else if (mp) rowsRaw = genRows(track.L, lv, base * TT_GEN_SPEED, TT_GEN_LANE, rnd, extra); // built for the fastest car with the slowest steering, so it is fair for every friend's car
  else rowsRaw = genRows(track.L, { ...lv, laps }, top, car.handling, Math.random, extra); // cover every lap of this race (Elimination can be longer than the level)
  const obsMat = c.th.night ? matGlow : matVC; // obstacles glow after dark so they are easy to see
  const obsTypes = c.th.obs, typeOf = {};
  const rows = rowsRaw.map((r, ri) => ({ ...r, items: r.blocked.map(l => {
    // in a time trial each lap shows the very same obstacles
    const tk = tt ? r.lapIdx + ':' + l : ri + ':' + l;
    const type = typeOf[tk] || (typeOf[tk] = obsTypes[(rnd() * obsTypes.length) | 0]), m = new T.Mesh(obsGeo[type], obsMat);
    placeOn(m, r.dist, laneOff(l)); m.visible = false; dyn.add(m);
    return { lane: l, type, hw: OBS[type].hw, m, hit: false, fly: null };
  }), done: false }));
  // coins: a line in a lane that is open in the next row, between rows
  const coins = [], pws = [];
  let prevD = 120;
  if (tt) { // no coins against the clock; a few Turbos and Shields in fixed places, the same every lap
    const lapPw = rows.filter(r => r.dist < track.L).map((r, i) => i > 2 && i % 6 === 3 ? { lapDist: r.dist, lane: r.free[(rnd() * r.free.length) | 0], type: rnd() < .7 ? 'boost' : 'shield' } : null).filter(Boolean);
    for (let k = 0; k < laps; k++) for (const w of lapPw) pws.push(mkPw(w.lapDist + k * track.L, w.lane, w.type));
  } else rows.forEach((r, i) => {
    if (i % 2 === 0 || rnd() < .35) {
      const lane = r.free[(rnd() * r.free.length) | 0], span = r.dist - prevD, cnt = clamp(Math.floor(span / 9), 3, 6);
      for (let k = 0; k < cnt; k++) { const dist = r.dist - 9 - k * 7; if (dist < prevD + 6) break; coins.push(mkCoin(dist, lane)); }
    }
    if (i > 2 && i % 6 === 3) {
      const types = ['boost', 'shield', 'magnet', 'boost'], type = types[(rnd() * types.length) | 0];
      const lane = r.free[(rnd() * r.free.length) | 0]; pws.push(mkPw(r.dist, lane, type));
    }
    prevD = r.dist;
  });
  const pm = makeCar(car); dyn.add(pm);
  const rivals = tt || mp ? [] : cupRivals(cup).map((rv, i) => {
    const m = makeCar(rv); dyn.add(m);
    const fl = new T.Mesh(new T.ConeGeometry(.45, 2.2, 8), new T.MeshBasicMaterial({ color: 0xff9a1f })); fl.rotation.x = -Math.PI / 2; fl.position.set(0, .8, -3.0); fl.visible = false; m.userData.tilt.add(fl); m.userData.flame = fl;
    let mult = lv.rival[i];
    if (cup && cup.rival === i) { mult = lv.rival[2] + .012; m.userData.tilt.add(nameTag('★ ' + rv.name)); } // the cup rival is a little quicker than the rest
    return { ...rv, m, dist: 6 + i * 6, lane: [0, 2, 1][i], d: laneOff([0, 2, 1][i]), speed: 0, mult, phase: Math.random() * 6, finished: false, time: 0, hitCd: 0, spin: 0, boost: 0, boostLap: 0, boostAt: 150 + Math.random() * (track.L - 300) };
  });
  const sh = new T.Mesh(new T.IcosahedronGeometry(2.9, 1), new T.MeshBasicMaterial({ color: 0x22c7ff, transparent: true, opacity: .25, depthWrite: false }));
  sh.position.y = 1.1; sh.visible = false; pm.userData.tilt.add(sh);
  const flame = new T.Mesh(new T.ConeGeometry(.45, 2.2, 8), new T.MeshBasicMaterial({ color: 0xff9a1f }));
  flame.rotation.x = -Math.PI / 2; flame.position.set(0, .7, -3.0); flame.visible = false; pm.userData.tilt.add(flame);
  // ghosts: your best lap here (and, later, friends' laps passed in opts.ghosts)
  const ghosts = [];
  if (tt) {
    let mine = loadGhosts()[key];
    if (opts.myCloud && (!mine || opts.myCloud.ms < mine.ms)) { mine = opts.myCloud; storeGhost(key, mine); } // best lap from another device
    const dec = mine && decodeGhost(mine.data);
    ghosts.push(mkGhost({ name: 'Your best', car: mine ? mine.car : car.id, lap: mine ? mine.ms / 1000 : 0, me: true }, dec));
    for (const g of opts.ghosts || []) { const d = decodeGhost(g.data); if (d) ghosts.push(mkGhost(g, d)); }
  }
  race = {
    cfg, key, tt, elim, elimK: 1, mp, peers: [], netT: 0, cup, mods, c, car, lv, base, top, laps, finish: laps * track.L, rows, coins, pws, rivals, ghosts, state: 'countdown', cd: 3, time: 0, endT: 0,
    p: { dist: 0, lane: 1, d: 0, speed: 0, m: pm, sh, flame, boost: 0, invuln: 0, shield: perk(car, 'pebble'), magnet: 0, lastChange: -9, roll: 0, recover: 0, p2p: perk(car, 'vortex') ? 1 : 0 },
    coinsN: 0, coinV: perk(car, 'zip') ? 20 : 10, boostT: (perk(car, 'blaze') ? 6 : 3) + car.boostX, dodges: 0, smashes: 0, crashes: 0, lapCrashes: 0, cleanLaps: 0, lap: 1, shake: 0, place: tt ? 1 : mp ? 1 + mp.peers.length : 4, lastBeep: 4, fov: 0,
    lapStart: 0, lapTimes: [], rec: { ts: [], ds: [] }, bestLap: null, prevBest: tt && save.tt[key] ? save.tt[key].best : 0,
  };
  if (mp) race.peers = mp.peers.map(x => ({ id: x.id, name: x.name, m: null, car: '', dist: 0, d: laneOff(1), v: 0, base: 0, at: 0, fin: 0, left: false }));
  clearTrail(); mode = 'race'; ui(''); $('#hud').hidden = false; $('#touch').hidden = !isTouch; $('#tt').hidden = !perk(car, 'vortex');
  $('#hl-pos').textContent = tt ? 'vs ghost' : 'Position'; $('#hl-coins').textContent = tt ? 'This lap' : 'Coins'; $('#hl-score').textContent = tt ? 'Best lap' : 'Score';
  Snd.init(); Snd.engineOn(); msg('3');
  if (cup) popup(TAUNTS[rivals[cup.rival].name].start, true);
  camSnap = true;
}
// a see-through car that replays a recorded lap; it never collides with anything
function mkGhost(info, dec) {
  const m = makeCar(carDef(info.car), true);
  for (const mt of m.userData.mats) { mt.transparent = true; mt.opacity = info.me ? .38 : .45; mt.depthWrite = false; }
  m.children.forEach(ch => { if (ch !== m.userData.tilt) ch.visible = false; }); // no shadow blob
  if (!info.me) m.userData.tilt.add(nameTag(info.name));
  m.visible = false; dyn.add(m);
  return { ...info, m, dec, i: 0 };
}
function nameTag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.font = 'bold 34px Nunito, sans-serif'; const w = Math.min(248, x.measureText(text).width + 28);
  x.fillStyle = 'rgba(10,12,18,.7)'; x.beginPath(); x.roundRect ? x.roundRect(128 - w / 2, 6, w, 52, 26) : x.rect(128 - w / 2, 6, w, 52); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 33, 230);
  const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }));
  sp.material.userData.own = true; sp.scale.set(6, 1.5, 1); sp.position.y = 3.8; return sp;
}
// time a ghost took to reach a distance into its lap (Infinity if it never got there)
function ghostTimeAt(dec, lapPos) {
  const x = lapPos / GHOST_STEP, i = Math.floor(x);
  if (i + 1 >= dec.ts.length) return i < dec.ts.length ? dec.ts[i] : Infinity;
  return lerp(dec.ts[i], dec.ts[i + 1], x - i);
}
function mkCoin(dist, lane) {
  const g = new T.Group(), m = new T.Mesh(coinGeo, coinMat); m.position.y = 1.3; g.add(m); placeOn(g, dist, laneOff(lane)); g.visible = false; dyn.add(g);
  return { dist, lane, g, m, taken: false, fly: 0 };
}
function mkPw(dist, lane, type) {
  const g = new T.Group(), m = new T.Mesh(pwGeo[type], matGlow), ring = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: PW[type].color, transparent: true, opacity: .8 }));
  m.position.y = 1.7; ring.position.y = .1; g.add(m, ring); placeOn(g, dist, laneOff(lane)); g.visible = false; dyn.add(g);
  return { dist, lane, type, g, m, taken: false };
}

function steer(dir) {
  if (!race || race.state !== 'race') return;
  const p = race.p, nl = clamp(p.lane + dir, 0, 2);
  if (nl !== p.lane) { p.lane = nl; p.lastChange = race.time; Snd.whoosh(); }
}

function popup(t, long = false) { const d = document.createElement('div'); d.className = 'pop' + (long ? ' long' : ''); d.textContent = t; $('#pops').appendChild(d); setTimeout(() => d.remove(), long ? 3200 : 1000); }
let msgTimer = 0;
function msg(t, dur = 0, small = false) { const m = $('#msg'); m.textContent = t; m.classList.toggle('small', small); m.classList.add('show'); clearTimeout(msgTimer); if (dur) msgTimer = setTimeout(() => m.classList.remove('show'), dur); }
function hideMsg() { $('#msg').classList.remove('show'); }

function knock(it, row, speed) {
  it.hit = true; placeOn(it.m, row.dist, laneOff(it.lane));
  burst(it.m.position.clone().add(new T.Vector3(0, 1, 0)), [0xff7a00, 0xffffff, 0x777777]);
  it.fly = { v: new T.Vector3((Math.random() - .5) * 10, 9 + Math.random() * 5, 0).applyQuaternion(it.m.quaternion).addScaledVector(track.frame(row.dist, F3).tan, speed * .6), t: 1.4, spin: (Math.random() - .5) * 12 };
}
function crashPlayer(text) {
  const R = race, p = R.p;
  p.speed *= perk(R.car, 'comet') ? .65 : .3; if (perk(R.car, 'comet')) p.recover = 2;
  p.invuln = 1.6; R.crashes++; R.lapCrashes++; R.shake = .5; Snd.crash(); popup(text);
}
// Elimination: each time the leading car completes a lap, the last car still racing is knocked out
function elimCheck(R) {
  const p = R.p, act = [{ me: true, dist: p.dist }, ...R.rivals.filter(r => !r.out)];
  const lead = Math.max(...act.map(x => x.dist));
  if (lead < R.elimK * track.L) return;
  R.elimK++;
  const last = act.reduce((a, b) => b.dist < a.dist ? b : a);
  if (last.me) {
    R.place = act.length; R.state = 'finished'; R.endT = 2.4; R.lapTimes.push(R.time - R.lapStart);
    msg('Knocked out!', 2300, true); Snd.crash(); return;
  }
  last.out = true; burst(last.m.position.clone().add(new T.Vector3(0, 1.2, 0)), [last.color, 0xffffff, 0xffc61a], 24, 11); Snd.smash();
  const left = act.length - 1;
  if (left === 1) { lapDone(R, Math.min(p.dist, R.finish)); R.place = 1; R.state = 'finished'; R.endT = 2.4; msg('Last car racing. You win!', 2300, true); Snd.fanfare(); }
  else { popup(last.name + ' is out!'); msg(left + ' cars left', 1400, true); }
}
// a lap is complete: work out the exact time the line was crossed, keep the lap time, and in a time trial keep the best lap as a ghost
function lapDone(R, boundary) {
  const p = R.p, t = R.time - (p.dist - boundary) / Math.max(p.speed, 1), lt = t - R.lapStart;
  R.lapTimes.push(lt); R.lapStart = t;
  if (!R.tt) return;
  const rec = R.rec; R.rec = { ts: [], ds: [] };
  if (!R.bestLap || lt < R.bestLap) R.bestLap = lt;
  const me = R.ghosts[0];
  if (rec.ts.length > 10 && (!me.dec || lt < me.lap)) {
    if (me.dec) popup('New best lap!');
    me.dec = rec; me.lap = lt; me.car = R.car.id;
    const gd = { ms: Math.round(lt * 1000), car: R.car.id, data: encodeGhost(rec.ts, rec.ds), at: Date.now() };
    storeGhost(R.key, gd);
    if (Online.user) Online.submitGhost(R.key, gd.ms, gd.car, gd.data).catch(e => console.warn('ghost upload failed', e));
    const tg = ttTargets(track.L, R.lv), rec2 = save.tt[R.key] || {};
    save.tt[R.key] = { best: Math.round(lt * 1000), medal: Math.max(rec2.medal || 0, medalFor(lt, tg)) }; persist();
  }
  for (const g of R.ghosts) g.i = 0;
}
function fireBoost() { const R = race, p = R.p; p.boost = R.boostT; p.invuln = Math.max(p.invuln, R.boostT + .9); }
function pushToPass() {
  const R = race; if (!R || R.state !== 'race' || mode !== 'race' || R.p.p2p <= 0) return;
  R.p.p2p--; fireBoost(); Snd.power(); popup('Push-to-Pass!');
}
function update(dt) {
  const R = race, p = R.p;
  if (R.state === 'countdown') {
    R.cd -= dt; const k = Math.ceil(R.cd);
    if (k !== R.lastBeep) { R.lastBeep = k; if (k > 0) { msg(String(k)); Snd.beep(false); } else { msg('GO!', 800); Snd.beep(true); R.state = 'race'; } }
  }
  const racing = R.state === 'race', after = R.state === 'finished' || R.state === 'results';
  if (racing) R.time += dt;
  // player speed
  let target = 0;
  if (racing || after) {
    target = R.top;
    if (p.boost > 0) { p.boost -= dt; target *= 1.45; }
    if (racing && input.brake) target *= .6;
    if (after) target = R.top * .55;
  }
  p.recover = Math.max(0, p.recover - dt);
  p.speed = approach(p.speed, target, (p.speed < target ? 13 * R.car.accel * (p.recover > 0 ? 2 : 1) : 24) * dt);
  p.dist += p.speed * dt;
  p.invuln = Math.max(0, p.invuln - dt);
  p.magnet = Math.max(0, p.magnet - dt);
  const prevD = p.d; p.d = approach(p.d, laneOff(p.lane), LANE_W / R.car.handling * dt);
  p.roll = lerp(p.roll, clamp((p.d - prevD) / Math.max(dt, 1e-3) / 25, -1, 1), 1 - Math.exp(-12 * dt));

  // laps and finish
  if (racing) {
    if (R.tt) { // record the ghost: one sample every GHOST_STEP metres
      const lapPos = p.dist - (R.lap - 1) * track.L, rec = R.rec;
      while (rec.ts.length * GHOST_STEP <= lapPos && rec.ts.length * GHOST_STEP < track.L) {
        const at = rec.ts.length * GHOST_STEP; rec.ts.push(Math.max(0, R.time - (lapPos - at) / Math.max(p.speed, 1) - R.lapStart)); rec.ds.push(p.d);
      }
    }
    const lap = Math.min(R.laps, Math.floor(p.dist / track.L) + 1);
    if (lap > R.lap) {
      lapDone(R, (lap - 1) * track.L);
      if (R.tt) popup('Lap ' + (lap - 1) + ': ' + fmtLap(R.lapTimes[R.lapTimes.length - 1]));
      else if (R.lapCrashes === 0) { R.cleanLaps++; popup('Clean lap! +250'); }
      R.lapCrashes = 0; R.lap = lap;
      if (perk(R.car, 'pebble') && !p.shield) { p.shield = true; popup('Bubble Lap: free Shield!'); }
      if (perk(R.car, 'vortex')) p.p2p = 1;
      msg(lap === R.laps ? 'Final lap!' : 'Lap ' + lap, 1400, true); Snd.power();
    }
    if (p.dist >= R.finish && !R.elim) {
      lapDone(R, R.finish);
      if (R.lapCrashes === 0) { R.cleanLaps++; }
      R.place = 1 + R.rivals.filter(r => r.finished).length;
      if (R.mp) { R.finT = R.lapStart; R.place = 1 + R.peers.filter(x => x.fin && x.fin < R.finT).length; mpFinished(R); }
      R.state = 'finished'; R.endT = 2.4; msg(R.tt ? 'Finish!' : R.place === 1 ? 'You win!' : 'Finish!', 2300, true); Snd.fanfare();
    }
  }
  if (R.state === 'finished') { R.endT -= dt; if (R.endT <= 0) { R.state = 'results'; showResults(); } }

  // obstacles: collisions, dodges, flying debris
  for (const r of R.rows) {
    const dd = r.dist - p.dist;
    if (dd > 6) break;
    if (dd < -40) continue;
    if (racing && Math.abs(dd) < 3.0) {
      for (const it of r.items) {
        if (it.hit || Math.abs(laneOff(it.lane) - p.d) > it.hw + CAR_HW) continue;
        it.hit = true; r.touched = true;
        const v = new T.Vector3(); placeOn(it.m, r.dist, laneOff(it.lane));
        if (p.boost > 0 || p.invuln > 0) { R.smashes += p.boost > 0 ? 1 : 0; if (p.boost > 0) popup('Smash! +50'); Snd.smash(); }
        else if (p.shield) { p.shield = false; p.invuln = 1.0; Snd.shield(); popup('Shield saved you!'); }
        else crashPlayer('Crash!');
        knock(it, r, p.speed);
      }
    }
    if (racing && !r.done && dd < -3) {
      r.done = true;
      if (!r.touched && R.time - p.lastChange < 0.9 && r.items.some(it => Math.abs(laneOff(it.lane) - p.d) < LANE_W * 1.2)) { R.dodges++; popup('Nice dodge! +25'); Snd.dodge(); }
    }
  }
  for (const r of R.rows) for (const it of r.items) if (it.fly && it.fly.t > 0) {
    const f = it.fly; f.t -= dt; f.v.y -= 25 * dt; it.m.position.addScaledVector(f.v, dt); it.m.rotation.x += f.spin * dt; it.m.rotation.z += f.spin * .7 * dt;
    if (f.t <= 0) it.m.visible = false;
  }

  // coins and power-ups
  for (const c of R.coins) {
    if (c.taken) { if (c.fly > 0) { c.fly -= dt; const f = track.frame(p.dist, F3); c.g.position.lerp(F3.pos.addScaledVector(f.right, p.d).addScaledVector(f.up, 1), 1 - Math.exp(-14 * dt)); c.g.scale.setScalar(Math.max(.05, c.fly * 4)); if (c.fly <= 0) c.g.visible = false; } continue; }
    const dd = c.dist - p.dist; if (dd > 40) continue; if (dd < -5) continue;
    const near = Math.abs(dd) < 2 && Math.abs(laneOff(c.lane) - p.d) < 2.2;
    if (racing && (near || (p.magnet > 0 && dd > -2 && dd < 34))) { c.taken = true; c.fly = .25; R.coinsN++; Snd.coin(); }
  }
  for (const w of R.pws) {
    if (w.taken) continue;
    const dd = w.dist - p.dist;
    if (racing && Math.abs(dd) < 2.4 && Math.abs(laneOff(w.lane) - p.d) < 2.4) {
      w.taken = true; w.g.visible = false; Snd.power(); popup(PW[w.type].name + '!');
      if (w.type === 'boost') fireBoost();
      else if (w.type === 'shield') p.shield = true;
      else p.magnet = 8;
    }
  }

  // rivals
  for (const r of R.rivals) {
    if (r.out) continue;
    let tgt = 0;
    if (racing || after) {
      tgt = R.base * r.mult * (1 + .6 * (R.car.speed - 1)) * (1 + .025 * Math.sin(R.time * .45 + r.phase)); // faster cars face faster rivals
      // stay in the fight: rivals far behind the player push harder, rivals far ahead ease off a little
      const lead = p.dist - r.dist; if (racing) tgt *= lead > 35 ? 1.08 : lead < -70 ? .97 : 1;
      // each rival fires one turbo per lap at a random moment
      const lapPos = r.dist - Math.floor(r.dist / track.L) * track.L, lapN = Math.floor(r.dist / track.L);
      if (racing && r.boostLap !== lapN && lapPos > r.boostAt) { r.boostLap = lapN; r.boost = 2.5; r.boostAt = 150 + Math.random() * (track.L - 300); }
      if (r.boost > 0) { r.boost -= dt; tgt *= 1.3; }
    }
    const look = r.dist + Math.max(r.speed, 10) * 1.1 + 8;
    for (const row of R.rows) {
      if (row.dist < r.dist + 1) continue; if (row.dist > look) break;
      if (row.blocked.includes(r.lane)) {
        // pick the nearest open lane, but never cut across the player when side by side
        const beside = Math.abs(p.dist - r.dist) < 7;
        const opts = row.free.slice().sort((a, b) => Math.abs(a - r.lane) - Math.abs(b - r.lane));
        const safe = opts.filter(l => !(beside && (l === p.lane || Math.abs(laneOff(l) - p.d) < 2.6) || (beside && Math.sign(l - r.lane) === Math.sign(p.lane - r.lane) && Math.abs(p.lane - r.lane) < Math.abs(l - r.lane))));
        if (safe.length) r.lane = safe[0]; else tgt = Math.min(tgt, Math.max(4, r.speed - 20 * dt * 4));
      }
      break;
    }
    const gap = p.dist - r.dist;
    if (gap > 0 && gap < 9 && Math.abs(p.d - r.d) < 2.6) tgt = Math.min(tgt, p.speed * .9);
    r.hitCd = Math.max(0, r.hitCd - dt); r.spin = Math.max(0, r.spin - dt);
    if (gap > 0 && gap < 14 && Math.abs(p.d - r.d) < 2.6 && r.lane === Math.round(r.d / LANE_W + 1)) {
      // stuck behind the player: overtake through a lane the next obstacle row leaves open
      const nx = R.rows.find(row => row.dist > r.dist + 1);
      const cand = [r.lane - 1, r.lane + 1].filter(l => l >= 0 && l <= 2 && l !== p.lane && (!nx || nx.dist - r.dist > 40 || nx.free.includes(l)));
      if (cand.length) r.lane = cand[0];
    }
    for (const o of R.rivals) { const og = o.dist - r.dist; if (o !== r && !o.out && og > 0 && og < 9 && Math.abs(o.d - r.d) < 2.3) tgt = Math.min(tgt, o.speed * .97); }
    r.speed = approach(r.speed, tgt, 12 * dt); r.dist += r.speed * dt;
    for (const o of R.rivals) { const og = o.dist - r.dist; if (o !== r && !o.out && og > 0 && og < 4.5 && Math.abs(o.d - r.d) < 2.0) r.dist = o.dist - 4.5; }
    r.d = approach(r.d, laneOff(r.lane), LANE_W / .3 * dt);
    if (!r.finished && r.dist >= R.finish) { r.finished = true; r.time = R.time; }
    // player bumping into a rival from behind
    // rivals are solid: touching one is a crash
    const g2 = r.dist - p.dist;
    if (racing && Math.abs(g2) < 4.4 && Math.abs(r.d - p.d) < 2.0) {
      if (g2 < -1.5) { r.dist = p.dist - 4.4; r.speed = Math.min(r.speed, p.speed * .85); } // a rival running into the player's back is never the player's fault
      else if (p.boost > 0) { if (r.hitCd <= 0) { r.hitCd = 1; r.speed *= .4; r.spin = .6; R.smashes++; popup('Bash! +50'); Snd.smash(); } }
      else if (p.invuln > 0) { if (g2 > 0) { p.dist = r.dist - 4.4; p.speed = Math.min(p.speed, r.speed); } }
      else if (p.shield) { p.shield = false; p.invuln = 1; r.hitCd = 1; r.speed *= .6; Snd.shield(); popup('Shield saved you!'); }
      else { crashPlayer('Hit ' + r.name + '!'); r.hitCd = 1; r.speed *= .6; r.spin = .4; if (g2 > 0) p.dist = r.dist - 4.4; }
    }
    // a rival forced through an obstacle knocks it over and slows down
    for (const row of R.rows) {
      const dd = row.dist - r.dist; if (dd > 3) break; if (dd < -3) continue;
      for (const it of row.items) if (!it.hit && Math.abs(laneOff(it.lane) - r.d) < it.hw + CAR_HW) { knock(it, row, r.speed); r.speed *= .4; r.spin = .5; }
    }
  }
  if (racing) R.place = 1 + R.rivals.filter(r => !r.out && r.dist > p.dist).length;
  if (R.mp) mpUpdate(R, dt, racing);
  if (racing && R.elim) elimCheck(R);

  // particles
  for (const q of particles) if (q.life > 0) { q.life -= dt; q.v.y -= 22 * dt; q.m.position.addScaledVector(q.v, dt); q.m.rotation.x += 6 * dt; if (q.life <= 0) q.m.visible = false; }
  R.shake = Math.max(0, R.shake - dt);
  Snd.engineSet(clamp(p.speed / (R.top * 1.45), 0, 1));
}

let camSnap = true;
const camPos = new T.Vector3(), camLook = new T.Vector3(), tmpV = new T.Vector3();
function renderRace(dt, now) {
  const R = race, p = R.p;
  // cars
  const car = (m, dist, d, roll, flash) => {
    placeOn(m, dist, d); const t = m.userData.tilt; t.rotation.z = -roll * .12; t.rotation.y = -roll * .18;
    t.visible = !flash || Math.floor(now * 12) % 2 === 0;
  };
  car(p.m, p.dist, p.d, p.roll, p.invuln > 0 && p.boost <= 0 && R.state === 'race');
  p.sh.visible = p.shield; p.flame.visible = p.boost > 0; if (p.boost > 0) p.flame.scale.set(1, .8 + Math.random() * .5, 1);
  for (const r of R.rivals) {
    if (r.out) { r.m.visible = false; continue; }
    car(r.m, r.dist, r.d, 0, false); r.m.userData.flame.visible = r.boost > 0;
    r.m.userData.tilt.rotation.y += r.spin * 9;
  }
  for (const x of R.peers) { if (!x.m) continue; x.m.visible = !x.left && x.dist < R.finish + 150; if (x.m.visible) car(x.m, x.dist, x.d, 0, false); }
  // ghosts replay their lap, starting again each time you start a lap
  const tl = R.time - R.lapStart, showG = R.state === 'race' || R.state === 'countdown';
  for (const g of R.ghosts) {
    if (!g.dec || !showG) { g.m.visible = false; continue; }
    const { ts, ds } = g.dec, n = ts.length;
    while (g.i + 1 < n && ts[g.i + 1] <= tl) g.i++;
    let lp, gd;
    if (g.i + 1 < n) { const f = clamp((tl - ts[g.i]) / Math.max(1e-3, ts[g.i + 1] - ts[g.i]), 0, 1); lp = (g.i + f) * GHOST_STEP; gd = lerp(ds[g.i], ds[g.i + 1], f); }
    else { lp = lerp((n - 1) * GHOST_STEP, track.L, clamp((tl - ts[n - 1]) / Math.max(1e-3, g.lap - ts[n - 1]), 0, 1)); gd = ds[n - 1]; }
    g.dist = (R.lap - 1) * track.L + lp; g.m.visible = true; car(g.m, g.dist, gd, 0, false);
  }
  // visibility windows
  const lo = p.dist - VIEW_BEHIND, hi = p.dist + VIEW_AHEAD;
  for (const r of R.rows) for (const it of r.items) it.m.visible = (it.fly ? it.fly.t > 0 : true) && r.dist > lo && r.dist < hi + (it.fly ? 1e9 : 0);
  for (const c of R.coins) { if (!c.taken) c.g.visible = c.dist > lo && c.dist < hi; c.m.rotation.y = now * 3; }
  for (const w of R.pws) { if (!w.taken) w.g.visible = w.dist > lo && w.dist < hi; w.m.rotation.y = now * 2; w.m.position.y = 1.7 + Math.sin(now * 3) * .25; }
  // camera
  const fc = track.frame(p.dist - 11, F1), fl = track.frame(p.dist + 14, F2);
  tmpV.copy(fc.pos).addScaledVector(fc.right, p.d * .75).addScaledVector(fc.up, 5.2);
  const look = fl.pos.addScaledVector(fl.right, p.d * .55).addScaledVector(fl.up, 1.2);
  if (camSnap) { camPos.copy(tmpV); camLook.copy(look); camSnap = false; }
  camPos.lerp(tmpV, 1 - Math.exp(-7 * dt)); camLook.lerp(look, 1 - Math.exp(-10 * dt));
  camera.position.copy(camPos);
  if (R.shake > 0) camera.position.add(tmpV.set((Math.random() - .5), (Math.random() - .5), (Math.random() - .5)).multiplyScalar(R.shake * 1.6));
  camera.lookAt(camLook);
  const baseFov = innerWidth / innerHeight < .8 ? 78 : 64, want = baseFov + (p.boost > 0 ? 12 : 0) + clamp(p.speed / R.top, 0, 1.5) * 4;
  camera.fov = lerp(camera.fov, want, 1 - Math.exp(-4 * dt)); camera.updateProjectionMatrix();
  hud();
}

const hudCache = {};
const setT = (id, v) => { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } };
function liveScore(R) { return R.coinsN * R.coinV + R.dodges * 25 + R.smashes * 50 + R.cleanLaps * 250; }
function hud() {
  const R = race, p = R.p;
  setT('#h-lap', Math.min(R.lap, R.laps) + '/' + R.laps); setT('#h-t', fmtT(R.time)); setT('#h-spd', String(Math.round(p.speed * 4.2)));
  if (R.tt) {
    const me = R.ghosts[0], lapPos = p.dist - (R.lap - 1) * track.L, tl = Math.max(0, R.time - R.lapStart);
    let dl = '–'; if (me.dec && R.state === 'race' && lapPos > 20) { const gt = ghostTimeAt(me.dec, lapPos); if (gt < Infinity) { const df = tl - gt; dl = (df >= 0 ? '+' : '−') + Math.abs(df).toFixed(1); } }
    setT('#h-pos', dl); setT('#h-coins', fmtLap(R.state === 'race' ? tl : R.lapTimes[R.lapTimes.length - 1] || 0)); setT('#h-score', me.dec ? fmtLap(me.lap) : '–');
  } else { setT('#h-pos', ord(R.place)); setT('#h-coins', String(R.coinsN)); setT('#h-score', fmtN(liveScore(R))); }
  const pw = []; if (p.boost > 0) pw.push(['Turbo', p.boost, PW.boost.css]); if (p.shield) pw.push(['Shield', -1, PW.shield.css]); if (p.magnet > 0) pw.push(['Magnet', p.magnet, PW.magnet.css]); if (p.p2p > 0) pw.push([isTouch ? 'Push-to-Pass ready' : 'Push-to-Pass ready (Space)', -1, '#a23cff']);
  if (R.elim && R.state === 'race' && R.place === 1 + R.rivals.filter(r => !r.out).length && R.time > 3) pw.unshift(['⚠ Last place! Overtake someone!', -1, '#ff2d2d']);
  const html = pw.map(([n, t, c]) => `<div class="chip" style="--c:${c}">${n}${t > 0 ? ' ' + Math.ceil(t) + 's' : ''}</div>`).join('');
  if (hudCache.pw !== html) { hudCache.pw = html; $('#h-pw').innerHTML = html; }
  const mc = $('#mini'), x = mc.getContext('2d'); x.clearRect(0, 0, 260, 260); x.drawImage(miniImg, 0, 0);
  const dot = (dist, col, r) => { const [a, b] = miniXf(track.frame(dist, F3).pos); x.fillStyle = col; x.beginPath(); x.arc(a, b, r, 0, 6.283); x.fill(); };
  for (const rv of R.rivals) if (!rv.out) dot(rv.dist, rv.dot, 8);
  for (const g of R.ghosts) if (g.m.visible) dot(g.dist, 'rgba(255,255,255,.6)', 7);
  for (const x of R.peers) if (x.m && x.m.visible) dot(x.dist, x.dot, 8);
  dot(p.dist, '#fff', 11); dot(p.dist, '#' + new T.Color(R.car.color).getHexString(), 8);
}

// ---------------------------------------------------------------- results
function showTTResults() {
  const R = race, n = R.lv.n, best = Math.min(...R.lapTimes), tg = ttTargets(track.L, R.lv), medal = medalFor(best, tg);
  const mult = 1 + .1 * (n - 1) + .1 * R.mods.length, total = Math.round([50, 150, 300, 500][medal] * mult);
  save.points += total; save.races++;
  const rec = save.tt[R.key] || { best: Math.round(best * 1000), medal: 0 }; rec.medal = Math.max(rec.medal || 0, medal); save.tt[R.key] = rec;
  persist();
  const newRec = !R.prevBest || best * 1000 < R.prevBest - .5;
  Snd.engineOff();
  $('#hud').hidden = true; $('#touch').hidden = true; hideMsg();
  ui(`<div class="panel" style="max-width:720px">
    <div class="res-top"><div class="place" style="font-size:clamp(48px,9vw,76px)">${medal ? MEDALS[medal] : '⏱'}</div><div><h2 style="margin:0">${medal ? MEDAL_NAMES[medal] + ' medal!' : 'Time trial done'}</h2>
    <div class="muted"><b>${esc(R.c.name)}</b> · Level ${n}${R.mods.map(m => ' · ' + modDef(m).icon + ' ' + modDef(m).name).join('')} · ${esc(R.car.name)} · total ${fmtLap(R.time)}</div></div></div>
    <table style="margin-top:12px"><tbody>${R.lapTimes.map((t, i) => `<tr${t === best ? ' style="background:#fff4f2"' : ''}><td>Lap ${i + 1}${t === best ? ' · best' : ''}</td><td class="n">${fmtLap(t)}</td></tr>`).join('')}
    ${[3, 2, 1].map(m => `<tr class="muted"><td>${MEDALS[m]} ${MEDAL_NAMES[m]} lap</td><td class="n">${best <= tg[m - 1] ? '✔ ' : ''}${fmtLap(tg[m - 1])}</td></tr>`).join('')}
    <tr class="total"><td>Points</td><td class="n">${fmtN(total)}</td></tr></tbody></table>
    <div class="info">${newRec ? `New record on this level! ${R.prevBest ? 'Your ghost is now even faster.' : 'Race again to chase your ghost.'}` : `Your record is still ${fmtLap((save.tt[R.key].best || 0) / 1000)}.`} You earned <b>${fmtN(total)}</b> points. Wallet: <b>${fmtN(save.points)}</b>.
      ${R.ghosts.filter(g => !g.me).map(g => best < g.lap ? ` You beat <b>${esc(g.name)}</b>'s ghost!` : ` <b>${esc(g.name)}</b>'s ghost was ${(best - g.lap).toFixed(2)}s faster.`).join('')}
      ${medal < 3 ? ` Tip: crashes cost lots of time, and Turbos and the Bubble Shield help you go faster.` : ''}</div>
    <div class="bar end"><button data-go="title">Menu</button><button data-go="circuit">Pick a track</button><button class="go" data-act="retry">Try again</button>
    ${n < MAXLV && unlockedLv(R.c.id) > n ? `<button data-act="next">Next level</button>` : ''}</div></div>`);
}
function showResults() {
  const R = race, n = R.lv.n, cid = R.c.id;
  if (R.tt) { showTTResults(); return; }
  const base = [1000, 650, 400, 200][R.place - 1], mult = 1 + .1 * (n - 1) + .1 * R.mods.length;
  const parts = [[ord(R.place) + ' place', base], ['Coins × ' + R.coinsN + (R.coinV > 10 ? ' (double)' : ''), R.coinsN * R.coinV], ['Dodges × ' + R.dodges, R.dodges * 25], ['Turbo smashes × ' + R.smashes, R.smashes * 50], ['Clean laps × ' + R.cleanLaps, R.cleanLaps * 250]];
  const sub = parts.reduce((a, b) => a + b[1], 0), total = Math.round(sub * mult);
  const classic = R.cfg.mode === 'race'; // stars, level unlocks and leaderboards come from Race mode only
  const stars = !classic ? 0 : R.place === 1 ? (R.crashes <= 1 ? 3 : 2) : R.place <= 3 ? 1 : 0;
  save.points += total; save.races++;
  const key = cid + ':' + n; if (classic) save.stars[key] = Math.max(save.stars[key] || 0, stars);
  const prevBest = save.best[key] || 0; if (classic) save.best[key] = Math.max(prevBest, total);
  let unlockedNow = false;
  if (classic && R.place <= 3 && n < MAXLV && unlockedLv(cid) <= n) { save.unlocked[cid] = n + 1; unlockedNow = true; }
  const newCars = CARS.filter(c => !save.owned.includes(c.id) && c.price <= save.points && c.price > save.points - total);
  const cupHtml = R.cup ? cupAfterRace(R) : '';
  persist();
  if (classic && Online.user && total > 0) Online.submitScore(cid, n, total, R.car.name).catch(e => console.warn('score upload failed', e));
  const qualifies = classic && total > 0 && (save.board.length < 10 || total > save.board[save.board.length - 1].score);
  R.result = { total, stars, key };
  if (R.mp) setTimeout(() => { mpStandings(); lobbyChatDraw(); }, 0);
  Snd.engineOff();
  $('#hud').hidden = true; $('#touch').hidden = true; hideMsg();
  ui(`<div class="panel">
    <div class="res-top"><div class="place">${ord(R.place)}</div><div><h2 style="margin:0">${R.mp ? (R.place === 1 ? 'You beat your friends!' : 'Finished ' + ord(R.place) + '!') : R.elim ? (R.place === 1 ? 'Last car racing!' : 'Knocked out in ' + ord(R.place)) : R.place === 1 ? 'Winner!' : R.place <= 3 ? 'On the podium!' : 'Keep practising!'}</h2>
    <div class="muted"><b>${esc(R.c.name)}</b> · Level ${n}${R.mods.map(m => ' · ' + modDef(m).icon + ' ' + modDef(m).name).join('')} · ${esc(R.car.name)} · ${fmtT(R.time)} · ${R.crashes} crash${R.crashes === 1 ? '' : 'es'}</div></div>
    <div class="spacer"></div>${classic ? `<div class="stars" aria-label="${stars} of 3 stars">${'<b>★</b>'.repeat(stars)}${'★'.repeat(3 - stars)}</div>` : ''}</div>
    <table style="margin-top:12px"><tbody>${parts.map(([a, b]) => `<tr><td>${esc(a)}</td><td class="n">${fmtN(b)}</td></tr>`).join('')}
    <tr><td>Level ${n} bonus${R.mods.length ? ' + ' + R.mods.map(m => modDef(m).name).join(', ') : ''}</td><td class="n">× ${mult.toFixed(1)}</td></tr>
    <tr class="total"><td>Score</td><td class="n">${fmtN(total)}</td></tr></tbody></table>
    <div class="info">${classic && total > prevBest ? 'New best on this level! ' : ''}You earned <b>${fmtN(total)}</b> points. Wallet: <b>${fmtN(save.points)}</b>.
      ${unlockedNow ? ` Level ${n + 1} unlocked!` : R.place > 3 && unlockedLv(cid) <= n ? ' Finish in the top 3 to unlock the next level.' : ''}
      ${newCars.length ? ` You can now buy ${newCars.map(c => esc(c.name)).join(' and ')} in the Garage!` : ''}</div>${cupHtml}
    ${qualifies ? `<div class="bar" style="margin-top:12px" id="lb-entry"><b>Leaderboard score!</b> <label for="nm" class="muted">Your name</label><input type="text" id="nm" maxlength="12" value="${esc(save.name)}" autocomplete="off"><button class="go" data-act="savebest">Save</button></div>` : ''}
    ${R.mp ? `<div id="mpres" class="info" style="background:#eef6ff"></div><div id="lobchat" class="chatlog" style="max-height:110px;margin-top:8px"></div>${phraseBar('lobphrase')}<div class="bar end"><button data-lob="leave">Leave lobby</button><button class="go" data-go="lobby">Back to lobby</button></div></div>`
    : R.cup ? `<div class="bar end"><button data-go="title">Menu</button><button data-go="garage">Garage</button>${save.cupRun ? `<button class="go" data-act="cupnext">Next race</button>` : `<button class="go" data-go="cups">Cups</button>`}</div></div>`
    : `<div class="bar end"><button data-go="title">Menu</button><button data-go="garage">Garage</button><button data-act="retry">Race again</button>
    ${classic && n < MAXLV && unlockedLv(cid) > n ? `<button class="go" data-act="next">Next level</button>` : ''}</div></div>`}`);
}
function startCupRace(id) {
  const cup = cupDef(id); if (!cup) return;
  if (!save.cupRun || save.cupRun.id !== id) { save.cupRun = { id, idx: 0, pts: [0, 0, 0, 0] }; persist(); }
  const [cid, lv, mods] = cup.races[save.cupRun.idx];
  startRace(cid, lv, { mode: 'cup', cup: id, mods: mods || [] });
}
// finishing order of all four cars: finished rivals by time, then the rest by distance, with the player at their place
function finishOrder(R) {
  const others = R.rivals.map((r, i) => ({ i, r })).sort((a, b) => (a.r.finished && b.r.finished) ? a.r.time - b.r.time : a.r.finished ? -1 : b.r.finished ? 1 : b.r.dist - a.r.dist);
  others.splice(R.place - 1, 0, { me: true }); return others;
}
// add this race's points to the cup standings; returns the standings (and trophy, after the last race) as HTML
function cupAfterRace(R) {
  const cup = R.cup, run = save.cupRun && save.cupRun.id === cup.id ? save.cupRun : { id: cup.id, idx: 0, pts: [0, 0, 0, 0] };
  finishOrder(R).forEach((x, k) => { run.pts[x.me ? 3 : x.i] += CUP_PTS[k]; });
  run.idx++;
  const rv = R.rivals[cup.rival], names = [...R.rivals.map(r => r.name), 'You'];
  const table = names.map((nm, i) => ({ nm, i, pts: run.pts[i] })).sort((a, b) => b.pts - a.pts || (a.i === 3 ? -1 : b.i === 3 ? 1 : 0));
  const myRank = table.findIndex(x => x.i === 3) + 1, beatRival = R.place - 1 < finishOrder(R).findIndex(x => x.i === cup.rival);
  let end = '';
  if (run.idx >= cup.races.length) {
    const trophy = myRank <= 3 ? 4 - myRank : 0, ci = CUPS.indexOf(cup), bonus = [0, 500, 1000, 2000][trophy] * (ci + 1);
    const rec = save.cups[cup.id] || {}; save.cups[cup.id] = { trophy: Math.max(rec.trophy || 0, trophy), done: (rec.done || 0) + 1 };
    save.points += bonus; save.cupRun = null;
    const nextCup = CUPS[ci + 1], opened = trophy && nextCup && !(rec.trophy > 0);
    end = `<div class="cupend"><div class="trophy">${trophy ? TROPHY[trophy] : '🏁'}</div><div><h3 style="margin:0">${trophy ? `${TROPHY_NAMES[trophy]} trophy in the ${esc(cup.name)}!` : `${esc(cup.name)} finished in ${ord(myRank)}`}</h3>
      <p style="margin:4px 0 0">${trophy ? `Trophy bonus: <b>★ ${fmtN(bonus)}</b> points.` : 'Finish in the top 3 overall to win a trophy.'}${opened ? ` The <b>${esc(nextCup.name)}</b> is now open!` : ''}</p></div></div>`;
  } else save.cupRun = run;
  return `<div class="info" style="background:#fff8e6"><b>${esc(cup.name)}</b> · after race ${run.idx} of ${cup.races.length}
    <p style="margin:6px 0 0;font-style:italic">${esc(beatRival ? TAUNTS[rv.name].lose : TAUNTS[rv.name].win)}</p>
    <table style="margin-top:6px"><tbody>${table.map((x, k) => `<tr${x.i === 3 ? ' style="background:#fff4f2"' : ''}><td>${ord(k + 1)}</td><td>${x.i === cup.rival ? '★ ' : ''}${esc(x.nm)}</td><td class="n">${x.pts} pts</td></tr>`).join('')}</tbody></table></div>${end}`;
}

// ---------------------------------------------------------------- menus
const view = { circuit: save.circuit, level: 1, garageSel: save.car, mode: 'race', mods: [] };
function ui(html) { $('#ui').innerHTML = html; }
const walletHtml = () => `<span class="wallet">★ ${fmtN(save.points)} points</span>`;
function statBars(c) {
  const sp = (c.speed - .95) / .27, hd = (.27 - c.handling) / .13, ac = (c.accel - .8) / .9;
  return [['Top speed', sp], ['Steering', hd], ['Acceleration', ac]].map(([n, v]) => `<div class="stat"><span>${n}</span><i style="--w:${Math.round(clamp(v, .08, 1) * 100)}%"></i></div>`).join('');
}
function show(screen) {
  if (race && race.mp && mode === 'race') mpQuit();
  view.lastScreen = mode === 'menu' ? view.screen : null; view.screen = screen; mode = 'menu'; race = null; $('#hud').hidden = true; $('#touch').hidden = true; hideMsg(); Snd.engineOff();
  if (screen === 'title') {
    setMenuScene(save.circuit, save.car, 'orbit');
    ui(`<div class="title"><h1>Track<br><span>Titans</span></h1><div class="flag"></div>${walletHtml()}<br>
      <button class="go big" data-go="modes">Race</button>
      <div class="bar"><button data-go="garage">Garage</button><button data-go="board">Leaderboard</button><button data-go="help">How to play</button></div>
      ${accountRow()}
      <div class="bar"><button data-act="sound">Sound: ${save.sound ? 'on' : 'off'}</button><button data-act="music">Music: ${save.music ? 'on' : 'off'}</button></div></div>`);
  } else if (screen === 'cups') {
    setMenuScene(save.circuit, save.car, 'orbit');
    const run = save.cupRun;
    ui(`<div class="panel"><div class="bar"><h2 style="margin:0">Championship</h2><div class="spacer"></div>${walletHtml()}</div>
      <p class="muted" style="margin:0;font-weight:700">Four races in a row. Points for every race: 1st 10 · 2nd 7 · 3rd 5 · 4th 3. Finish the cup in the top 3 to win a trophy. Watch out for the ★ cup rival!</p>
      <div class="cards" style="margin-top:12px">${CUPS.map((cu, i) => { const open = cupOpen(i), rec = save.cups[cu.id] || {}, going = run && run.id === cu.id, rv = cupRivals(cu)[cu.rival];
        return `<div class="card cupcard ${going ? 'on' : ''} ${open ? '' : 'locked'}" style="--cc:${cu.color}"><h3>${rec.trophy ? TROPHY[rec.trophy] + ' ' : ''}${esc(cu.name)}</h3>
          <p>Rival: <b>★ ${esc(rv.name)}</b></p><ol class="cupraces">${cu.races.map(([cid, lv, ms], k) => `<li class="${going && k < run.idx ? 'done' : ''}">${esc(circDef(cid).name)} · L${lv}${(ms || []).map(m => ' ' + modDef(m).icon).join('')}</li>`).join('')}</ol>
          ${!open ? `<span class="tag">🔒 Win a trophy in the ${esc(CUPS[i - 1].name)}</span>` : going ? `<button class="go" data-cup="${cu.id}">Continue: race ${run.idx + 1} of ${cu.races.length}</button>` : `<button class="go" data-cup="${cu.id}">${rec.done ? 'Race it again' : 'Start cup'}</button>`}</div>`; }).join('')}</div>
      <div class="bar end"><button data-go="modes">Back</button></div></div>`);
  } else if (screen === 'modes') {
    setMenuScene(save.circuit, save.car, 'orbit');
    ui(`<div class="panel" style="max-width:720px"><div class="bar"><h2 style="margin:0">Pick a game</h2><div class="spacer"></div>${walletHtml()}</div>
      <div class="cards" style="margin-top:12px">${MODES.map(m => `<button class="card ${m.id === view.mode ? 'on' : ''}" data-mode="${m.id}"><h3>${esc(m.name)}</h3><p>${esc(m.blurb)}</p></button>`).join('')}</div>
      <div class="bar end"><button data-go="title">Back</button></div></div>`);
  } else if (screen === 'circuit') {
    const c = circDef(view.circuit); setMenuScene(c.id, save.car, 'orbit', view.mods);
    const ul = unlockedLv(c.id); if (view.level > ul || view.level < 1) view.level = ul;
    view.mods = normMods(view.mods, c.id).filter(m => modOpen(c.id, m));
    const lv = LV(view.level), car = carDef(save.car), md = modeDef(view.mode), tt = md.id === 'tt', ttr = save.tt[trackKey(c.id, lv.n, view.mods)];
    const lvBadge = n => { if (!tt) { const st = save.stars[c.id + ':' + n] || 0; return '★'.repeat(st) + '☆'.repeat(3 - st); } const r = save.tt[trackKey(c.id, n, view.mods)]; return r ? (MEDALS[r.medal] || '⏱') : '–'; };
    const cs = circStars(c.id), modBtns = MODS.filter(m => !(m.id === 'night' && c.th.night)).map(m => { const open = cs >= m.stars, on = view.mods.includes(m.id);
      return `<button class="mod ${on ? 'go' : ''}" data-mod="${m.id}" aria-pressed="${on}" ${open ? '' : 'disabled'} title="${esc(m.blurb)}">${m.icon} ${esc(m.name)}${open ? '' : ` 🔒 ${m.stars}★`}</button>`; }).join('');
    ui(`<div class="panel"><div class="bar"><h2 style="margin:0">${tt ? 'Time Trial: pick a track' : 'Pick a circuit'}</h2><div class="spacer"></div><button data-go="modes">${esc(md.name)} ▾</button>${walletHtml()}</div>
      <div class="cards" style="margin-top:12px">${CIRCUITS.map(k => `<button class="card ${k.id === c.id ? 'on' : ''}" data-circ="${k.id}"><canvas width="300" height="130" data-prev="${k.id}"></canvas><h3>${esc(k.name)}</h3><p>${esc(k.blurb)}</p>
        <span class="tag">${unlockedLv(k.id)}/${MAXLV} levels</span></button>`).join('')}</div>
      <h3 style="margin-top:16px">Level</h3>
      <div class="levels">${Array.from({ length: MAXLV }, (_, i) => i + 1).map(n => `<button class="lv ${n === view.level ? 'on' : ''}" data-lv="${n}" ${n > ul ? 'disabled aria-label="Locked"' : ''}><b>${n > ul ? '🔒' : n}</b><small>${lvBadge(n)}</small></button>`).join('')}</div>
      <h3 style="margin-top:14px">Track modifiers <small class="muted" style="font:800 14px Nunito,sans-serif">+10% points each · ${cs} ★ on this circuit</small></h3>
      <div class="bar" style="margin-top:8px">${modBtns}</div>
      <div class="info">Level ${lv.n}: ${tt ? TT_LAPS : lv.laps} laps · ${'●'.repeat(Math.min(5, 1 + (lv.n >> 1)))} speed · ${'●'.repeat(Math.min(5, 1 + ((lv.n - 1) >> 1)))} obstacles${tt ? (ttr ? ` · your record ${fmtLap(ttr.best / 1000)} ${MEDALS[ttr.medal] || ''}` : ' · no record yet') : (save.best[c.id + ':' + lv.n] ? ' · best ' + fmtN(save.best[c.id + ':' + lv.n]) : '')}<br>
      <span class="muted">Your car: <b>${esc(car.name)}</b> (${esc(car.perk)}). ${tt ? 'Your best lap is saved as a ghost to race against. Levels unlock in Race mode.' : 'Finish in the top 3 to unlock the next level.'}</span></div>
      ${tt && Online.user ? `<div id="fghosts" class="info" style="background:#eef6ff"><span class="muted">Loading friends' ghosts…</span></div>` : tt && Online.enabled ? `<p class="muted" style="margin:8px 0 0;font-weight:700">Sign in to race your friends' ghosts.</p>` : ''}
      <div class="bar end"><button data-go="title">Back</button><button data-go="garage">Change car</button><button class="go" data-act="start">Start race</button></div></div>`);
    document.querySelectorAll('canvas[data-prev]').forEach(cv => trackPreview(circDef(cv.dataset.prev), cv));
    if (tt && Online.user) loadFriendGhosts(trackKey(c.id, lv.n, view.mods));
  } else if (screen === 'garage') {
    const tab = view.gtab || 'cars', sel = carDef(view.garageSel), owned = save.owned.includes(sel.id);
    if (tab !== 'paint') view.previewPaint = null;
    setMenuScene(save.circuit, sel.id, 'garage');
    const tabs = [['cars', 'Cars'], ['paint', 'Paint'], ['trails', 'Trails'], ['horns', 'Horns'], ['upg', 'Upgrades']].map(([id, nm]) => `<button class="tab ${tab === id ? 'on' : ''}" data-gtab="${id}">${nm}</button>`).join('');
    const hex = c => '#' + new T.Color(c).getHexString();
    let body = '', foot = '';
    const buyFoot = (it, kind) => it && !save.cos[kind].includes(it.id) ? (it.cup ? `<span class="muted" style="font-weight:800">Win any trophy in the ${esc(cupDef(it.cup).name)} to unlock ${esc(it.name)}.</span>`
      : `<button class="go" data-act="buyitem" data-kind="${kind}" data-id="${it.id}" ${save.points < it.price ? 'disabled' : ''}>Buy ${esc(it.name)} for ★ ${fmtN(it.price)}</button>${save.points < it.price ? `<span class="muted" style="font-weight:700">You need ${fmtN(it.price - save.points)} more points.</span>` : ''}`) : '';
    if (tab === 'cars') {
      body = `<div class="cards">${CARS.map(c => { const own = save.owned.includes(c.id), cs = own ? carStats(c.id) : c; return `<button class="card ${c.id === sel.id ? 'on' : ''} ${own ? '' : 'locked'}" data-car="${c.id}"><h3 style="color:${hex(cs.color)}">${esc(c.name)}</h3>${statBars(cs)}<p class="perk"><b>${esc(c.perk)}:</b> ${esc(c.perkTxt)}</p>
        <span class="tag ${own ? '' : 'gold'}">${c.id === save.car ? 'Driving' : own ? 'Owned' : '★ ' + fmtN(c.price)}</span></button>`; }).join('')}</div>`;
      foot = `<span class="muted" style="font-weight:800">${esc(sel.blurb)} Special: ${esc(sel.perk)}.</span><div class="spacer"></div>
      ${owned ? (sel.id === save.car ? `<button class="go" data-go="modes">Race with ${esc(sel.name)}</button>` : `<button class="go" data-act="drive">Drive ${esc(sel.name)}</button>`)
        : `<button class="go" data-act="buy" ${save.points < sel.price ? 'disabled' : ''}>Buy for ★ ${fmtN(sel.price)}</button>`}`
        + (!owned && save.points < sel.price ? `<span class="muted" style="font-weight:700;width:100%;text-align:right">You need ${fmtN(sel.price - save.points)} more points. Win races to earn them!</span>` : '');
    } else if (!owned) {
      body = `<p class="info">Buy ${esc(sel.name)} first, or pick a car you own in the Cars tab.</p>`;
    } else if (tab === 'paint') {
      const cur = (save.look.paint || {})[sel.id] || 'stock', pv = PAINTS.find(x => x.id === view.previewPaint);
      body = `<p class="muted" style="margin:0 0 8px;font-weight:700">Paint for <b>${esc(sel.name)}</b>. Buy a colour once, use it on every car.</p><div class="swatches">${PAINTS.map(pt => { const own = save.cos.paint.includes(pt.id), open = paintOpen(pt), c1 = pt.color !== undefined ? pt.color : sel.color, c2 = pt.accent !== undefined ? pt.accent : sel.accent;
        return `<button class="swatch ${(view.previewPaint || cur) === pt.id ? 'on' : ''}" data-paint="${pt.id}" ${open ? '' : 'disabled'}><i style="background:linear-gradient(135deg,${hex(c1)} 60%,${hex(c2)} 60%)"></i><b>${esc(pt.name)}</b><small>${pt.id === cur ? 'On your car' : own ? 'Owned' : pt.cup ? '🏆 ' + esc(cupDef(pt.cup).name) : '★ ' + fmtN(pt.price)}</small></button>`; }).join('')}</div>`;
      foot = `<div class="spacer"></div>` + buyFoot(pv, 'paint');
    } else if (tab === 'trails' || tab === 'horns') {
      const kind = tab === 'trails' ? 'trail' : 'horn', list = tab === 'trails' ? TRAILS : HORNS, cur = save.look[kind], pv = list.find(x => x.id === view.previewItem);
      body = `<p class="muted" style="margin:0 0 8px;font-weight:700">${tab === 'trails' ? 'A trail puffs out behind your car while you race.' : `Honk with <kbd>H</kbd> or the 📯 button while you race. Friends in a friend race hear it too. Tap one to hear it.`}</p><div class="swatches">${list.map(it => { const own = save.cos[kind].includes(it.id);
        return `<button class="swatch ${(view.previewItem || cur) === it.id ? 'on' : ''}" data-item="${it.id}" data-kind="${kind}">${kind === 'trail' ? `<i style="background:${it.cols.length ? `linear-gradient(90deg,${it.cols.map(hex).join(',')})` : '#dfe3e8'}"></i>` : '<i class="horn">📯</i>'}<b>${esc(it.name)}</b><small>${it.id === cur ? 'Using' : own ? 'Owned' : '★ ' + fmtN(it.price)}</small></button>`; }).join('')}</div>`;
      foot = `<div class="spacer"></div>` + buyFoot(pv, kind);
    } else {
      const u = upgOf(sel.id), gold = hasGold();
      body = `<p class="muted" style="margin:0 0 8px;font-weight:700">Upgrades for <b>${esc(sel.name)}</b>. Small boosts: rivals speed up a little too, so races stay close.${gold ? '' : ' The 4th level of each upgrade needs a gold trophy from any cup.'}</p>
        <div class="stats-big">${statBars(carStats(sel.id))}</div>
        ${UPG.map(g => { const t = u[g.id], cost = t < UPG_MAX ? upgCost(sel.id, t) : 0, lockM = t === 3 && !gold;
          return `<div class="upg"><div><b>${g.name}</b> <span class="muted">${g.what}</span><div class="pips">${Array.from({ length: UPG_MAX }, (_, k) => `<i class="${k < t ? 'on' : ''} ${k === 3 ? 'm' : ''}"></i>`).join('')}</div></div><div class="spacer"></div>
          ${t >= UPG_MAX ? '<span class="tag">Maxed!</span>' : lockM ? '<span class="tag">🔒 Needs a gold trophy</span>' : `<button class="go" data-upg="${g.id}" ${save.points < cost ? 'disabled' : ''}>Upgrade ★ ${fmtN(cost)}</button>`}</div>`; }).join('')}`;
    }
    ui(`<div class="panel garage"><div class="bar"><h2 style="margin:0">Garage</h2><div class="spacer"></div>${walletHtml()}</div>
      <div class="bar tabs" style="margin:10px 0 12px">${tabs}</div>${body}
      <div class="bar end"><button data-go="title">Menu</button>${foot}</div></div>`);
  } else if (screen === 'board') {
    setMenuScene(save.circuit, save.car, 'orbit');
    const onlineBoard = Online.user ? `<h3 style="margin:4px 0 8px">You and your friends</h3><div id="fboard"><p class="muted">Loading…</p></div><h3 style="margin:18px 0 8px">Fastest Time Trial laps</h3><div id="flaps"><p class="muted">Loading…</p></div><h3 style="margin:18px 0 8px">On this device</h3>`
      : Online.enabled ? `<p class="info" style="margin-top:0">Sign in to race your friends on a shared leaderboard! <button data-go="account" style="margin-left:8px">Sign in</button></p>` : '';
    ui(`<div class="panel" style="max-width:720px"><h2>Leaderboard</h2>${onlineBoard}
      ${save.board.length ? `<table><thead><tr><th>#</th><th>Name</th><th>Circuit</th><th>Level</th><th>Car</th><th style="text-align:right">Score</th></tr></thead><tbody>
      ${save.board.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.name)}</td><td>${esc(e.circuit)}</td><td>${esc(e.level)}</td><td>${esc(e.car)}</td><td class="n">${fmtN(e.score)}</td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">No scores yet. Finish a race to get on the board!</p>'}
      <p class="muted" style="font-size:14px">${Online.user ? 'Your best score on each level goes to the friends board automatically.' : 'Scores here are saved on this device, so friends who take turns here share one board.'}</p>
      <div class="bar end">${Online.user ? '<button data-go="friends">Friends</button>' : ''}<button data-go="title">Back</button></div></div>`);
    if (Online.user) { loadFriendBoard(); loadFastestLaps(); }
  } else if (screen === 'account') {
    setMenuScene(save.circuit, save.car, 'orbit');
    const up = view.authMode === 'up';
    ui(`<div class="panel" style="max-width:440px"><h2>${up ? 'Make an account' : 'Sign in'}</h2>
      <p class="muted" style="margin-top:0">${up ? 'Pick a username your friends will know you by. Don\'t use your real full name.' : 'Sign in to keep your progress on any device and race your friends.'}</p>
      <form id="authf" autocomplete="on">
        <label class="fld">Username<input type="text" id="au" maxlength="16" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        <label class="fld">Password<input type="password" id="ap" maxlength="72" autocomplete="${up ? 'new-password' : 'current-password'}" required></label>
        ${up ? '<label class="fld">Password again<input type="password" id="ap2" maxlength="72" autocomplete="new-password" required></label><p class="muted" style="font-size:14px;margin:4px 0 0">Usernames: 3 to 16 letters, numbers or _. Passwords: at least 6 characters. Write it down somewhere safe, there is no email to reset it!</p>' : ''}
        <p id="aerr" class="err" role="alert"></p>
        <div class="bar end"><button type="button" data-go="title">Back</button><button type="submit" class="go">${up ? 'Create account' : 'Sign in'}</button></div>
      </form>
      <p style="text-align:center;margin:14px 0 0"><button type="button" data-act="authswap">${up ? 'I already have an account' : 'New here? Make an account'}</button></p></div>`);
    setTimeout(() => { const f = $('#au'); if (f) f.focus(); }, 30);
  } else if (screen === 'friends') {
    if (!Online.user) { show('account'); return; }
    setMenuScene(save.circuit, save.car, 'orbit');
    ui(`<div class="panel" style="max-width:600px"><div class="bar"><h2 style="margin:0">Friends</h2><div class="spacer"></div><span class="wallet">👤 ${esc(Online.user.username)}</span></div>
      <form id="addf" class="bar" style="margin-top:14px"><label for="fu" class="muted" style="font-weight:800">Add a friend by username</label>
        <input type="text" id="fu" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="username"><button type="submit" class="go">Send request</button></form>
      <p id="ferr" class="err" role="status"></p>
      <div id="flist"><p class="muted">Loading…</p></div>
      <div class="bar end"><button data-act="signout">Sign out</button><button data-act="delacct" style="color:#b5160e">Delete account</button><div class="spacer"></div>${chat.admin ? '<button data-go="admin">⚑ Reports</button>' : ''}<button data-go="board">Leaderboard</button><button data-go="title">Back</button></div></div>`);
    loadFriends();
  } else if (screen === 'lobby') {
    showLobby();
  } else if (screen === 'chat') {
    showChat();
  } else if (screen === 'admin') {
    showAdmin();
  } else if (screen === 'help') {
    ui(`<div class="panel help" style="max-width:720px"><h2>How to play</h2>
      <ul><li>Your car drives itself. Switch lanes with <kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd>. On a phone or tablet, tap the arrow buttons or the left/right side of the screen.</li>
      <li>Hold <kbd>↓</kbd> or <kbd>S</kbd> (or the Brake button) to slow down.</li><li><kbd>P</kbd> or <kbd>Esc</kbd> pauses.</li></ul>
      <h3>Dodge and race</h3><ul><li>Obstacles always leave at least one lane open, with enough time to get there.</li><li>Crashing slows you right down, so the three rivals can catch you. Rival cars are solid: bump into one and you crash. Brake or switch lanes to get past.</li><li>Finish in the top 3 to unlock the next level. Even levels are faster; odd levels have more obstacles.</li></ul>
      <h3>Time Trial</h3><ul><li>No rivals: race the clock over ${TT_LAPS} laps. The obstacles are the same every lap and every time you play that level.</li><li>Your best lap is saved as a see-through <b>ghost</b> car. Race it to see if you are ahead (−) or behind (+).</li><li>Beat the medal times for 🥉 bronze, 🥈 silver and 🥇 gold.</li></ul>
      <h3>Championship</h3><ul><li>Each cup is four races on different circuits. Every race gives points: 10, 7, 5 or 3.</li><li>Finish the cup in the top 3 overall for a trophy and bonus points. Any trophy opens the next cup.</li><li>The ★ cup rival is a bit quicker than the others. Beat them!</li></ul>
      <h3>Elimination</h3><ul><li>Every time the leading car finishes a lap, the car in last place is knocked out.</li><li>Keep out of last place! A red warning shows when you are last. Be the last car racing to win.</li><li>Stars and level unlocks come from Race mode.</li></ul>
      <h3>Race friends</h3><ul><li>Sign in, open <b>Race friends</b> and start a lobby. Invite up to 3 friends. Only people on your friends list can be invited.</li><li>The host picks the track. With <b>Equal cars</b> on, everyone drives the same speed and car specials are off, so the best driver wins.</li><li>Friends' cars are see-through: you can't crash into each other, so nobody can block you. Everyone gets the same obstacles.</li><li>A friend race can't be paused, because your friends are still racing.</li></ul>
      <h3>Chat</h3><ul><li>Everyone can send quick messages like "Good race!" to friends and in lobbies.</li><li>Typed chat is only with your friends, and only when you are both 12 or older. You enter your birthday once and can't change it.</li><li>Chat blocks numbers, links, other apps, personal stuff and bad words. Messages disappear after 7 days.</li><li>If someone is mean or makes you feel unsafe, press <b>⚑ Report</b>. They get blocked straight away. Tell a grown-up too.</li></ul>
      <h3>Track modifiers</h3><ul>${MODS.map(m => `<li><b>${m.icon} ${esc(m.name)}</b>: ${esc(m.blurb)} Unlocks at ${m.stars} ★ on a circuit.</li>`).join('')}<li>Each modifier adds 10% to your points. Night and Rain give you a little extra time to react.</li></ul>
      <h3>Power-ups</h3><ul><li><b style="color:#ff7a00">Turbo</b>: a burst of speed. You smash through anything for 3 seconds.</li><li><b style="color:#0aa6dd">Shield</b>: blocks your next crash.</li><li><b style="color:#ff2d55">Magnet</b>: pulls in coins from every lane for 8 seconds.</li></ul>
      <h3>Car specials</h3><ul>${CARS.map(c => `<li><b>${esc(c.name)} · ${esc(c.perk)}</b>: ${esc(c.perkTxt)}</li>`).join('')}</ul>
      <h3>Garage</h3><ul><li>Spend points on new cars, paint, trails and horns (honk with <kbd>H</kbd> or the 📯 button in a race; friends in a friend race hear it too).</li><li>Upgrades make a car a little faster, steer quicker or boost longer. Rivals speed up a bit too, so races stay fair and close.</li><li>Trophies from the cups unlock special paints.</li></ul>
      <h3>Points</h3><ul><li>1st place 1,000 · 2nd 650 · 3rd 400 · 4th 200</li><li>Coin 10 · last-second dodge 25 · Turbo smash or bash 50 · lap with no crash 250</li><li>Higher levels multiply your score. Spend points on faster cars in the Garage.</li><li>Stars: 3 for winning with at most one crash, 2 for winning, 1 for the podium.</li></ul>
      <div class="bar end"><button data-go="title">Back</button></div></div>`);
  }
}
// ---------------------------------------------------------------- friend lobbies and live races
// A host invites friends into a lobby, picks a track and starts. Every device builds the same track from
// the lobby's seed. Cars send their position a few times a second over the lobby's private channel;
// friends' cars are see-through and never collide, so nobody can block or bump anyone.
const MP_SEND = .25;                        // seconds between position messages (4 a second keeps us inside the free plan)
const PEER_DOTS = ['#ff4fa3', '#22d3ee', '#facc15'];
const lob = { id: null, st: null, ch: null, here: new Set(), lastRace: 0, list: null, friends: null, err: '', busy: false };
const lobMe = () => Online.user && Online.user.id;
const lobHost = () => lob.st && lob.st.host === lobMe();
const lobJoined = () => lob.st ? lob.st.members.filter(m => m.state === 'joined') : [];

async function lobbyOpen(id) {
  if (lob.id === id && lob.ch) return lobbyRefresh();
  lobbyClose();
  lob.id = id; lob.st = null; lob.here = new Set(); lob.friends = null; lob.err = '';
  lobbyChatOpen(id).catch(e => console.warn('lobby chat', e));
  try {
    lob.ch = await Online.lobbyChannel(id, {
      msg: lobbyMsg,
      presence: ids => { lob.here = new Set(ids); if (race && race.mp) for (const x of race.peers) { if (lob.here.has(x.id)) x.seen = true; else if (x.seen && !x.fin) x.left = true; } lobbyRedraw(); },
      status: s => { if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { lob.err = 'Lost the connection to the lobby. Trying again…'; lobbyRedraw(); } else if (s === 'SUBSCRIBED') { lob.err = ''; lobbyRedraw(); } },
    });
  } catch (e) { lob.err = e.message; }
  await lobbyRefresh();
}
function lobbyClose() { lobbyChatClose(); if (lob.ch) lob.ch.close(); lob.ch = null; lob.id = null; lob.st = null; lob.here = new Set(); }
async function lobbyLeave() {
  const id = lob.id; lobbyClose();
  if (id) { try { await Online.leaveLobby(id); } catch (e) { console.warn(e); } }
}
async function lobbyRefresh() {
  const id = lob.id; if (!id) return;
  let st; try { st = await Online.lobbyState(id); } catch (e) { lob.err = e.message; lobbyRedraw(); return; }
  if (lob.id !== id) return;
  if (!st || !st.members.some(m => m.id === lobMe() && m.state === 'joined')) { lobbyClose(); lob.err = 'That lobby has closed.'; lobbyRedraw(); return; }
  lob.st = st;
  // missed the start message? join a race that began in the last 20 seconds
  if (st.status === 'racing' && st.race_no > lob.lastRace && mode === 'menu' && view.screen === 'lobby' && Date.now() - Date.parse(st.started_at) < 20000)
    mpStart({ seed: st.seed, race_no: st.race_no, circuit: st.circuit, level: st.level, mods: st.mods, equal: st.equal });
  lobbyRedraw();
}
function lobbyRedraw() {
  if (mode === 'menu' && view.screen === 'lobby') show('lobby');
  else if (race && race.mp && race.state === 'results') mpStandings();
}
function lobbyMsg(ev, pl) {
  if (ev === 'sync') lobbyRefresh();
  else if (ev === 'go') { if (lob.st && pl.race_no > lob.lastRace && (mode === 'menu' || (race && race.mp && race.state === 'results'))) mpStart(pl); }
  else if (ev === 'pos' || ev === 'fin' || ev === 'quit' || ev === 'horn') {
    const R = race; if (!R || !R.mp || pl.r !== R.mp.race_no) return;
    const x = R.peers.find(q => q.id === pl.u); if (!x) return;
    if (ev === 'horn') { // a friend honked: play their horn (one honk a second per friend at most)
      const now = performance.now(); if (now - (x.hornAt || 0) < 1000 || mode !== 'race') return; x.hornAt = now;
      Snd.horn(HORNS.some(h => h.id === pl.h) ? pl.h : 'classic'); popup('📯 ' + x.name + ' honked!'); return;
    }
    if (ev === 'quit') { x.left = true; mpStandings(); return; }
    if (ev === 'fin') { x.fin = clamp(+pl.t || 0, 1, 3600); mpStandings(); return; }
    if (!x.m && pl.c) { // first message: build their car in their own colours, see-through like a ghost
      x.car = String(pl.c); x.m = makeCar(carStats(carDef(x.car).id, PAINTS.some(q => q.id === pl.p) ? pl.p : null), true);
      for (const mt of x.m.userData.mats) { mt.transparent = true; mt.opacity = .5; mt.depthWrite = false; }
      x.m.children.forEach(ch => { if (ch !== x.m.userData.tilt) ch.visible = false; });
      x.m.userData.tilt.add(nameTag(x.name)); dyn.add(x.m);
    }
    x.base = +pl.d || 0; x.v = clamp(+pl.v || 0, 0, 120); x.td = clamp(+pl.x || 0, -HALF, HALF); x.at = performance.now();
    if (!x.dist) x.dist = x.base;
  }
}
function mpStart(go) {
  const me = lobMe(), peers = lobJoined().filter(m => m.id !== me).map((m, i) => ({ id: m.id, name: m.username, dot: PEER_DOTS[i % 3] }));
  lob.lastRace = go.race_no;
  const cid = CIRCUITS.some(c => c.id === go.circuit) ? go.circuit : 'meadow', n = clamp(+go.level || 1, 1, MAXLV);
  startRace(cid, n, { mods: go.mods || [], mp: { lobby: lob.id, seed: go.seed, race_no: go.race_no, equal: !!go.equal, peers } });
  race.peers.forEach((x, i) => { x.dot = peers[i].dot; x.seen = lob.here.has(x.id); });
}
// every frame of a friend race: move friends' cars smoothly towards where they said they were, and send ours
function mpUpdate(R, dt, racing) {
  const now = performance.now();
  for (const x of R.peers) {
    if (!x.at) continue;
    const want = x.base + x.v * Math.min(1, (now - x.at) / 1000);
    x.dist = Math.abs(want - x.dist) > 40 ? want : lerp(x.dist, want, 1 - Math.exp(-8 * dt));
    if (x.td !== undefined) x.d = approach(x.d, x.td, LANE_W / .2 * dt);
  }
  if (racing) R.place = 1 + R.peers.filter(x => !x.left && (x.fin || x.dist > R.p.dist)).length;
  R.netT += dt;
  if (lob.ch && racing && R.netT >= MP_SEND) {
    R.netT = 0; const p = R.p;
    lob.ch.send('pos', { u: lobMe(), r: R.mp.race_no, d: Math.round(p.dist * 10) / 10, x: Math.round(laneOff(p.lane) * 10) / 10, v: Math.round(p.speed * 10) / 10, c: R.car.id, p: (save.look.paint || {})[R.car.id] || '' });
  }
}
function mpFinished(R) {
  if (lob.ch) lob.ch.send('fin', { u: lobMe(), r: R.mp.race_no, t: R.finT });
  Online.finishLobbyRace(R.mp.lobby, R.mp.race_no, R.finT * 1000).catch(e => console.warn('finish not saved', e));
}
function mpStandings() {
  const R = race, box = $('#mpres'); if (!R || !R.mp || !box) return;
  const rows = [{ name: (Online.user && Online.user.username) + ' (you)', fin: R.finT || 0, me: true, dist: R.p.dist }, ...R.peers.map(x => ({ name: x.name, fin: x.fin, left: x.left, dist: x.dist }))];
  rows.sort((a, b) => (a.fin && b.fin) ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : (a.left - b.left) || b.dist - a.dist);
  box.innerHTML = `<b>Friend race</b>${R.mp.equal ? ' <span class="muted">· equal cars</span>' : ''}<table style="margin-top:6px"><tbody>${rows.map((r, i) => `<tr${r.me ? ' style="background:#fff4f2"' : ''}><td>${r.fin ? ord(i + 1) : '–'}</td><td>${esc(r.name)}</td><td class="n">${r.fin ? fmtT(r.fin) : r.left ? 'left the race' : 'still racing…'}</td></tr>`).join('')}</tbody></table>`;
}
// leaving a race early tells the others, so they don't wait for you
function mpQuit() { const R = race; if (R && R.mp && !R.finT && lob.ch) lob.ch.send('quit', { u: lobMe(), r: R.mp.race_no }); }

async function lobbyLoadList() {
  try { lob.list = await Online.myLobbies(); } catch (e) { lob.list = []; lob.err = e.message; }
  if (mode === 'menu' && view.screen === 'lobby' && !lob.id) show('lobby');
}
async function lobbyLoadFriends() {
  try { lob.friends = (await Online.friends()).friends; } catch (e) { lob.friends = []; }
  if (mode === 'menu' && view.screen === 'lobby') show('lobby');
}
function showLobby() {
  if (!Online.user) { show('account'); return; }
  const sceneKey = (lob.st ? lob.st.circuit + (lob.st.mods || []).join() : save.circuit) + save.car;
  if (view.lastScreen !== 'lobby' || lob.scene !== sceneKey) { lob.scene = sceneKey; setMenuScene(lob.st ? lob.st.circuit : save.circuit, save.car, 'orbit', lob.st ? lob.st.mods : []); }
  const err = lob.err ? `<p class="err" role="status">${esc(lob.err)}</p>` : '';
  if (!lob.id) {
    if (lob.list === null) { lob.list = []; lobbyLoadList(); }
    const inv = lob.list.filter(l => l.state === 'invited'), mine = lob.list.filter(l => l.state === 'joined');
    ui(`<div class="panel" style="max-width:640px"><div class="bar"><h2 style="margin:0">Race friends</h2><div class="spacer"></div><span class="wallet">👤 ${esc(Online.user.username)}</span></div>
      <p class="muted" style="margin:0;font-weight:700">Start a lobby, invite up to 3 friends and race them live on the same track. Friends' cars are see-through, so nobody can block you.</p>${err}
      ${mine.map(l => `<div class="info bar"><span>You are in <b>${esc(l.host_name)}</b>'s lobby (${l.players} player${l.players === 1 ? '' : 's'})</span><span class="spacer"></span><button class="go" data-lobopen="${l.lobby_id}">Open</button></div>`).join('')}
      <h3>Invites</h3>${inv.length ? `<ul class="flist">${inv.map(l => `<li><b>${esc(l.host_name)}</b> invited you<span class="spacer"></span><button class="go" data-lobjoin="${l.lobby_id}">Join</button><button data-lobno="${l.lobby_id}">No thanks</button></li>`).join('')}</ul>` : '<p class="muted">No invites right now.</p>'}
      <div class="bar end"><button data-go="title">Back</button><button data-go="friends">Friends</button><button class="go" data-lob="new">Start a lobby</button></div></div>`);
    return;
  }
  const st = lob.st;
  if (!st) { ui(`<div class="panel" style="max-width:480px"><h2>Friends lobby</h2>${err}<p class="muted">Loading…</p><div class="bar end"><button data-lob="leave">Leave lobby</button></div></div>`); return; }
  const host = lobHost(), me = lobMe(), joined = lobJoined(), here = joined.filter(m => m.id === me || lob.here.has(m.id));
  const c = circDef(st.circuit), mods = st.mods || [], hostName = (st.members.find(m => m.id === st.host) || {}).username || '?';
  if (host && lob.friends === null) { lob.friends = []; lobbyLoadFriends(); }
  const inLobby = new Set(st.members.map(m => m.id)), canInvite = host && joined.length < 4;
  const trackHtml = host ? `
      <div class="bar" style="margin-top:8px">${CIRCUITS.map(k => `<button class="${k.id === c.id ? 'go' : ''}" data-lobcirc="${k.id}">${esc(k.name)}</button>`).join('')}</div>
      <div class="levels">${Array.from({ length: MAXLV }, (_, i) => i + 1).map(n => `<button class="lv ${n === st.level ? 'on' : ''}" data-loblv="${n}" ${n > unlockedLv(c.id) ? 'disabled aria-label="Locked"' : ''}><b>${n > unlockedLv(c.id) ? '🔒' : n}</b></button>`).join('')}</div>
      <div class="bar" style="margin-top:8px">${MODS.filter(m => !(m.id === 'night' && c.th.night) && modOpen(c.id, m.id)).map(m => `<button class="${mods.includes(m.id) ? 'go' : ''}" data-lobmod="${m.id}" aria-pressed="${mods.includes(m.id)}">${m.icon} ${esc(m.name)}</button>`).join('')}
        <button class="${st.equal ? 'go' : ''}" data-lob="equal" aria-pressed="${st.equal}">⚖️ Equal cars: ${st.equal ? 'on' : 'off'}</button></div>`
    : '';
  ui(`<div class="panel" style="max-width:760px"><div class="bar"><h2 style="margin:0">${host ? 'Your lobby' : esc(hostName) + "'s lobby"}</h2><div class="spacer"></div><span class="wallet">👤 ${esc(Online.user.username)}</span></div>${err}
    <div class="info"><b>${esc(c.name)}</b> · Level ${st.level} · ${LV(st.level).laps} laps${mods.map(m => ' · ' + modDef(m).icon + ' ' + modDef(m).name).join('')}<br>
      <span class="muted">${st.equal ? 'Equal cars: everyone drives the same speed and car specials are off, so the best driver wins.' : 'Everyone drives their own car with its own speed and special.'}</span>${trackHtml}</div>
    <h3>Players (${joined.length}/4)</h3><ul class="flist">${st.members.map(m => `<li><b>${esc(m.username)}</b>${m.id === st.host ? ' 👑' : ''}${m.id === me ? ' <span class="muted">(you)</span>' : ''}<span class="spacer"></span>
      ${m.id !== me && m.state === 'joined' ? `<button data-lobrep="${m.id}" data-name="${esc(m.username)}" title="Report or block" aria-label="Report ${esc(m.username)}" style="min-height:34px;padding:4px 10px;color:#b5160e">⚑</button>` : ''}
      ${m.state === 'invited' ? '<span class="muted">invited…</span>' : m.id === me || lob.here.has(m.id) ? '<span style="color:#11803a;font-weight:900">● here</span>' : '<span class="muted">● away</span>'}</li>`).join('')}</ul>
    ${host ? `<h3>Invite friends</h3>${lob.friends && lob.friends.length ? `<div class="bar">${lob.friends.filter(f => !inLobby.has(f.id)).map(f => `<button data-lobinv="${f.id}" ${canInvite ? '' : 'disabled'}>+ ${esc(f.username)}</button>`).join('') || '<span class="muted">All your friends are invited.</span>'}</div>` : '<p class="muted">Add friends on the Friends screen first.</p>'}` : ''}
    <h3>Lobby chat</h3><div id="lobchat" class="chatlog" style="max-height:150px"></div>${phraseBar('lobphrase')}
    <div class="bar end"><button data-lob="leave">Leave lobby</button><button data-go="title">Menu</button><div class="spacer"></div>
      ${host ? `<button class="go" data-lob="start" ${here.length >= 2 && !lob.busy ? '' : 'disabled'}>${here.length >= 2 ? 'Start race' : 'Waiting for friends…'}</button>` : '<b class="muted">Waiting for the host to start…</b>'}</div></div>`);
  lobbyChatDraw();
}
async function lobbyAction(b) {
  const st = lob.st, err = m => { lob.err = m; lobbyRedraw(); };
  lob.err = '';
  try {
    if (b.dataset.lob === 'new') { b.disabled = true; const id = await Online.createLobby(); lob.list = null; await lobbyOpen(id); }
    else if (b.dataset.lobjoin) { b.disabled = true; await Online.joinLobby(b.dataset.lobjoin); lob.list = null; await lobbyOpen(b.dataset.lobjoin); if (lob.ch) lob.ch.send('sync', {}); }
    else if (b.dataset.lobopen) { await lobbyOpen(b.dataset.lobopen); }
    else if (b.dataset.lobno) { b.disabled = true; await Online.leaveLobby(b.dataset.lobno); lob.list = null; show('lobby'); }
    else if (b.dataset.lob === 'leave') { mpQuit(); if (lob.ch) lob.ch.send('sync', {}); await lobbyLeave(); lob.list = null; show('lobby'); }
    else if (b.dataset.lobinv) { b.disabled = true; await Online.inviteToLobby(lob.id, b.dataset.lobinv); await lobbyRefresh(); }
    else if (st && (b.dataset.lobcirc || b.dataset.loblv || b.dataset.lobmod || b.dataset.lob === 'equal')) {
      let cid = st.circuit, lv = st.level, mods = st.mods || [], eq = st.equal;
      if (b.dataset.lobcirc) { cid = b.dataset.lobcirc; lv = Math.min(lv, unlockedLv(cid)); }
      if (b.dataset.loblv) lv = +b.dataset.loblv;
      if (b.dataset.lobmod) { const m = b.dataset.lobmod; mods = mods.includes(m) ? mods.filter(x => x !== m) : [...mods, m]; }
      if (b.dataset.lob === 'equal') eq = !eq;
      mods = normMods(mods, cid).filter(m => modOpen(cid, m));
      await Online.setLobbyTrack(lob.id, cid, lv, mods, eq); if (lob.ch) lob.ch.send('sync', {}); await lobbyRefresh();
    }
    else if (b.dataset.lob === 'start' && st) {
      lob.busy = true; b.disabled = true;
      const r = await Online.startLobbyRace(lob.id), go = { seed: r.seed, race_no: r.race_no, circuit: st.circuit, level: st.level, mods: st.mods, equal: st.equal };
      lob.busy = false; if (lob.ch) lob.ch.send('go', go); mpStart(go);
    }
  } catch (x) { lob.busy = false; err(x.message); }
}
// keep the lobby screen fresh even if a realtime message was missed
setInterval(() => {
  if (!Online.user || mode !== 'menu') return;
  if (view.screen === 'lobby') { if (lob.id) lobbyRefresh(); else lobbyLoadList(); }
}, 5000);
// the title screen shows an invite when a friend asks you to race
async function loadRaceInvites() {
  const box = $('#raceinv'); if (!box || !Online.user) return;
  try {
    const l = await Online.myLobbies(); if (!$('#raceinv')) return;
    const inv = l.filter(x => x.state === 'invited'), mine = l.find(x => x.state === 'joined');
    box.innerHTML = inv.length ? `<button class="go" data-go="lobby">🏁 ${esc(inv[0].host_name)} invited you to race!</button>` : mine ? `<button data-go="lobby">🏁 Back to ${esc(mine.host_name)}'s lobby</button>` : '';
  } catch (e) { /* offline */ }
}

// ---------------------------------------------------------------- chat
// Quick messages (a fixed list) work for everyone. Typed chat is only between two friends who are both 12
// or older, by the birthday they entered once. The server checks every message (see the safe_chat migration).
const CHAT_PHRASES = { hi: 'Hi! 👋', gg: 'Good game!', goodrace: 'Good race!', rematch: 'Rematch?', ready: "I'm ready!", wait: 'Wait for me!', go: "Let's go! 🏁",
  nice: 'Nice driving!', wow: 'Wow! 😮', lol: 'Haha 😂', oops: 'Oops! 😅', thanks: 'Thanks!', bye: 'Bye! 👋', close: 'So close!', again: 'One more race?',
  fire: '🔥', trophy: '🏆', thumbs: '👍', car: '🏎️', party: '🎉' };
const REPORT_REASONS = [['mean', 'Being mean to me'], ['rude', 'Rude or bad words'], ['personal', 'Asking for personal stuff (where I live, photos, other apps)'], ['scary', 'Made me feel scared or upset'], ['other', 'Something else']];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const chat = { with: null, log: [], status: null, err: '', inbox: null, unread: new Set(), admin: false, blocked: null, report: null, lobLog: [], lobCh: null };
const chatText = m => m.kind === 'phrase' ? (CHAT_PHRASES[m.body] || '…') : String(m.body || '');
const phraseBar = (attr, small) => `<div class="bar phrases" style="margin-top:8px">${Object.entries(CHAT_PHRASES).map(([k, v]) => `<button class="${small ? 'chip-b' : 'chip-b'}" data-${attr}="${k}">${esc(v)}</button>`).join('')}</div>`;
function toast(t) {
  let d = $('#toast'); if (!d) { d = document.createElement('div'); d.id = 'toast'; document.body.appendChild(d); }
  d.textContent = t; d.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => d.classList.remove('show'), 3500);
}
// your inbox: new messages from friends arrive here while you are signed in
async function chatInboxOpen() {
  chatInboxClose(); if (!Online.user) return;
  chat.admin = await Online.isAdmin();
  chat.inbox = await Online.chatChannel('inbox:' + Online.user.id, m => {
    const other = m.from === Online.user.id ? m.to : m.from;
    if (chat.with && other === chat.with.id) { if (!chat.log.some(x => x.id === m.id)) chat.log.push(m); if (mode === 'menu' && view.screen === 'chat') chatDrawLog(); return; }
    if (m.from !== Online.user.id) { chat.unread.add(m.from); if (mode === 'menu') { toast('💬 ' + (m.from_name || 'A friend') + ': ' + chatText(m)); if (view.screen === 'friends') loadFriends(); } }
  });
}
function chatInboxClose() { if (chat.inbox) chat.inbox.close(); chat.inbox = null; chat.unread.clear(); chat.admin = false; }
async function chatOpen(id, name) {
  chat.with = { id, name }; chat.log = []; chat.status = null; chat.err = ''; chat.unread.delete(id); chat.report = null;
  show('chat');
  try {
    const [st, log] = await Promise.all([Online.chatStatus(id), Online.chatWith(id)]);
    if (!chat.with || chat.with.id !== id) return;
    chat.status = st; chat.log = log;
  } catch (e) { chat.err = e.message; }
  if (mode === 'menu' && view.screen === 'chat') show('chat');
}
function chatDrawLog() {
  const box = $('#chatlog'); if (!box) return;
  const me = Online.user && Online.user.id;
  box.innerHTML = chat.log.length ? chat.log.map(m => `<div class="cm ${m.from === me ? 'mine' : ''}"><span>${esc(chatText(m))}</span></div>`).join('')
    : `<p class="muted" style="text-align:center">No messages yet. Say hi!</p>`;
  box.scrollTop = box.scrollHeight;
}
function showChat() {
  const w = chat.with; if (!w || !Online.user) { show('friends'); return; }
  setMenuScene(save.circuit, save.car, 'orbit');
  if (chat.report) { // pick a reason
    ui(`<div class="panel" style="max-width:520px"><h2>Report ${esc(chat.report.name)}</h2>
      <p style="font-weight:700">What happened? A grown-up will look at it. ${esc(chat.report.name)} will be blocked, so they can't message you, race with you or add you again.</p>
      <div class="bar" style="flex-direction:column;align-items:stretch">${REPORT_REASONS.map(([k, v]) => `<button data-report="${k}">${esc(v)}</button>`).join('')}</div>
      <p class="muted" style="font-weight:700">If anything online makes you feel unsafe, tell a grown-up you trust straight away.</p>
      <p id="cerr" class="err" role="status">${esc(chat.err)}</p>
      <div class="bar end"><button data-act="reportcancel">Cancel</button></div></div>`);
    return;
  }
  const st = chat.status;
  let typed = '';
  if (!st) typed = '<p class="muted">Loading…</p>';
  else if (st.muted_until) typed = `<p class="muted" style="font-weight:700">Your chat is switched off until ${esc(new Date(st.muted_until).toLocaleDateString())}.</p>`;
  else if (!st.age_set) {
    const y = new Date().getFullYear();
    typed = `<div class="info"><b>Typed chat is for players aged 12 and older.</b> Tell us your birthday to check. <b>You can only do this once</b>, so be honest!
      <div class="bar" style="margin-top:8px"><label for="bm" class="muted">Month</label><select id="bm"><option value="">Pick…</option>${MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select>
      <label for="by" class="muted">Year</label><select id="by"><option value="">Pick…</option>${Array.from({ length: 30 }, (_, i) => y - 4 - i).map(v => `<option value="${v}">${v}</option>`).join('')}</select>
      <button data-act="setage">Save my birthday</button></div></div>`;
  } else if (!st.me_typed) typed = `<p class="muted" style="font-weight:700">Typed chat unlocks when you turn 12. Until then, send quick messages!</p>`;
  else if (!st.friend_typed) typed = `<p class="muted" style="font-weight:700">${esc(w.name)} can't use typed chat yet, so send quick messages.</p>`;
  else typed = `<form id="chatf" class="bar" style="margin-top:8px"><input type="text" id="ct" maxlength="80" autocomplete="off" placeholder="Type a message" style="flex:1;width:auto"><button type="submit" class="go">Send</button></form>
    <p class="muted" style="margin:4px 0 0;font-size:13px;font-weight:700">Be kind. No numbers, links, other apps or personal stuff.</p>`;
  ui(`<div class="panel" style="max-width:640px"><div class="bar"><h2 style="margin:0">💬 ${esc(w.name)}</h2><div class="spacer"></div>
      <button data-act="block" style="color:#b5160e">Block</button><button data-act="reportopen" style="color:#b5160e">⚑ Report</button></div>
    <div id="chatlog" class="chatlog"></div>
    ${phraseBar('phrase')}
    ${typed}
    <p id="cerr" class="err" role="status">${esc(chat.err)}</p>
    <div class="bar end"><button data-go="friends">Back</button></div></div>`);
  chatDrawLog();
}
async function chatSend(fn) {
  chat.err = ''; const e = $('#cerr'); if (e) e.textContent = '';
  try { const m = await fn(); if (m && !chat.log.some(x => x.id === m.id)) { chat.log.push(m); chatDrawLog(); } return true; }
  catch (x) { chat.err = x.message; if ($('#cerr')) $('#cerr').textContent = x.message; return false; }
}
// lobby chat: quick messages only, for everyone in the lobby
async function lobbyChatOpen(id) {
  lobbyChatClose(); chat.lobLog = [];
  chat.lobCh = await Online.chatChannel('lobbychat:' + id, m => {
    if (m.lobby !== lob.id || chat.lobLog.some(x => x.id === m.id)) return;
    if (chatBlockedIds().has(m.from)) return;
    chat.lobLog.push(m); chat.lobLog = chat.lobLog.slice(-30); lobbyChatDraw();
    if (race && race.mp && race.state === 'race' && m.from !== lobMe()) popup((m.from_name || '') + ': ' + chatText(m));
  });
  try { chat.lobLog = await Online.lobbyChat(id); } catch (e) { /* ignore */ }
  lobbyChatDraw();
}
function lobbyChatClose() { if (chat.lobCh) chat.lobCh.close(); chat.lobCh = null; chat.lobLog = []; }
const chatBlockedIds = () => new Set((chat.blocked || []).map(b => b.blocked));
function lobbyChatDraw() {
  const box = $('#lobchat'); if (!box) return;
  const me = lobMe();
  box.innerHTML = chat.lobLog.length ? chat.lobLog.slice(-8).map(m => `<div class="cm ${m.from === me ? 'mine' : ''}"><span><b>${esc(m.from_name || '')}</b> ${esc(chatText(m))}</span></div>`).join('')
    : '<p class="muted" style="text-align:center;margin:4px">Send a quick message to the lobby!</p>';
  box.scrollTop = box.scrollHeight;
}
async function lobbyPhrase(k, b) {
  if (!lob.id) return;
  b.disabled = true;
  try { const m = await Online.sendPhrase(null, lob.id, k); if (!chat.lobLog.some(x => x.id === m.id)) { chat.lobLog.push(m); lobbyChatDraw(); } }
  catch (x) { toast(x.message); }
  setTimeout(() => { b.disabled = false; }, 800);
}
async function showAdmin() {
  setMenuScene(save.circuit, save.car, 'orbit');
  ui(`<div class="panel"><h2>Reports</h2><p class="muted" style="font-weight:700;margin:0">Only admins can see this page. Reported players are already blocked by the player who reported them.</p><div id="reps"><p class="muted">Loading…</p></div>
    <div class="bar end"><button data-go="friends">Back</button></div></div>`);
  try {
    const rows = await Online.adminReports(); if (!$('#reps')) return;
    $('#reps').innerHTML = rows.length ? rows.map(r => `<div class="info" style="${r.status === 'open' ? 'background:#fff4d6' : ''}">
      <b>${esc(r.reported_name)}</b> reported by <b>${esc(r.reporter_name)}</b> · ${esc((REPORT_REASONS.find(x => x[0] === r.reason) || [, r.reason])[1])} · ${esc(new Date(r.created_at).toLocaleString())} · <i>${esc(r.status)}</i>
      <div class="chatlog" style="max-height:180px;margin-top:6px">${(r.context || []).map(m => `<div class="cm"><span><b>${esc(m.from)}</b> ${esc(chatText(m))} <small class="muted">${esc(m.where)}</small></span></div>`).join('') || '<p class="muted">No messages.</p>'}</div>
      ${r.status === 'open' ? `<div class="bar" style="margin-top:6px"><button data-adm="${r.id}" data-days="0">Dismiss</button><button data-adm="${r.id}" data-days="7">Switch off their chat for 7 days</button><button data-adm="${r.id}" data-days="3650" style="color:#b5160e">Switch off their chat for good</button></div>` : ''}</div>`).join('')
      : '<p class="muted">No reports. 🎉</p>';
  } catch (e) { if ($('#reps')) $('#reps').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

// ---------------------------------------------------------------- online (accounts, friends)
const CIRC_NAMES = Object.fromEntries(CIRCUITS.map(c => [c.id, c.name]));
function accountRow() {
  if (!Online.enabled) return '';
  if (Online.user) { setTimeout(loadRaceInvites, 0); return `<div class="bar"><span class="wallet" style="color:#fff">👤 ${esc(Online.user.username)}</span><button data-go="friends">Friends</button><button data-go="lobby">Race friends</button></div><div class="bar" id="raceinv"></div>`; }
  return `<div class="bar"><button data-act="signin">Sign in</button><button data-act="signup">Make an account</button></div>`;
}
async function loadFriendBoard() {
  const box = $('#fboard'); if (!box) return;
  try {
    const rows = await Online.leaderboard(); if (!$('#fboard')) return;
    box.innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>Player</th><th>Circuit</th><th>Level</th><th>Car</th><th style="text-align:right">Score</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr${r.is_me ? ' style="background:#fff4f2"' : ''}><td>${i + 1}</td><td>${esc(r.username)}${r.is_me ? ' (you)' : ''}</td><td>${esc(CIRC_NAMES[r.circuit] || r.circuit)}</td><td>${esc(r.level)}</td><td>${esc(r.car)}</td><td class="n">${fmtN(r.score)}</td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">No online scores yet. Finish a race, then add friends to see theirs here!</p>';
  } catch (e) { if ($('#fboard')) box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
// friends' best laps on one track, to pick up to 3 ghosts to race
const fg = { key: '', rows: [], mine: null, pick: new Set() };
const MAX_FG = 3;
async function loadFriendGhosts(key) {
  const box = $('#fghosts'); if (!box) return;
  if (fg.key !== key) { fg.key = key; fg.rows = []; fg.mine = null; fg.pick = new Set(); fg.loaded = false; }
  try {
    if (!fg.loaded) {
      const rows = await Online.friendGhosts(key); if (fg.key !== key) return;
      fg.mine = rows.find(r => r.is_me) || null; fg.rows = rows.filter(r => !r.is_me); fg.loaded = true;
    }
    if (!$('#fghosts')) return;
    $('#fghosts').innerHTML = `<b>Race your friends' ghosts</b> <span class="muted">(pick up to ${MAX_FG})</span>
      ${fg.rows.length ? `<div class="bar" style="margin-top:8px">${fg.rows.map(r => `<button class="${fg.pick.has(r.username) ? 'go' : ''}" data-fghost="${esc(r.username)}" aria-pressed="${fg.pick.has(r.username)}">${fg.pick.has(r.username) ? '✔ ' : ''}${esc(r.username)} · ${fmtLap(r.lap_ms / 1000)}</button>`).join('')}</div>`
        : `<p class="muted" style="margin:6px 0 0">None of your friends has a lap on this level yet. Set a time and dare them to beat it!</p>`}`;
  } catch (e) { if ($('#fghosts')) $('#fghosts').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
}
function ghostOpts(key) {
  if (fg.key !== key) return {};
  const g = fg.rows.filter(r => fg.pick.has(r.username)).map(r => ({ name: r.username, car: r.car, lap: r.lap_ms / 1000, data: r.data }));
  return { ghosts: g, myCloud: fg.mine ? { ms: fg.mine.lap_ms, car: fg.mine.car, data: fg.mine.data } : null };
}
async function loadFastestLaps() {
  const box = $('#flaps'); if (!box) return;
  try {
    const rows = await Online.fastestLaps(); if (!$('#flaps')) return;
    box.innerHTML = rows.length ? `<table><thead><tr><th>Track</th><th>Record holder</th><th>Car</th><th style="text-align:right">Lap</th></tr></thead><tbody>
      ${rows.map(r => `<tr${r.is_me ? ' style="background:#fff4f2"' : ''}><td>${esc(trackLabel(r.track_key))}</td><td>${esc(r.username)}${r.is_me ? ' (you)' : ''}</td><td>${esc(carDef(r.car).name)}</td><td class="n">${fmtLap(r.lap_ms / 1000)}</td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">No Time Trial laps yet. Set one and it shows up here!</p>';
  } catch (e) { if ($('#flaps')) box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
async function loadFriends() {
  const box = $('#flist'); if (!box) return;
  try {
    const [f, bl] = await Promise.all([Online.friends(), Online.blocked().catch(() => [])]); if (!$('#flist')) return;
    chat.blocked = bl;
    const row = (p, btns) => `<li><b>${esc(p.username)}</b><span class="spacer"></span>${btns}</li>`;
    box.innerHTML = (f.incoming.length ? `<h3>Friend requests</h3><ul class="flist">${f.incoming.map(p => row(p, `<button class="go" data-accept="${p.id}">Accept</button><button data-remove="${p.id}">No thanks</button>`)).join('')}</ul>` : '')
      + `<h3>Your friends</h3>${f.friends.length ? `<ul class="flist">${f.friends.map(p => row(p, `<button class="${chat.unread.has(p.id) ? 'go' : ''}" data-chat="${p.id}" data-name="${esc(p.username)}">💬 Chat${chat.unread.has(p.id) ? ' (new)' : ''}</button><button data-remove="${p.id}" data-confirm="Remove ${esc(p.username)} as a friend?">Remove</button>`)).join('')}</ul>` : '<p class="muted">No friends yet. Ask a friend for their username and send them a request!</p>'}`
      + (f.outgoing.length ? `<h3>Waiting for them to accept</h3><ul class="flist">${f.outgoing.map(p => row(p, `<button data-remove="${p.id}">Cancel</button>`)).join('')}</ul>` : '')
      + (bl.length ? `<h3>Blocked</h3><ul class="flist">${bl.map(b => row({ username: b.blocked_name || '?' }, `<button data-unblock="${b.blocked}" data-confirm="1">Unblock</button>`)).join('')}</ul>` : '');
  } catch (e) { if ($('#flist')) box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
let confirmArm = null; // two-tap confirm for risky buttons, so no browser dialogs
function armed(b, label) {
  if (confirmArm === b) { confirmArm = null; return true; }
  if (confirmArm) confirmArm.textContent = confirmArm.dataset.orig;
  confirmArm = b; b.dataset.orig = b.textContent; b.textContent = label; return false;
}
$('#ui').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('[type=submit]');
  if (f.id === 'authf') {
    const err = $('#aerr'), u = $('#au').value, pw = $('#ap').value, up = view.authMode === 'up';
    if (up && pw !== $('#ap2').value) { err.textContent = 'The two passwords are different.'; return; }
    btn.disabled = true; err.textContent = '';
    try {
      if (up) await Online.signUp(u, pw); else await Online.signIn(u, pw);
      await syncAccount(up); show('title');
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  } else if (f.id === 'chatf') {
    const inp = $('#ct'), t = inp.value; if (!t.trim()) return;
    btn.disabled = true;
    if (await chatSend(() => Online.sendChat(chat.with.id, t))) inp.value = '';
    btn.disabled = false; inp.focus();
  } else if (f.id === 'addf') {
    const msg = $('#ferr'), u = $('#fu').value;
    btn.disabled = true; msg.className = 'err'; msg.textContent = '';
    try {
      const r = await Online.addFriend(u); const nm = u.trim().toLowerCase();
      msg.className = 'ok'; msg.textContent = r === 'accepted' ? `You and ${nm} are now friends!` : r === 'already_sent' ? `You already asked ${nm}.` : `Request sent to ${nm}. They need to accept it.`;
      $('#fu').value = ''; loadFriends();
    } catch (x) { msg.textContent = x.message; }
    btn.disabled = false;
  }
});

function pauseGame() {
  if (!race || mode !== 'race' || race.state === 'results') return;
  if (race.mp) { if (!document.hidden) ui(`<div class="panel" style="max-width:380px;text-align:center"><h2>Friend race</h2><p class="muted" style="font-weight:700">Your friends are still racing, so the game can't pause.</p><div class="bar" style="justify-content:center;flex-direction:column;align-items:stretch">
    <button class="go" data-act="mpkeep">Keep racing</button><button data-go="lobby">Quit to the lobby</button></div></div>`); return; }
  mode = 'paused'; Snd.engineOff();
  ui(`<div class="panel" style="max-width:380px;text-align:center"><h2>Paused</h2><div class="bar" style="justify-content:center;flex-direction:column;align-items:stretch">
    <button class="go" data-act="resume">Resume</button><button data-act="retry">Restart race</button><button data-act="sound">Sound: ${save.sound ? 'on' : 'off'}</button><button data-act="music">Music: ${save.music ? 'on' : 'off'}</button><button data-go="title">Quit to menu</button></div></div>`);
}
function resume() { if (mode !== 'paused') return; mode = 'race'; ui(''); Snd.engineOn(); }

// menu backdrop
let menuStyle = 'orbit', orbitA = 0;
function setMenuScene(cid, carId, style, mods) {
  buildWorld(mods && mods.length ? circVariant(cid, mods) : circDef(cid)); clearDyn();
  menuCar = makeCar(carStats(carId, view.previewPaint)); menuCarId = carId; dyn.add(menuCar); placeOn(menuCar, 0, 0);
  menuStyle = style;
}
function renderMenu(dt) {
  orbitA += dt * (menuStyle === 'garage' ? .5 : .12);
  const f = track.frame(menuStyle === 'garage' ? 0 : 0, F1), r = menuStyle === 'garage' ? 8.5 : 22, h = menuStyle === 'garage' ? 3.2 : 8;
  camera.position.copy(f.pos).addScaledVector(f.right, Math.cos(orbitA) * r).addScaledVector(f.tan, Math.sin(orbitA) * r).addScaledVector(f.up, h);
  if (menuStyle === 'garage') camera.position.addScaledVector(f.right, 0);
  camera.lookAt(tmpV.copy(f.pos).addScaledVector(f.up, menuStyle === 'garage' ? 1 : 2));
  if (menuStyle === 'garage' && innerWidth / innerHeight > 1) { camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * .22, innerWidth, innerHeight); }
  else camera.clearViewOffset();
  camera.fov = innerWidth / innerHeight < .8 ? 78 : 64; camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- events
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
$('#ui').addEventListener('click', async e => {
  Snd.init();
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.lob || b.dataset.lobjoin || b.dataset.lobopen || b.dataset.lobno || b.dataset.lobinv || b.dataset.lobcirc || b.dataset.loblv || b.dataset.lobmod) { lobbyAction(b); return; }
  if (b.dataset.chat) { chatOpen(b.dataset.chat, b.dataset.name); return; }
  if (b.dataset.phrase) { const k = b.dataset.phrase; b.disabled = true; chatSend(() => Online.sendPhrase(chat.with.id, null, k)).then(() => setTimeout(() => { b.disabled = false; }, 800)); return; }
  if (b.dataset.lobphrase) { lobbyPhrase(b.dataset.lobphrase, b); return; }
  if (b.dataset.lobrep) { chat.with = { id: b.dataset.lobrep, name: b.dataset.name }; chat.report = { id: b.dataset.lobrep, name: b.dataset.name, back: 'lobby' }; chat.err = ''; show('chat'); return; }
  if (b.dataset.report) {
    const r = chat.report; if (!r) return; b.disabled = true;
    try { await Online.reportPlayer(r.id, b.dataset.report); chat.report = null; chat.with = null; chat.blocked = null; toast(`Thanks for telling us. ${r.name} is blocked now.`); if (r.back === 'lobby') { await lobbyRefresh(); show('lobby'); } else show('friends'); }
    catch (x) { chat.err = x.message; b.disabled = false; if ($('#cerr')) $('#cerr').textContent = x.message; }
    return;
  }
  if (b.dataset.unblock) { if (!armed(b, 'Tap again to unblock')) return; b.disabled = true; Online.unblock(b.dataset.unblock).then(loadFriends, x => { $('#ferr').textContent = x.message; b.disabled = false; }); return; }
  if (b.dataset.adm) { b.disabled = true; Online.adminResolve(+b.dataset.adm, +b.dataset.days).then(showAdmin, x => { toast(x.message); b.disabled = false; }); return; }
  if (b.dataset.accept) { b.disabled = true; Online.accept(b.dataset.accept).then(loadFriends, x => { $('#ferr').textContent = x.message; b.disabled = false; }); return; }
  if (b.dataset.remove) { if (b.dataset.confirm && !armed(b, 'Tap again to remove')) return; b.disabled = true; Online.remove(b.dataset.remove).then(loadFriends, x => { $('#ferr').textContent = x.message; b.disabled = false; }); return; }
  if (b.dataset.go) { if (b.dataset.go === 'garage') { view.garageSel = save.car; view.gtab = 'cars'; } if (b.dataset.go === 'circuit') view.circuit = save.circuit; show(b.dataset.go); return; }
  if (b.dataset.circ) { view.circuit = b.dataset.circ; save.circuit = b.dataset.circ; persist(); view.level = unlockedLv(view.circuit); show('circuit'); return; }
  if (b.dataset.lv) { view.level = +b.dataset.lv; show('circuit'); return; }
  if (b.dataset.car) { view.garageSel = b.dataset.car; show('garage'); return; }
  if (b.dataset.gtab) { view.gtab = b.dataset.gtab; view.previewItem = null; view.previewPaint = null; show('garage'); return; }
  if (b.dataset.paint) {
    const pt = PAINTS.find(x => x.id === b.dataset.paint);
    if (save.cos.paint.includes(pt.id) || (pt.cup && paintOpen(pt))) { if (!save.cos.paint.includes(pt.id)) save.cos.paint.push(pt.id); save.look.paint = { ...save.look.paint, [view.garageSel]: pt.id }; view.previewPaint = null; persist(); }
    else view.previewPaint = pt.id;
    show('garage'); return;
  }
  if (b.dataset.item) {
    const kind = b.dataset.kind, id = b.dataset.item;
    if (kind === 'horn') Snd.horn(id);
    if (save.cos[kind].includes(id)) { save.look[kind] = id; view.previewItem = null; persist(); } else view.previewItem = id;
    show('garage'); return;
  }
  if (b.dataset.upg) {
    const id = view.garageSel, g = b.dataset.upg, u = upgOf(id), t = u[g];
    if (!save.owned.includes(id) || t >= UPG_MAX || (t === 3 && !hasGold())) return;
    const cost = upgCost(id, t); if (save.points < cost) return;
    save.points -= cost; u[g] = t + 1; save.upg = { ...save.upg, [id]: u }; persist(); Snd.power(); show('garage'); return;
  }
  if (b.dataset.fghost) { const u = b.dataset.fghost; if (fg.pick.has(u)) fg.pick.delete(u); else if (fg.pick.size < MAX_FG) fg.pick.add(u); loadFriendGhosts(fg.key); return; }
  if (b.dataset.mod) { const m = b.dataset.mod; view.mods = view.mods.includes(m) ? view.mods.filter(x => x !== m) : [...view.mods, m]; show('circuit'); return; }
  if (b.dataset.mode) { if (b.dataset.mode === 'cup') { show('cups'); return; } view.mode = b.dataset.mode; view.circuit = save.circuit; show('circuit'); return; }
  if (b.dataset.cup) {
    const run = save.cupRun;
    if (run && run.id !== b.dataset.cup && !armed(b, `Tap again to quit the ${cupDef(run.id).name}`)) return;
    startCupRace(b.dataset.cup); return;
  }
  const a = b.dataset.act;
  if (a === 'start') startRace(view.circuit, view.level, { mode: view.mode, mods: view.mods, ...(view.mode === 'tt' ? ghostOpts(trackKey(view.circuit, view.level, view.mods)) : {}) });
  else if (a === 'retry') { const R = race; if (R) startRace(R.c.id, R.lv.n, { ...R.cfg, ...(R.tt ? ghostOpts(R.key) : {}) }); }
  else if (a === 'next') { const R = race; view.level = R.lv.n + 1; startRace(R.c.id, R.lv.n + 1, R.cfg); }
  else if (a === 'resume') resume();
  else if (a === 'reportopen') { chat.report = { id: chat.with.id, name: chat.with.name, back: 'friends' }; chat.err = ''; show('chat'); }
  else if (a === 'reportcancel') { const back = chat.report && chat.report.back; chat.report = null; chat.err = ''; if (back === 'lobby') { chat.with = null; show('lobby'); } else show('chat'); }
  else if (a === 'block') {
    if (!armed(b, `Tap again to block ${chat.with.name}`)) return;
    b.disabled = true;
    try { await Online.blockPlayer(chat.with.id); toast(`${chat.with.name} is blocked.`); chat.with = null; chat.blocked = null; show('friends'); } catch (x) { chat.err = x.message; $('#cerr').textContent = x.message; b.disabled = false; }
  }
  else if (a === 'setage') {
    const y = +$('#by').value, m = +$('#bm').value;
    if (!y || !m) { $('#cerr').textContent = 'Pick the month and the year you were born.'; return; }
    if (!armed(b, `Tap again: ${MONTHS[m - 1]} ${y}?`)) return;
    b.disabled = true;
    try { await Online.setBirthMonth(y, m); chat.status = await Online.chatStatus(chat.with.id); show('chat'); } catch (x) { chat.err = x.message; $('#cerr').textContent = x.message; b.disabled = false; }
  }
  else if (a === 'mpkeep') ui('');
  else if (a === 'cupnext') { if (save.cupRun) startCupRace(save.cupRun.id); }
  else if (a === 'signin' || a === 'signup') { view.authMode = a === 'signup' ? 'up' : 'in'; show('account'); }
  else if (a === 'authswap') { view.authMode = view.authMode === 'up' ? 'in' : 'up'; show('account'); }
  else if (a === 'signout') { await Online.signOut(); await syncAccount(); show('title'); }
  else if (a === 'delacct') {
    if (!armed(b, 'Tap again to delete forever')) return;
    b.disabled = true;
    try { const uid = Online.user.id; await Online.deleteAccount(); try { localStorage.removeItem(acctKey(uid)); } catch (x) { /* ignore */ } await syncAccount(); show('title'); }
    catch (x) { $('#ferr').textContent = x.message; b.disabled = false; }
  }
  else if (a === 'sound' || a === 'music') { save[a] = !save[a]; persist(); Snd.apply(); b.textContent = (a === 'sound' ? 'Sound: ' : 'Music: ') + (save[a] ? 'on' : 'off'); }
  else if (a === 'buy') { const c = carDef(view.garageSel); if (save.points >= c.price && !save.owned.includes(c.id)) { save.points -= c.price; save.owned.push(c.id); save.car = c.id; persist(); Snd.power(); show('garage'); } }
  else if (a === 'buyitem') {
    const kind = b.dataset.kind, id = b.dataset.id, list = kind === 'paint' ? PAINTS : kind === 'trail' ? TRAILS : HORNS, it = list.find(x => x.id === id);
    if (!it || it.cup || save.cos[kind].includes(id) || save.points < it.price) return;
    save.points -= it.price; save.cos[kind].push(id);
    if (kind === 'paint') save.look.paint = { ...save.look.paint, [view.garageSel]: id }; else save.look[kind] = id;
    view.previewItem = null; view.previewPaint = null; persist(); Snd.power(); show('garage');
  }
  else if (a === 'drive') { save.car = view.garageSel; persist(); show('garage'); }
  else if (a === 'savebest') {
    const R = race, nm = ($('#nm').value || '').trim().slice(0, 12) || 'Racer';
    save.name = nm; save.board.push({ name: nm, score: R.result.total, circuit: R.c.name, level: R.lv.n, car: R.car.name, date: Date.now() });
    save.board.sort((x, y) => y.score - x.score); save.board = save.board.slice(0, 10); persist();
    const rank = save.board.findIndex(x => x.date && x.score === R.result.total && x.name === nm) + 1;
    $('#lb-entry').innerHTML = `<b>Saved! You are #${rank} on the leaderboard.</b>`;
  }
});
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Enter' && e.target.id === 'nm') { const b = document.querySelector('[data-act=savebest]'); if (b) b.click(); } return; }
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { steer(-1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { steer(1); e.preventDefault(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { input.brake = true; e.preventDefault(); }
  else if (k === 'h' || k === 'H') honk();
  else if (k === 'p' || k === 'P' || k === 'Escape') { mode === 'paused' ? resume() : pauseGame(); }
  else if ((k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') && mode === 'race') { e.preventDefault(); pushToPass(); }
});
addEventListener('keyup', e => { const k = e.key; if (k === 'ArrowDown' || k === 's' || k === 'S') input.brake = false; });
$('#view').addEventListener('pointerdown', e => { if (mode !== 'race') return; steer(e.clientX < innerWidth / 2 ? -1 : 1); });
const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); on(); }); if (off) for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, off); };
hold('#tt', () => pushToPass()); hold('#horn', () => honk()); hold('#tl', () => steer(-1)); hold('#tr', () => steer(1)); hold('#tb', () => { input.brake = true; }, () => { input.brake = false; });
$('#pause').addEventListener('click', () => pauseGame());
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
addEventListener('blur', () => { input.brake = false; });

// ---------------------------------------------------------------- loop
let last = performance.now(), running = true;
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  step(dt, now / 1000);
}
function step(dt, t, draw = true) {
  hornCd = Math.max(0, hornCd - dt);
  updateTrail(mode === 'race' ? dt : 0, race && mode === 'race' ? race : null);
  if (race && mode === 'race') { update(dt); renderRace(dt, t); camera.clearViewOffset(); }
  else if (race && mode === 'paused') renderRace(0, t);
  else renderMenu(dt);
  if (sky) sky.position.copy(camera.position);
  if (snowFx) { // falling snow in a box that travels with the camera
    const a = snowFx.geometry.attributes.position.array, c = camera.position;
    for (let i = 0; i < a.length; i += 3) {
      a[i + 1] -= dt * (7 + (i % 7)); a[i] += dt * 1.5;
      for (let k = 0; k < 3; k++) { const o = (k === 1 ? 20 : 0); let v = a[i + k] - c.getComponent(k) - o; if (v < -80) a[i + k] += 160; else if (v > 80) a[i + k] -= 160; }
    }
    snowFx.geometry.attributes.position.needsUpdate = true;
  }
  if (rainFx) {
    const a = rainFx.geometry.attributes.position.array, c = camera.position;
    for (let i = 0; i < a.length; i += 6) {
      a[i + 1] -= dt * 55; a[i + 4] -= dt * 55; a[i] += dt * 8; a[i + 3] += dt * 8;
      for (let k = 0; k < 3; k++) { const o = k === 1 ? 10 : 0, v = a[i + k] - c.getComponent(k) - o, sp = k === 1 ? 60 : 120; let sh = 0; if (v < -sp / 2) sh = sp; else if (v > sp / 2) sh = -sp; if (sh) { a[i + k] += sh; a[i + 3 + k] += sh; } }
    }
    rainFx.geometry.attributes.position.needsUpdate = true;
  }
  if (draw) renderer.render(scene, camera);
}
show('title');
$('#loading').remove();
if (Online.enabled) {
  Online.onChange(u => { if (!u) { lobbyClose(); lob.list = null; } if (!u && saveKey !== SAVE_KEY) { useSave(SAVE_KEY, readLocal(SAVE_KEY)); if (mode === 'menu') show('title'); } });
  Online.init().then(async u => { if (u) { await syncAccount(); } if (mode === 'menu' && view.screen === 'title') show('title'); });
}
requestAnimationFrame(frame);

// test hooks (harmless for players)
window.__tl = { genRows, checkFair, lapRows, encodeGhost, decodeGhost, mkRng, ttTargets, loadGhosts, get track() { return track; }, LV, CARS, CIRCUITS, buildTrack, get race() { return race; }, get mode() { return mode; }, startRace, steer, show,
  stop() { running = false; }, step(dt, n = 1, draw = false) { for (let i = 0; i < n; i++) step(dt, performance.now() / 1000, draw && i === n - 1); }, save: () => save, input };
})();
