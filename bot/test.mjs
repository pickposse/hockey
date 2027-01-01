// Runs the whole updater against a made-up NHL feed and an in-memory database: node bot/test.mjs
import assert from 'node:assert/strict';
import { TEAMS, addDays, scoreEntry, seasonTable, weekOf, weekTable } from '../logic.js';
import { run } from './run.mjs';
const T = Object.keys(TEAMS), H = 36e5, store = {}, pins = [];
let now = Date.parse('2027-01-01T15:00:00Z');
const games = [];
for (let d = 0; d < 21; d++) for (let i = 0; i < [3, 9, 3, 10, 5, 12, 5][d % 7]; i++) {
  const date = addDays('2027-01-04', d);
  games.push({ id: 2026020600 + games.length, gameType: 2, date, startTimeUTC: new Date(Date.parse(date + 'T00:00:00Z') + (24 + i % 3) * H).toISOString(), a: T[(i * 2 + d * 5) % 32], h: T[(i * 2 + d * 5 + 1) % 32] });
}
const view = g => { const t = Date.parse(g.startTimeUTC), st = g.state || (t > now ? 'FUT' : t + 3 * H > now ? 'LIVE' : 'OFF'), s = st === 'FUT' ? {} : { score: 2 }, w = g.id % 2;
  return { id: g.id, gameType: 2, gameDate: g.date, startTimeUTC: g.startTimeUTC, gameState: st, gameScheduleState: g.sched || 'OK', awayTeam: { abbrev: g.a, ...s, ...(st === 'OFF' ? { score: w ? 4 : 1 } : {}) }, homeTeam: { abbrev: g.h, ...s }, gameOutcome: { lastPeriodType: 'REG' } }; };
const get = async p => {
  let m;
  if (m = p.match(/^schedule\/(.+)/)) return { gameWeek: [0, 1, 2, 3, 4, 5, 6].map(i => { const date = addDays(m[1], i); return { date, games: games.filter(g => g.date === date).map(view) }; }) };
  if (p === 'standings/now') return { standings: T.map((k, i) => ({ teamAbbrev: { default: k }, gamesPlayed: 40, wins: 20 + i % 7, losses: 15, otLosses: 5, pointPctg: .4 + i / 100, points: 45, goalFor: 120, goalAgainst: 118, l10Wins: 5, l10Losses: 4, l10OtLosses: 1, streakCode: 'W', streakCount: 2, divisionName: 'X', divisionSequence: 1, homeWins: 9, roadWins: 8 })) };
  if (m = p.match(/^club-schedule-season\/(\w+)\/20262027/)) return { games: games.filter(g => [g.a, g.h].includes(m[1])).map(view) };
  throw new Error('unexpected ' + p);
};
const db = { get: async p => store[p] ? structuredClone(store[p]) : null, list: async p => Object.fromEntries(Object.keys(store).filter(k => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(k => [k.slice(p.length + 1), structuredClone(store[k])])), set: async (p, v) => { assert(!JSON.stringify(v, (k, x) => x === undefined ? '!!undefined' : x).includes('!!undefined'), 'undefined in ' + p); store[p] = structuredClone(v); }, update: async (p, v) => { Object.assign(store[p], structuredClone(v)); }, del: async p => { delete store[p]; } };
const go = () => run({ db, get, now, setPin: async (u, p) => pins.push([u, p]), emails: async () => ({ x: { e: 'x@example.com', ok: true } }), log() {} });

assert.equal(weekOf(Date.parse('2027-01-11T04:30:00Z')), '2027-01-04'); // Sunday night in New York
assert.equal(await go(), 'not set up');
store['config/pool'] = { admins: ['x'], rules: { games: 12, best: 3, bonus: 1, drop: 2 }, firstWeek: '2027-01-04', practice: ['2027-01-04'] };
store['config/private'] = { code: 'ABC' };
store['resets/y'] = { pin: '123456' };
await go();
assert.deepEqual(pins, [['y', '123456']]); assert(!store['resets/y']);
assert.deepEqual(store['config/private'], { code: 'ABC', emails: { x: { e: 'x@example.com', ok: true } } });
const W = structuredClone(store['weeks/2027-01-04']);
assert.equal(W.slate.length, 12); assert.equal(W.practice, true); assert(!store['weeks/2027-01-11']);
assert(W.starts.every((t, i) => !i || t >= W.starts[i - 1])); assert.equal(W.tie, W.slate[11]);
assert(new Set(W.slate.map(i => games.find(g => g.id == i).date)).size === 7, 'uses every day');
assert(store['teams/current'].m[W.slate[0]]);

const all = side => ({ p: Object.fromEntries(W.slate.map(i => [i, side])), b: W.slate.slice(0, 3), g: 5 });
store['weeks/2027-01-04/entries/x'] = all('a'); store['weeks/2027-01-04/entries/y'] = all('h');
now = W.starts[3] + 1000; await go();
let R = store['results/2027-01-04'];
const begun = W.starts.filter(t => t <= now).length;
assert.equal(Object.keys(R.players.x.p).length, begun, 'only started games are revealed'); assert.equal(R.players.x.g, null); assert.equal(R.players.x.n, 12);

games.find(g => g.id == W.slate[10]).sched = 'PPD';                       // postponed
const mv = games.find(g => g.id == W.slate[11]); mv.startTimeUTC = new Date(W.starts[11] + 2 * H).toISOString(); // moved later
await go(); assert.equal(store['weeks/2027-01-04'].starts[11], W.starts[11] + 2 * H, 'follows a new start time');
now = Date.parse('2027-01-08T12:00:00Z'); await go(); assert(store['weeks/2027-01-11'], 'next week opens Thursday');
for (const n of [16, 8]) { store['weeks/2027-01-11'].rebuild = true; store['weeks/2027-01-11'].rules.games = n; await go(); assert.equal(store['weeks/2027-01-11'].slate.length, n); }
now = Date.parse('2027-01-11T12:00:00Z'); await go(); R = store['results/2027-01-04'];
const P = { x: { name: 'X', active: true }, y: { name: 'Y', active: true }, z: { name: 'Z', active: true } }, k = store['weeks/2027-01-04'], t = weekTable(k, R, P);
assert(t.done); assert.equal(R.games[W.slate[10]].st, 'void');
const [x, y] = [scoreEntry(k, R, R.players.x), scoreEntry(k, R, R.players.y)];
assert.equal(x.right + y.right, 11); assert.equal(x.pts + y.pts, 14);
assert.equal(t.rows.at(-1).uid, 'z');
assert.equal(seasonTable([k], { [k.id]: R }, P, 2).done.length, 0, 'practice does not count');
assert.equal(seasonTable([{ ...k, practice: false }], { [k.id]: R }, P, 2).rows[0].pts, Math.max(x.pts, y.pts));
now = Date.parse('2027-01-14T12:00:00Z'); await go(); assert(store['results/2027-01-04'].closed);
console.log('All checks passed');
