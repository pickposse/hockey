// Sample season used until Firebase is connected. Nothing here is real.
import { DEFAULT_RULES, DAY, TEAMS, addDays, arrange, buildResults, emptyEntry, pickSlate } from './logic.js';
const KEY = 'hockey-pool-preview-2', NAMES = ['You', 'Marcus', 'Jen', 'Tony', 'Dale', 'Steph', 'Ray', 'Kim', 'Luis', 'Beth'];
const h = (...a) => { let x = 2166136261; for (const c of a.join('|')) x = Math.imul(x ^ c.charCodeAt(0), 16777619); x ^= x >>> 15; x = Math.imul(x, 2246822507); x ^= x >>> 13; x = Math.imul(x, 3266489909); return ((x ^ x >>> 16) >>> 0) / 4294967296; };
const T = Object.keys(TEAMS), str = k => .42 + h('s', k) * .24, FIRST = '2027-01-11', LAST = '2027-04-05';
const midnight = (id, d) => Date.parse(addDays(id, d) + 'T05:00:00Z') - (addDays(id, d) >= '2027-03-14' ? 36e5 : 0);

function schedule(id) {
  const out = {}, days = id === '2027-02-01' ? 3 : id === LAST ? 6 : 7;
  for (let d = 0; d < days; d++) {
    const o = [...T].sort((a, b) => h(id, d, a) - h(id, d, b)), n = [4, 9, 3, 10, 5, 12, 5][d];
    for (let i = 0; i < n; i++) out[`${id}-${d}-${i}`] = { a: o[2 * i], h: o[2 * i + 1], t: midnight(id, d) + (d > 4 ? [13, 15.5, 19][i % 3] : [19, 19.5, 20, 22][i % 4]) * 36e5 };
  }
  return out;
}
function final(gid, g) {
  const home = h(gid, 'r') < .54 + (str(g.h) - str(g.a)), l = Math.floor(h(gid, 'l') * 4.4), x = h(gid, 'x') < .22, w = l + (x ? 1 : 1 + Math.floor(h(gid, 'm') * 3));
  return { st: 'final', a: home ? l : w, h: home ? w : l, ...(x ? { x: h(gid, 'so') < .4 ? 'SO' : 'OT' } : {}) };
}
const live = (gid, g, now) => g.t > now ? { st: 'fut' } : g.t + 3 * 36e5 > now ? { st: 'live', a: 1, h: 1 } : final(gid, g);
function auto(w, uid) {
  const p = {}; for (const id of w.slate) { const g = w.games[id], b = str(g.h) + .03 > str(g.a) ? 'h' : 'a'; p[id] = h(id, uid) < .55 + h('k', uid) * .2 ? b : b === 'h' ? 'a' : 'h'; }
  return { p, b: [...w.slate].sort((a, b) => h(a, uid, 'b') - h(b, uid, 'b')).slice(0, w.rules.best), g: 3 + Math.floor(h(w.id, uid, 'g') * 6) };
}
function makeWeek(id, rules) {
  const all = schedule(id), list = Object.entries(all).map(([k, g]) => ({ id: k, ...g })), days = new Set(list.map(g => g.id.slice(11, 12))).size;
  const ids = pickSlate(list, Object.fromEntries(T.map(k => [k, str(k)])), days <= 3 ? 8 : rules.games).map(g => g.id), games = {}, extra = {};
  for (const k in all) (ids.includes(k) ? games : extra)[k] = all[k];
  return { ...arrange(games), id, extra, rules: { games: rules.games, best: rules.best, bonus: rules.bonus }, practice: false, fix: {} };
}
function teamFacts(now) {
  const t = {}, div = {};
  for (const k of T) {
    const gp = Math.round(56 + h('g', k) * 3), w = Math.round(gp * (str(k) - .04)), o = Math.round(gp * .1), l10w = 3 + Math.round(h('l', k) * 4), hw = Math.round(w * .55), n = 1 + Math.floor(h('n', k) * 4), won = h('w', k) < str(k);
    t[k] = { gp, rec: `${w}-${gp - w - o}-${o}`, pct: str(k), pts: 2 * w + o, div: '', place: 0, l10: `${l10w}-${9 - l10w}-1`, l10w, streak: (won ? 'W' : 'L') + n, home: `${hw}-${28 - hw - 3}-3`, road: `${w - hw}-${gp - 28 - w + hw - o + 3}-${o - 3}`, gf: +(2.6 + str(k) * 1.1).toFixed(1), ga: +(3.7 - str(k) * 1.1).toFixed(1),
      last: [0, 1, 2, 3, 4].map(i => { const w = i < n ? won : i === n ? !won : h('f', k, i) < .5, l = Math.floor(h('q', k, i) * 4), m = l + 1 + Math.floor(h('z', k, i) * 2); return { o: T[Math.floor(h('o', k, i) * 32)] === k ? 'BOS' : T[Math.floor(h('o', k, i) * 32)], home: h('y', k, i) < .5, w, s: w ? `${m}-${l}` : `${l}-${m}` }; }) };
  }
  T.forEach((k, i) => (div[['Atlantic', 'Metropolitan', 'Central', 'Pacific'][i % 4]] ??= []).push(k));
  for (const d in div) div[d].sort((a, b) => t[b].pts - t[a].pts).forEach((k, i) => { t[k].div = d; t[k].place = i + 1; });
  return { at: now, t };
}
const meet = (gid, g) => ({ ta: h(gid, 'ta') < .2, th: h(gid, 'th') < .2, met: h(gid, 'met') < .5 ? [{ a: g.h, h: g.a, as: 2, hs: 4, date: '2026-11-17' }] : [] });

