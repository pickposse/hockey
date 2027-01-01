// Shared by the website and the score updater, so both always agree on the scoring.
export const TEAMS = Object.fromEntries(`ANA|Anaheim|Ducks|#a83c0c
BOS|Boston|Bruins|#8a6400
BUF|Buffalo|Sabres|#003087
CAR|Carolina|Hurricanes|#b01020
CBJ|Columbus|Blue Jackets|#0b2a5b
CGY|Calgary|Flames|#ad1228
CHI|Chicago|Blackhawks|#a8112a
COL|Colorado|Avalanche|#6f263d
DAL|Dallas|Stars|#006341
DET|Detroit|Red Wings|#b5121b
EDM|Edmonton|Oilers|#0b2f66
FLA|Florida|Panthers|#a6192e
LAK|Los Angeles|Kings|#3c4247
MIN|Minnesota|Wild|#154734
MTL|Montreal|Canadiens|#9d1b2b
NJD|New Jersey|Devils|#b0101f
NSH|Nashville|Predators|#7a5800
NYI|NY Islanders|Islanders|#00539b
NYR|NY Rangers|Rangers|#0038a8
OTT|Ottawa|Senators|#a4142a
PHI|Philadelphia|Flyers|#b83c08
PIT|Pittsburgh|Penguins|#2b2b2b
SEA|Seattle|Kraken|#0b3a50
SJS|San Jose|Sharks|#00626b
STL|St. Louis|Blues|#002f87
TBL|Tampa Bay|Lightning|#00338d
TOR|Toronto|Maple Leafs|#0a2a6b
UTA|Utah|Mammoth|#2a5570
VAN|Vancouver|Canucks|#00205b
VGK|Vegas|Golden Knights|#6b5a35
WPG|Winnipeg|Jets|#0a2350
WSH|Washington|Capitals|#9f1126`.split('\n').map(l => { const [k, city, nick, color] = l.split('|'); return [k, { city, nick, color }]; }));

export const DEFAULT_RULES = { games: 12, best: 3, bonus: 1, drop: 2 };
export const MAX_GAMES = 16; // firestore.rules checks this many; change both together
export const DAY = 864e5;

export const team = k => TEAMS[k] || { city: k, nick: '', color: '#444' };
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// Weeks are named by their Monday, in Eastern time, such as 2027-01-04.
export function weekOf(ms) {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms).split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  return iso(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY);
}
export const iso = t => new Date(t).toISOString().slice(0, 10);
export const addDays = (id, n) => iso(Date.parse(id + 'T00:00:00Z') + n * DAY);

export const emptyEntry = () => ({ p: {}, b: [], g: null });
// Drops anything for games no longer on the list (after a swap).
export function cleanEntry(week, e) {
  const p = {};
  for (const id of week.slate) if (e?.p?.[id]) p[id] = e.p[id];
  return { p, b: (e?.b || []).filter(id => p[id]), g: e?.g ?? null };
}

// Puts a set of games in time order and fills in the fields the database rules read.
export function arrange(games) {
  const slate = Object.keys(games).sort((a, b) => games[a].t - games[b].t || (a < b ? -1 : 1));
  const tie = slate.at(-1);
  return { games, slate, starts: slate.map(id => games[id].t), tie, tieStart: games[tie].t };
}

// What everyone may see: scores, plus each pick once its game has started.
export function buildResults(week, entries, live, now) {
  const games = {}, players = {};
  for (const id of week.slate) games[id] = live[id] || { st: 'void' };
  for (const [uid, raw] of Object.entries(entries)) {
    const e = cleanEntry(week, raw), r = { p: {}, b: [], g: null, n: Object.keys(e.p).length };
    for (const id of week.slate) if (week.games[id].t <= now && e.p[id]) { r.p[id] = e.p[id]; if (e.b.includes(id)) r.b.push(id); }
    if (week.tieStart <= now) r.g = e.g;
    players[uid] = r;
  }
  return { games, players };
}

