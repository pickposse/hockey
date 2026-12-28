// Reads the free feed behind nhl.com. It is undocumented, so every field is checked.
const BASE = 'https://api-web.nhle.com/v1/';
export async function feed(path, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(BASE + path, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'hockey-pool' } });
      if (!r.ok) throw new Error(`NHL feed answered ${r.status} for ${path}`);
      return await r.json();
    } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 2000 * i)); }
  }
}
const FINAL = ['FINAL', 'OFF'], LIVE = ['LIVE', 'CRIT', 'OVER'];

// Every regular-season game from Monday to Sunday: { id: {a, h, t, date, live} }
export async function weekGames(get, weekId) {
  const j = await get('schedule/' + weekId);
  if (!Array.isArray(j.gameWeek)) throw new Error('The NHL schedule format changed: no gameWeek list');
  const out = {};
  for (const d of j.gameWeek) for (const g of d.games || []) {
    if (g.gameType !== 2) continue;
    const a = g.awayTeam?.abbrev, h = g.homeTeam?.abbrev, t = Date.parse(g.startTimeUTC);
    if (!a || !h || !t) throw new Error(`The NHL schedule format changed: game ${g.id} is missing teams or a time`);
    const off = g.gameScheduleState && !['OK', 'TBD'].includes(g.gameScheduleState);
    let live = { st: 'fut' };
    if (off) live = { st: 'void' };
    else if (FINAL.includes(g.gameState) || LIVE.includes(g.gameState)) {
      const s = [g.awayTeam.score, g.homeTeam.score], fin = FINAL.includes(g.gameState);
      // A finished game always has a winner; until the feed shows one, it is still live.
      live = { st: fin && s.every(Number.isInteger) && s[0] !== s[1] ? 'final' : 'live', a: s[0] ?? 0, h: s[1] ?? 0 };
      const p = g.gameOutcome?.lastPeriodType;
      if (live.st === 'final' && (p === 'OT' || p === 'SO')) live.x = p;
    }
    out[g.id] = { a, h, t, date: d.date, live };
  }
  return out;
}

const text = v => typeof v === 'object' && v ? v.default : v;
const rec = (o, p) => `${o[p + 'Wins'] ?? 0}-${o[p + 'Losses'] ?? 0}-${o[p + 'OtLosses'] ?? 0}`;
export async function standings(get) {
  const j = await get('standings/now'), out = {};
  for (const s of j.standings || []) {
    const gp = s.gamesPlayed || 0;
    out[text(s.teamAbbrev)] = {
      gp, rec: `${s.wins ?? 0}-${s.losses ?? 0}-${s.otLosses ?? 0}`, pct: s.pointPctg ?? .5, pts: s.points ?? 0,
      div: s.divisionName || '', place: s.divisionSequence || 0, l10: rec(s, 'l10'), l10w: s.l10Wins ?? 0,
      streak: s.streakCode ? `${s.streakCode}${s.streakCount}` : '', home: rec(s, 'home'), road: rec(s, 'road'),
      gf: gp ? +(s.goalFor / gp).toFixed(1) : 0, ga: gp ? +(s.goalAgainst / gp).toFixed(1) : 0
    };
  }
  if (Object.keys(out).length < 30) throw new Error('The NHL standings came back incomplete');
  return out;
}

// One team's season, newest last: [{id, date, a, h, as, hs, done}]
export async function teamSeason(get, abbr, season) {
  const j = await get(`club-schedule-season/${abbr}/${season}`);
  return (j.games || []).filter(g => g.gameType === 2).map(g => ({
    id: String(g.id), date: g.gameDate, a: g.awayTeam?.abbrev, h: g.homeTeam?.abbrev, as: g.awayTeam?.score, hs: g.homeTeam?.score,
    done: FINAL.includes(g.gameState) && Number.isInteger(g.awayTeam?.score)
  }));
}