let S, changed, D;
const fresh = () => ({ now: midnight('2027-02-15', 0) + 9 * 36e5, in: true, name: 'You', code: 'PUCK27', pool: { name: 'Hockey pool', admins: ['u0'], rules: { ...DEFAULT_RULES }, practice: [], firstWeek: FIRST, note: 'Week 6 is open. Dale, get your picks in!' }, weeks: {}, entries: {}, ideas: {
  i1: { t: 'Upset of the week: one game where picking the underdog is worth 2', uid: 'u3', at: 1, v: { u3: true, u1: true, u5: true, u8: true, u9: true } }, i2: { t: 'Head-to-head matchups each week, with a separate record', uid: 'u2', at: 2, v: { u2: true, u4: true, u6: true } }, i3: { t: 'Track the longest winning streak', uid: 'u6', at: 3, v: { u6: true } } }, off: {} });
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} };
function sync() {
  for (let id = FIRST; id <= LAST && D.now >= midnight(id, 0) - 4 * DAY; id = addDays(id, 7)) D.weeks[id] ??= makeWeek(id, D.pool.rules);
  D.chat ??= [['u1', 'Detroit again? Bold.', 50], ['u2', 'They have won 6 of 10, leave me alone', 47], ['u4', 'Picks are coming, I swear', 12]].map(([uid, t, m], i) => ({ id: 'c' + i, uid, t, at: D.now - m * 6e4 }));
  Object.assign(S, { chat: D.chat, pool: D.pool, weeks: D.weeks, ideas: D.ideas, bot: D.now, loaded: true, clock: D.now, user: D.in ? { uid: 'u0', email: D.email || 'you@example.com', confirmed: true } : null, stage: D.in ? 'in' : 'out', results: {}, entries: {} });
  S.players = Object.fromEntries(NAMES.map((n, i) => ['u' + i, { name: i ? n : D.name, active: !D.off['u' + i] }]));
  S.teams = teamFacts(D.now); S.teams.m = {};
  for (const [id, w] of Object.entries(D.weeks)) {
    const es = Object.fromEntries(NAMES.map((_, i) => ['u' + i, stored(id, 'u' + i)]));
    S.results[id] = buildResults(w, es, Object.fromEntries(w.slate.map(g => [g, live(g, w.games[g], D.now)])), D.now);
    S.entries[id + '/u0'] = es.u0;
    for (const g of w.slate) S.teams.m[g] = meet(g, w.games[g]);
  }
  keep(); changed();
}
function stored(id, uid) {
  const e = D.entries[id + '/' + uid]; if (e) return e;
  if (uid === 'u0' && id >= '2027-02-15') { if (id > '2027-02-15') return emptyEntry(); const s = D.weeks[id].slate; return { p: { [s[0]]: 'h', [s[1]]: 'a', [s[3]]: 'h' }, b: [s[1]], g: null }; }
  return uid === 'u4' && id === '2027-02-15' ? emptyEntry() : auto(D.weeks[id], uid);
}
const ok = f => async (...a) => { const r = f(...a); sync(); return r; };
export const explain = e => e.message;
export const backend = {
  preview: true,
  start(state, cb) { S = state; changed = cb; try { D = JSON.parse(localStorage.getItem(KEY)); } catch {} if (!D?.weeks) D = fresh(); sync(); },
  now: () => D.now,
  skip: ok(() => { D.now += DAY; }), week: ok(() => { let id = Object.keys(D.weeks).sort().find(i => D.weeks[i].starts.at(-1) + 4 * 36e5 > D.now); if (id) D.now = D.weeks[id].starts.at(-1) + 5 * 36e5; }), reset: ok(() => { D = fresh(); }),
  signIn: ok(() => { D.in = true; }), signOut: ok(() => { D.in = false; }), join: ok(v => { D.in = true; D.name = v.name; D.email = v.email; }), setup: ok(() => {}),
  forgot: async () => {}, addEmail: async () => {}, changePin: async () => {},
  saveEntry: ok((w, uid, e) => { D.entries[w + '/' + uid] = structuredClone(e); }), getEntry: async (w, uid) => structuredClone(stored(w, uid)),
  entries: async w => Object.fromEntries(NAMES.map((_, i) => ['u' + i, stored(w, 'u' + i)])),
  savePool: ok(v => { Object.assign(D.pool, v); }), saveWeek: ok((w, v) => { if (v.rebuild) D.weeks[w] = makeWeek(w, D.pool.rules); else for (const k in v) k.startsWith('fix.') ? D.weeks[w].fix[k.slice(4)] = v[k] : D.weeks[w][k] = v[k]; }),
  confirm: async () => {}, getPrivate: async () => ({ code: D.code, emails: Object.fromEntries(NAMES.slice(1).map((n, i) => ['u' + (i + 1), { e: n.toLowerCase() + '@example.com', ok: i !== 3 }])) }), setCode: ok(c => { D.code = c; }), setActive: ok((u, a) => { D.off[u] = !a; }), resetPin: async () => {},
  say: ok(t => { D.chat.push({ id: 'c' + Date.now(), uid: 'u0', t, at: D.now }); }), unsay: ok(id => { D.chat = D.chat.filter(x => x.id !== id); }),
  addIdea: ok(t => { D.ideas['i' + Date.now()] = { t, uid: 'u0', at: Date.now(), v: { u0: true } }; }), vote: ok((i, y) => { if (y) D.ideas[i].v.u0 = true; else delete D.ideas[i].v.u0; }), delIdea: ok(i => { delete D.ideas[i]; })
};