// The result of one game, with any commissioner correction applied.
export function outcome(week, res, id) {
  const f = week.fix?.[id];
  if (f === 'void') return { st: 'void' };
  const g = res?.games?.[id] || { st: 'fut' };
  if (Array.isArray(f)) return { ...g, st: 'final', a: f[0], h: f[1] };
  return g;
}
export const winner = o => o.st !== 'final' ? null : o.a > o.h ? 'a' : 'h';
export const isDone = (week, res) => week.slate.every(id => ['final', 'void'].includes(outcome(week, res, id).st));

export function scoreEntry(week, res, r) {
  let pts = 0, right = 0;
  for (const id of week.slate) {
    const w = winner(outcome(week, res, id));
    if (w && r?.p?.[id] === w) { right++; pts += 1 + (r.b.includes(id) ? week.rules.bonus : 0); }
  }
  return { pts, right };
}

export function weekTable(week, res, players) {
  const t = outcome(week, res, week.tie), total = t.st === 'final' ? t.a + t.h : null, done = isDone(week, res);
  const rows = Object.entries(players).filter(([, p]) => p.active !== false).map(([uid, p]) => {
    const r = res?.players?.[uid] || { p: {}, b: [], g: null, n: 0 };
    return { uid, name: p.name, r, ...scoreEntry(week, res, r), off: !done || total === null ? 0 : r.g === null ? 99 : Math.abs(r.g - total) };
  }).sort((a, b) => b.pts - a.pts || a.off - b.off || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { const q = rows[i - 1]; r.rank = q && q.pts === r.pts && q.off === r.off ? q.rank : i + 1; });
  return { rows, done, total, winners: done && rows[0]?.pts > 0 ? rows.filter(r => r.rank === 1) : [] };
}

export function seasonTable(weeks, results, players, drop) {
  const done = weeks.filter(w => !w.practice && isDone(w, results[w.id])).map(w => ({ week: w, table: weekTable(w, results[w.id], players) }));
  const d = Math.max(0, Math.min(drop, done.length - 1));
  const rows = Object.entries(players).filter(([, p]) => p.active !== false).map(([uid, p]) => {
    const pts = done.map(x => x.table.rows.find(r => r.uid === uid)?.pts || 0), low = [...pts].sort((a, b) => a - b).slice(0, d), sum = a => a.reduce((x, y) => x + y, 0);
    return { uid, name: p.name, low, pts: sum(pts) - sum(low), wins: done.filter(x => x.table.winners.some(r => r.uid === uid)).length };
  }).sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { const q = rows[i - 1]; r.rank = q && q.pts === r.pts && q.wins === r.wins ? q.rank : i + 1; });
  return { rows, done, dropped: d };
}

// Chooses the week's games: closest matchups in the standings, spread over the days,
// with no team twice unless there aren't enough games.
export function pickSlate(games, strength, count) {
  const days = {}, used = {}, out = [];
  for (const g of games) (days[weekdayET(g.t)] ??= []).push(g);
  const gap = g => Math.abs((strength[g.a] ?? .5) - (strength[g.h] ?? .5));
  for (const d in days) days[d].sort((x, y) => gap(x) - gap(y) || (x.id < y.id ? -1 : 1));
  const order = Object.keys(days).sort();
  for (let limit = 1; limit <= 7 && out.length < count; limit++) {
    for (let added = true; added && out.length < count;) {
      added = false;
      for (const d of order) {
        if (out.length >= count) break;
        const i = days[d].findIndex(g => (used[g.a] || 0) < limit && (used[g.h] || 0) < limit);
        if (i < 0) continue;
        const [g] = days[d].splice(i, 1);
        used[g.a] = (used[g.a] || 0) + 1; used[g.h] = (used[g.h] || 0) + 1; out.push(g); added = true;
      }
    }
  }
  return out;
}
const weekdayET = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(ms);
