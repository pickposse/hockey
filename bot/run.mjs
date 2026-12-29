// The whole job, separated from Firebase and the network so it can be tested.
import { DEFAULT_RULES, MAX_GAMES, addDays, arrange, buildResults, pickSlate, weekOf } from '../logic.js';
import { standings, teamSeason, weekGames } from './nhl.mjs';

const HOUR = 36e5, same = (a, b) => JSON.stringify(sort(a)) === JSON.stringify(sort(b));
const sort = v => Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : v;
const plain = g => ({ a: g.a, h: g.h, t: g.t });
const seasonOf = id => { const y = +id.slice(0, 4), s = +id.slice(5, 7) >= 8 ? y : y - 1; return `${s}${s + 1}`; };

export async function run({ db, setPin, emails, get, now = Date.now(), log = console.log }) {
  const pool = await db.get('config/pool');
  if (!pool) { log('The pool is not set up yet. Open the website and create it, then run this again.'); return 'not set up'; }
  for (const [uid, r] of Object.entries(await db.list('resets'))) {
    try { await setPin(uid, r.pin); log('Reset one password'); } catch (e) { log('Could not reset a password: ' + e.message); }
    await db.del('resets/' + uid);
  }

  // Keep the commissioner's private email list matched to the real sign-in emails.
  if (emails) try {
    const list = await emails(), old = await db.get('config/private');
    if (old && !same(list, old.emails || {})) { await db.update('config/private', { emails: list }); log('Updated the email list'); }
  } catch (e) { log('Could not update the email list: ' + e.message); }

  const rules = { ...DEFAULT_RULES, ...pool.rules }, weeks = await db.list('weeks'), cur = weekOf(now), next = addDays(cur, 7);
  const teams = await db.get('teams/current');
  let stats = teams?.t, fresh = false;
  if (!stats || now - teams.at > 6 * HOUR) { const s = await standings(get); stats = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...stats?.[k], ...v }])); fresh = true; }
  const strength = Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, v.pct]));

  // 1. Make the game list for this week and, from Thursday on, for next week.
  const want = [], first = pool.firstWeek || cur;
  if (cur >= first) want.push(cur);
  if (next >= first && (next === first || now >= Date.parse(addDays(cur, 3) + 'T10:00:00Z'))) want.push(next);
  if (first > next && Date.parse(first) - now < 10 * 24 * HOUR) want.push(first);
  let changed = false;
  for (const id of want) {
    const old = weeks[id];
    if (old && !(old.rebuild && old.starts[0] > now)) { if (old.rebuild) { await db.update('weeks/' + id, { rebuild: false }); old.rebuild = false; } continue; }
    const all = await weekGames(get, id), open = Object.entries(all).filter(([, g]) => g.t > now + HOUR && g.live.st === 'fut').map(([gid, g]) => ({ id: gid, ...g }));
    if (open.length < 3) { log(`No game list for ${id}: only ${open.length} games to choose from`); continue; }
    const r = old?.rules || { games: rules.games, best: rules.best, bonus: rules.bonus }, days = new Set(open.map(g => g.date)).size;
    const count = Math.min(MAX_GAMES, r.games, days <= 3 ? 8 : MAX_GAMES, open.length);
    const chosen = pickSlate(open, strength, count).map(g => g.id), games = {}, extra = {};
    for (const g of open) (chosen.includes(g.id) ? games : extra)[g.id] = plain(g);
    const w = { ...arrange(games), id, extra, rules: { ...r, best: Math.min(r.best, count) }, practice: old?.practice ?? (pool.practice || []).includes(id), fix: {}, rebuild: false };
    await db.set('weeks/' + id, w); weeks[id] = w; changed = true;
    log(`Made the list for ${id}: ${chosen.length} games`);
  }

  // 2. Scores, and picks for games that have started.
  for (const [id, w] of Object.entries(weeks)) {
    const old = await db.get('results/' + id);
    if (id < addDays(cur, -21) || old?.closed) continue;
    const all = await weekGames(get, id), moved = {};
    for (const gid of w.slate) { const g = all[gid]; if (g && g.t !== w.games[gid].t && w.games[gid].t > now && g.t > now) moved[gid] = { ...w.games[gid], t: g.t }; }
    if (Object.keys(moved).length) {
      const a = arrange({ ...w.games, ...moved }); Object.assign(w, a);
      await db.update('weeks/' + id, a); log(`Updated ${Object.keys(moved).length} start times`);
    }
    const live = Object.fromEntries(w.slate.map(gid => [gid, all[gid]?.live || { st: 'void' }]));
    const res = buildResults(w, await db.list(`weeks/${id}/entries`), live, now);
    // Close the week two days after it ends, which leaves time for late score corrections.
    res.closed = now > Date.parse(addDays(id, 9)) && Object.values(live).every(g => g.st === 'final' || g.st === 'void');
    const { at, ...before } = old || {};
    if (!same(res, before)) { await db.set('results/' + id, { ...res, at: now }); log(`Updated results for ${id}`); }
  }

  // 3. Team facts shown under each game. Refreshed a few times a day.
  if (fresh || changed) {
    const open = Object.values(weeks).filter(w => w.starts.at(-1) > now), abbrs = [...new Set(open.flatMap(w => Object.values(w.games).flatMap(g => [g.a, g.h])))], logs = {}, m = {};
    for (const k of abbrs) { try { logs[k] = await teamSeason(get, k, seasonOf(open[0].id)); } catch (e) { log(`No game log for ${k}: ${e.message}`); } }
    for (const k in logs) {
      stats[k] = { ...stats[k], last: logs[k].filter(g => g.done).slice(-5).reverse().map(g => {
        const home = g.h === k, us = home ? g.hs : g.as, them = home ? g.as : g.hs;
        return { o: home ? g.a : g.h, home, w: us > them, s: `${us}-${them}` };
      }) };
    }
    for (const w of open) for (const [gid, g] of Object.entries(w.games)) {
      const mine = logs[g.a] || [], date = (mine.find(x => x.id === gid) || (logs[g.h] || []).find(x => x.id === gid))?.date;
      const tired = k => !!date && (logs[k] || []).some(x => x.date === addDays(date, -1));
      m[gid] = { met: mine.filter(x => x.done && [x.a, x.h].includes(g.h)).map(x => ({ a: x.a, h: x.h, as: x.as, hs: x.hs, date: x.date })), ta: tired(g.a), th: tired(g.h) };
    }
    await db.set('teams/current', { at: now, t: stats, m });
  }
  await db.set('status/bot', { at: now });
  return 'ok';
}
