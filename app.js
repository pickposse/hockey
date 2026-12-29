import { firebaseConfig } from './config.js';
import { DAY, DEFAULT_RULES, MAX_GAMES, addDays, arrange, cleanEntry, emptyEntry, isDone, outcome, plural, scoreEntry, seasonTable, team, weekTable, winner } from './logic.js';

const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const NEXT_START = '2027-01-04';
const S = { stage: 'load', pool: null, players: {}, weeks: {}, results: {}, entries: {}, ideas: {}, chat: [], teams: {}, bot: 0, newPool: { rules: { ...DEFAULT_RULES }, firstWeek: NEXT_START, practice: [NEXT_START], note: '' } };
const V = { tab: 'picks', week: '', act: '', open: '', msg: '', save: '', form: 'join', rules: null, code: '', has: null };
let B, explain;

// ---------- small helpers ----------
const now = () => B.now(), me = () => S.user?.uid, isAdmin = () => S.pool?.admins?.includes(me());
const weeks = () => Object.values(S.weeks).sort((a, b) => a.id < b.id ? -1 : 1);
const label = id => { const w = S.weeks[id]; return w.practice ? 'Practice week' : 'Week ' + weeks().filter(x => !x.practice && x.id <= id).length; };
const md = id => new Date(id + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const range = id => `${md(id)} to ${md(addDays(id, 6))}`;
const dayName = t => new Date(t).toLocaleDateString('en-US', { weekday: 'long' }), clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const short = t => new Date(t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const locked = (w, id) => w.games[id].t <= now(), vs = g => `${team(g.a).city} at ${team(g.h).city}`;
const btn = (a, t, c = '', x = '') => `<button type="button" id="${a}" data-a="${a}" class="${c}" ${x}>${t}</button>`;
const uid = () => V.act || me(), entry = w => S.entries[w.id + '/' + uid()] || emptyEntry();
const current = () => { const a = weeks(); return (a.find(w => w.starts.at(-1) + 5 * 36e5 > now()) || a.at(-1))?.id || ''; };
const pickWeek = () => S.weeks[V.week] || S.weeks[current()];
const chooser = w => weeks().length > 1 ? `<label class="pick" style="border-radius:8px"><select id="wk" aria-label="Week">${weeks().reverse().map(x => `<option value="${x.id}" ${x.id === w.id ? 'selected' : ''}>${label(x.id)}, ${md(x.id)}</option>`).join('')}</select></label>` : '';
const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.600-3.100-5.600 3.100 1.300-6.200L3 9.500l6.300-.7z"/></svg>';
const waiting = () => `<div class="card"><h2>${S.loaded ? 'The first game list is on its way' : 'Loading'}</h2><p style="margin-top:8px">${S.loaded ? `It appears here on its own once the schedule is loaded.${isAdmin() ? ' As commissioner, you can speed it up by running "Update scores" on GitHub (README, step 5).' : ' Check back soon.'}` : 'Getting the latest picks and scores.'}</p></div>`;
const perfect = r => r.games + r.best * r.bonus;

// ---------- picks ----------
function compare(w, id) {
  const g = w.games[id], t = S.teams.t || {}, a = t[g.a], h = t[g.h], m = S.teams.m?.[id];
  if (!a || !h) return '';
  const ord = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
  const row = (n, x, y, up) => `<tr><td class="${up > 0 ? 'up' : ''}">${x}</td><th scope="row">${n}</th><td class="${up < 0 ? 'up' : ''}">${y}</td></tr>`;
  const strk = s => s ? (s[0] === 'W' ? 'Won ' : 'Lost ') + s.slice(s.startsWith('OT') ? 2 : 1) : '–', l5 = x => x.last?.length ? `<span class="l5">${x.last.map(r => `<i class="${r.w ? 'w' : ''}" title="${esc(r.s)} ${r.home ? 'vs' : 'at'} ${esc(r.o)}">${r.w ? 'W' : 'L'}</i>`).join('')}</span>` : '–';
  const notes = [m?.ta && `${team(g.a).city} also played last night.`, m?.th && `${team(g.h).city} also played last night.`].filter(Boolean);
  return `<details class="cmp" id="c:${id}"><summary>Compare teams</summary><table><tbody>
  ${row('Record', a.rec, h.rec, a.pct - h.pct)}${a.place ? row('In division', ord(a.place), ord(h.place), 0) : ''}
  ${row('Wins, last 10', a.l10w, h.l10w, a.l10w - h.l10w)}${row('Streak', strk(a.streak), strk(h.streak), 0)}
  ${row('Last 5, newest first', l5(a), l5(h), 0)}
  ${row('Road / home record', a.road, h.home, 0)}
  ${row('Goals per game', a.gf, h.gf, a.gf - h.gf)}${row('Goals allowed', a.ga, h.ga, h.ga - a.ga)}</tbody></table>
  <p>${notes.length ? notes.join(' ') + ' ' : ''}${m?.met?.length ? 'This season: ' + m.met.map(x => { const aw = x.as > x.hs; return `${team(aw ? x.a : x.h).city} won ${Math.max(x.as, x.hs)}-${Math.min(x.as, x.hs)} (${md(x.date)})`; }).join(', ') + '.' : "They haven't met yet this season."}</p></details>`;
}
function vPicks() {
  const w = pickWeek(); if (!w) return waiting();
  const e = entry(w), res = S.results[w.id], G = w.slate, n = G.filter(id => e.p[id]).length, open = G.filter(id => !locked(w, id)), stars = e.b.filter(id => e.p[id]).length;
  const active = Object.entries(S.players).filter(([, p]) => p.active !== false), tl = w.tieStart <= now(), to = outcome(w, res, w.tie), first = open.length ? w.games[open[0]].t : 0;
  return `${V.act ? `<div class="acting"><b>Entering picks for ${esc(S.players[V.act]?.name)}</b>${btn('actdone', 'Back to my picks')}</div>` : ''}${!V.act && !S.user.email ? `<p class="say">Please add your email so you can reset your password and get pool news. ${btn('acct2', 'Add my email', 'dark')}</p>` : ''}${!V.act && S.pool.note ? `<p class="say"><b>From the commissioner:</b> ${esc(S.pool.note)}</p>` : ''}
  <div class="top"><div><h2>Pick ${G.length} winners</h2><p>${w.practice ? "This is a practice week and won't count. " : ''}1 point each.${w.rules.best ? ` Star ${plural(w.rules.best, 'key pick')} for ${w.rules.bonus} extra each.` : ''}</p></div>${chooser(w)}</div>
  <div class="prog"><span>${n} of ${G.length} picked</span>${w.rules.best ? `<span>${stars} of ${w.rules.best} key picks</span>` : ''}<span id="save" role="status">${esc(V.save)}</span>${open.length ? btn('fill', 'Pick the rest for me', 'red') : ''}</div>
  <p class="small" style="margin-bottom:12px">${open.length === G.length ? `First game: ${short(first)}. Each game locks when it starts.` : open.length ? `${plural(open.length, 'game')} still open. Next lock: ${short(first)}.` : 'All games have started. Picks are locked.'}</p>
  <div class="games">${G.map(id => {
    const g = w.games[id], o = outcome(w, res, id), lk = locked(w, id), k = e.p[id], s = e.b.includes(id), W = winner(o), done = o.st === 'final';
    const side = sd => {
      const c = team(g[sd]), t = S.teams.t?.[g[sd]], show = lk && ['final', 'live'].includes(o.st);
      return `<button type="button" class="team ${W === sd ? 'won' : ''}" id="t:${id}:${sd}" data-a="t:${id}:${sd}" aria-pressed="${k === sd}" ${lk ? 'disabled' : ''}><i class="puck" style="background:${c.color};font-style:normal" aria-hidden="true">${esc(g[sd])}</i><b>${esc(c.city)}</b>${show ? `<span class="sc">${o[sd]}</span><span>${k === sd ? 'Your pick' : sd === 'a' ? 'Away' : 'Home'}</span>` : `<span>${sd === 'a' ? 'Away' : 'Home'}${t ? ', ' + t.rec : ''}</span><span>${t ? `Last 10: ${plural(t.l10w, 'win')}` : esc(c.nick)}</span>`}</button>`;
    };
    const got = W ? active.filter(([u]) => res?.players?.[u]?.p[id] === W).length : 0;
    const status = o.st === 'void' ? 'Postponed' : done ? 'Final' + (o.x === 'SO' ? ' (shootout)' : o.x ? ' (overtime)' : '') : lk ? (o.st === 'live' ? 'In progress' : 'Started') : clock(g.t);
    const foot = o.st === 'void' ? "<span>Doesn't count for anyone</span>" : done ? `<span class="${k === W ? 'good' : 'bad'}">${!k ? 'No pick' : k === W ? 'Right, +' + (1 + (s ? w.rules.bonus : 0)) : 'Missed'}${s ? ' (key pick)' : ''}</span><span>${got} of ${active.length} got it</span>`
      : lk ? `<span>${k ? `You have ${esc(team(g[k]).city)}${s ? ' (key pick)' : ''}` : 'No pick'}</span>`
      : `<span class="dim">${k ? esc(team(g[k]).city) + ' to win' : 'Tap a winner'}</span>${w.rules.best ? btn('s:' + id, star + 'Key pick', 'star', `aria-pressed="${s}" ${!k || (!s && stars >= w.rules.best) ? 'disabled' : ''}`) : ''}`;
    return `<article class="card game"><div class="gh"><span>${dayName(g.t)}</span><span class="dim">${status}</span></div><div class="pair">${side('a')}${side('h')}</div><div class="foot">${foot}</div>${done || o.st === 'void' ? '' : compare(w, id)}</article>`;
  }).join('')}</div>
  <div class="card tb"><label for="goals"><h3>Tiebreaker</h3>Total goals by both teams in ${esc(vs(w.games[w.tie]))}, ${dayName(w.tieStart)}.${to.st === 'final' ? ` Final total: ${to.a + to.h}.` : ' Most games end up between 4 and 8.'}</label><input id="goals" type="number" inputmode="numeric" min="0" max="40" placeholder="Goals" value="${e.g ?? ''}" ${tl ? 'disabled' : ''}></div>`;
}
async function save(w, e) {
  const key = w.id + '/' + uid(), who = uid(); e = cleanEntry(w, e); e.b = e.b.slice(0, w.rules.best); S.entries[key] = e; V.save = 'Saving…'; S.saving = (S.saving || 0) + 1; draw();
  try { await B.saveEntry(w.id, who, e); V.save = 'Saved'; }
  catch (x) { V.save = 'Not saved'; V.msg = explain(x); S.entries[key] = await B.getEntry(w.id, who).catch(() => e); }
  S.saving--; draw();
}

// ---------- standings ----------
function vWeek() {
  const w = pickWeek(); if (!w) return waiting();
  const res = S.results[w.id], T = weekTable(w, res, S.players), fin = w.slate.filter(id => ['final', 'void'].includes(outcome(w, res, id).st)), seen = w.slate.filter(id => locked(w, id)), W = T.winners;
  const top = W.length && T.rows.filter(r => r.pts === W[0].pts).length > W.length;
  return `<div class="top"><div><h2>${label(w.id)} standings</h2><p>${fin.length ? `${fin.length} of ${w.slate.length} games final.` : 'No games finished yet.'} Tap a name to see their picks.</p></div>${chooser(w)}</div>
  ${W.length ? `<div class="champ"><h2>${W.map(r => esc(r.uid === me() ? 'You' : r.name)).join(' and ')} ${W.length > 1 || W[0].uid === me() ? 'win' : 'wins'} ${w.practice ? 'practice week' : 'the week'}</h2><p>${plural(W[0].pts, 'point')}, ${W[0].right} of ${w.slate.length} right.${top ? ` Won on the tiebreaker (${plural(T.total, 'goal')}).` : ''}</p></div>` : ''}
  <div class="card rows">${T.rows.map(r => {
    const x = r.uid === me() ? { ...r.r, n: Object.keys(cleanEntry(w, S.entries[w.id + '/' + me()]).p).length || r.r.n } : r.r, hid = w.slate.length - seen.length;
    return `<div class="${r.uid === me() ? 'me' : ''}"><button type="button" class="row" id="o:${r.uid}" data-a="o:${r.uid}" aria-expanded="${V.open === r.uid}"><span class="num">${fin.length ? r.rank : '–'}</span><span><b>${esc(r.name)}</b><br><span class="dim small">${!x.n ? 'No picks yet' : fin.length ? `${r.right} right` : `${x.n} of ${w.slate.length} picks in`}${r.r.g !== null ? `, guessed ${plural(r.r.g, 'goal')}` : ''}</span></span><span class="num big">${r.pts}</span></button>${V.open === r.uid ? `<div class="chips">${seen.map(id => {
      const k = r.r.p[id], g = w.games[id], q = winner(outcome(w, res, id)), b = r.r.b.includes(id) ? ', key pick' : '';
      return `<span class="${!q ? '' : k === q ? 'good' : 'bad'}">${k ? `${esc(team(g[k]).city)}${q ? (k === q ? ' right' : ' missed') : ''}${b}` : `No pick, ${esc(g.a)} at ${esc(g.h)}`}</span>`;
    }).join('')}${hid ? `<span>${plural(hid, 'game')} hidden until they start</span>` : ''}</div>` : ''}</div>`;
  }).join('')}</div>${S.bot ? `<p class="note">Scores last checked ${short(S.bot)}. They update about every 15 minutes on game nights, sometimes slower.</p>` : ''}`;
}
function vSeason() {
  const T = seasonTable(weeks(), S.results, S.players, S.pool.rules.drop), n = T.done.length;
  if (!n) return `<div class="top"><div><h2>Season standings</h2></div></div><div class="card"><p>The season standings start after the first full week that counts.</p></div>`;
  const max = Math.max(1, T.rows[0].pts);
  return `<div class="top"><div><h2>Season standings</h2><p>After ${plural(n, 'finished week')}.${T.dropped ? ` Each player's worst ${T.dropped === 1 ? 'week is' : T.dropped + ' weeks are'} dropped.` : ''}</p></div></div>
  <div class="two"><div class="card rows">${T.rows.map(r => `<div class="row ${r.uid === me() ? 'me' : ''}"><span class="num">${r.rank}</span><span><b>${esc(r.name)}</b><br><span class="dim small">${plural(r.wins, 'weekly win')}${T.dropped ? `, dropped ${r.low.join(' and ')}` : ''}</span></span><span class="num big">${r.pts}</span><div class="bar"><i style="width:${r.pts / max * 100}%"></i></div></div>`).join('')}</div>
  <div class="card"><h3>Weekly winners</h3>${[...T.done].reverse().map(d => `<div class="win"><span>${label(d.week.id)} <span class="dim small">${md(d.week.id)}</span></span><b>${d.table.winners.map(r => esc(r.name)).join(', ') || 'No winner'}${d.table.winners[0] ? `, ${d.table.winners[0].pts} pts` : ''}</b></div>`).join('')}</div></div>`;
}
const vIdeas = () => `<div class="top"><div><h2>Idea box</h2><p>Suggest a change and vote for the ones you like.</p></div></div><form id="ideaf" class="card" style="margin-bottom:14px"><label for="idea">Your idea<input id="idea" maxlength="200" placeholder="What would make it more fun?"></label><button class="red">Post idea</button></form>
  ${Object.entries(S.ideas).map(([id, x]) => ({ id, ...x, n: Object.keys(x.v || {}).length })).sort((a, b) => b.n - a.n || a.at - b.at).map(x => { const my = !!x.v?.[me()]; return `<div class="card idea">${btn('v:' + x.id, `<span class="num">${x.n}</span><span class="small">${my ? 'Voted' : 'Vote'}</span>`, 'vote' + (my ? ' dark' : ''), `aria-pressed="${my}"`)}<div><p>${esc(x.t)}</p><p class="dim small">${x.uid === me() ? 'Your idea' : 'From ' + esc(S.players[x.uid]?.name || 'a former player')}</p>${isAdmin() || x.uid === me() ? btn('d:' + x.id, 'Delete', 'soft small', 'style="margin-top:8px"') : ''}</div></div>`; }).join('') || '<div class="card"><p>No ideas yet. Yours can be the first.</p></div>'}`;

// ---------- chat ----------
const seenKey = () => 'hockey-chat-' + me();
let seen = null;
const lastSeen = () => { if (seen === null) try { seen = +localStorage.getItem(seenKey()) || 0; } catch { seen = 0; } return seen; };
const markSeen = () => { const t = S.chat.at(-1)?.at || 0; if (t > lastSeen()) { seen = t; try { localStorage.setItem(seenKey(), t); } catch {} } };
const unread = () => S.chat.filter(x => x.uid !== me() && x.at > lastSeen()).length;
const when = t => new Date(t).toLocaleString('en-US', { ...(now() - t > 6 * DAY ? { month: 'short', day: 'numeric' } : { weekday: 'short' }), hour: 'numeric', minute: '2-digit' });
const vChat = () => S.chatOff ? `<div class="top"><div><h2>Chat</h2></div></div><div class="card"><p>${isAdmin() ? 'Chat needs the updated database rules. Publish the newest firestore.rules in Firebase, then reload this page.' : "Chat isn't turned on yet. Check back soon."}</p></div>`
  : `<div class="top"><div><h2>Chat</h2><p>Everyone in the pool can read this.</p></div></div><div class="card talk"><div id="talk" tabindex="0" role="log" aria-label="Messages">${S.chat.map(x => `<div class="line ${x.uid === me() ? 'mine' : ''}"><p class="dim small"><b>${x.uid === me() ? 'You' : esc(S.players[x.uid]?.name || 'Former player')}</b> ${when(x.at)}</p><p class="bub">${esc(x.t)}</p>${isAdmin() || x.uid === me() ? btn('u:' + x.id, 'Delete', 'del') : ''}</div>`).join('') || '<p class="dim">No messages yet. Say hello.</p>'}</div><form id="chatf"><input id="chatt" maxlength="300" placeholder="Message" aria-label="Message" autocomplete="off" enterkeyhint="send"><button class="red">Send</button></form></div>`;

// ---------- directions ----------
const quick = r => `<ol class="steps"><li><span><b>Tap the team you think will win</b> in each of the ${r.games} games. Everyone picks the same games.</span></li>${r.best ? `<li><span><b>Star your ${plural(r.best, 'key pick')}.</b> Each one that's right is worth ${r.bonus} extra.</span></li>` : ''}<li><span><b>Guess the total goals</b> in the week's last game. It breaks ties.</span></li><li><span><b>Check back for scores.</b> There's a winner every week and a season champion.</span></li></ol>`;
function vHelp() {
  const w = S.weeks[current()], r = { ...S.pool.rules, ...w?.rules, games: w?.slate.length || S.pool.rules.games, drop: S.pool.rules.drop };
  return `<div class="top"><div><h2>How to play</h2><p>It takes about two minutes a week, and you don't need to know hockey.</p></div></div><div class="card help">
  <section>${quick(r)}</section>
  <section><h3>Scoring</h3><ul><li>Each right pick is 1 point.${r.best ? ` A right key pick is ${1 + r.bonus}.` : ''} A perfect week is ${r.games + r.best * r.bonus}.</li><li>Wrong picks and missed picks are 0. You never lose points.</li><li>Overtime and shootout wins count like any other win.</li><li>If players tie for the week, the closest goal guess wins. If that ties too, they share it.</li><li>The season adds up your weekly points${r.drop ? ` and drops your worst ${r.drop === 1 ? 'week' : r.drop + ' weeks'}, so a missed week won't sink you` : ''}.</li><li>A postponed game doesn't count for anyone.</li></ul></section>
  <section><h3>When picks lock</h3><ul><li>Each game locks at its own start time. You can change any pick until then.</li><li>Picks save as you tap. Look for "Saved" at the top.</li><li>Nobody sees your pick until that game starts.</li><li>Next week's games show up on Thursday.</li></ul></section>
  <section><h3>New to hockey?</h3><p>Every game has a winner. If it's tied at the end, they play overtime, then a shootout. Tap "Compare teams" under any game for these:</p><dl><dt>Record, like 28-15-5</dt><dd>Wins, losses and overtime losses. More wins is better.</dd><dt>Wins, last 10</dt><dd>How the team is playing lately. 6 or more is hot.</dd><dt>Road / home record</dt><dd>How the visiting team does away, and how the home team does at home. Home teams win a bit more than half the time.</dd><dt>Goals per game and goals allowed</dt><dd>You want a team that scores more and allows fewer. Green marks the better number.</dd><dt>"Also played last night"</dt><dd>That team may be tired.</dd></dl><p style="margin-top:10px">Still not sure? "Pick the rest for me" flips a coin on anything you leave blank.</p></section>
  <section><h3>Put it on your phone</h3><ul><li><b>iPhone:</b> open this page in Safari, tap Share, then Add to Home Screen.</li><li><b>Android:</b> open it in Chrome, tap the three dots, then Add to Home screen.</li></ul></section>
  <section><h3>Chat and ideas</h3><p>Use Chat to talk with the other players. A number on the tab means new messages, but your phone won't get alerts. Put rule suggestions under Ideas so people can vote on them.</p></section>
  <section><h3>Forgot your password?</h3><p>Tap "Forgot password" when you sign in and we'll email you a link. Check spam if you don't see it. If you joined without an email, ask the commissioner for a new password, then add your email under Account.</p></section></div>`;
}

// ---------- joining and account ----------
const pinBox = (id, t, x = 'new-password') => `<label for="${id}">${t}<span class="pw"><input id="${id}" type="password" minlength="6" maxlength="64" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="${x}" required>${btn('show:' + id, 'Show', 'soft', `aria-label="Show password" aria-controls="${id}"`)}</span></label>`;
const nameBox = '<label for="jn">Your name<input id="jn" maxlength="20" autocomplete="nickname" required><span class="dim small">This is what other players see.</span></label>';
const codeBox = () => `<label for="jc">Invite code<input id="jc" maxlength="12" autocapitalize="characters" autocomplete="off" value="${esc(V.code)}" required><span class="dim small">It's filled in if you used the invite link.</span></label>`;
function vGate() {
  const f = V.form;
  if (S.stage === 'error') return `<div class="card"><h2>The pool can't load</h2><p style="margin-top:8px">${esc(S.error)}</p><p class="dim small" style="margin-top:8px">If you're setting this up, check that the database rules are published (README, step 4).</p></div>`;
  if (S.stage === 'removed') return `<div class="card"><h2>You're not in this pool right now</h2><p style="margin:8px 0 14px">Ask the commissioner to add you back.</p>${btn('out', 'Sign out', 'soft')}</div>`;
  if (S.stage === 'setup') return `<form class="card" id="setupf"><h2>Set up the pool</h2><p>You'll be the commissioner. Do this before you share the link.</p><label for="pt">Pool name<input id="pt" maxlength="40" value="Hockey pool" required></label>${nameBox}${S.user ? '' : `<label for="je">Your email<input id="je" type="email" autocomplete="email" required><span class="dim small">Needed for the commissioner, so you can always get back in.</span></label>${pinBox('jp', 'Choose a password (6 characters or more)')}`}<button class="red">Create the pool</button></form>`;
  if (S.stage === 'finish') return `<form class="card" id="joinf"><h2>One more step</h2><p>Your account is ready. Check your name and invite code to finish joining.</p>${nameBox}${codeBox()}<button class="red">Join the pool</button>${btn('out', 'Use a different account', 'soft')}</form>`;
  const form = f === 'in' ? `<form class="card" id="inf"><h2>Sign in</h2><label for="si">Email<input id="si" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required><span class="dim small">Joined without an email? Use your name.</span></label>${pinBox('sp', 'Password', 'current-password')}<button class="red">Sign in</button><div class="links">${btn('form:forgot', 'Forgot password', 'soft')}${btn('form:join', "I'm new here", 'soft')}</div></form>`
    : f === 'forgot' ? `<form class="card" id="forgotf"><h2>Reset your password</h2><p>Enter the email on your account and we'll send a link. Check spam if you don't see it. Then choose a new password.</p><label for="fe">Email<input id="fe" type="email" autocomplete="email" required></label><button class="red">Send the link</button><p class="dim small">No email on your account? Ask the commissioner for a new password.</p>${btn('form:in', 'Back to sign in', 'soft')}</form>`
    : `<form class="card" id="joinf"><h2>Join the pool</h2><p>Free to play. There's no app to download.</p>${nameBox}${pinBox('jp', 'Choose a password (6 characters or more)')}<label for="je">Email<input id="je" type="email" autocomplete="email" required><span class="dim small">You'll sign in with this. It's for password resets and pool news. Only the commissioner can see it.</span></label>${codeBox()}<button class="red">Join</button>${btn('form:in', 'I already joined', 'soft')}</form>`;
  return `<div class="two">${form}<div class="card"><h3>How it works</h3>${quick(S.pool?.rules || DEFAULT_RULES)}</div></div>`;
}
const vAcct = () => `<div class="top"><div><h2>Account</h2><p>Signed in as ${esc(S.players[me()]?.name)}.</p></div>${isAdmin() ? btn('tab:run', 'Commissioner tools', 'red') : ''}</div><div class="two">
  <form class="card" id="mailf"><h3>Email</h3>${S.user.email ? `<p>${esc(S.user.email)}</p><p class="dim small">Use this to sign in. Only the commissioner can see it.</p>${S.user.confirmed ? '' : `<p>Not confirmed yet. Tap the link we emailed you, so we know it's typed right. Check spam if you don't see it.</p>${btn('confirm', 'Send the link again', 'soft')}`}` : `<p>Add an email so you can reset your own password. We'll send a link to confirm it. After that, you sign in with the email.</p>`}<label for="ae">${S.user.email ? 'New email' : 'Email'}<input id="ae" type="email" autocomplete="email" required></label>${pinBox('ap', 'Your current password', 'current-password')}<button class="dark">Send the link</button></form>
  <form class="card" id="pinf"><h3>Change your password</h3>${pinBox('po', 'Current password', 'current-password')}${pinBox('pn', 'New password (6 characters or more)')}<button class="dark">Change password</button></form></div><p style="margin-top:14px">${btn('out', 'Sign out', 'soft')}</p>`;

// ---------- commissioner ----------
const SET = [['games', 'Games each week', 6, MAX_GAMES], ['best', 'Key picks', 0, 5], ['bonus', 'Extra points per key pick', 1, 3], ['drop', 'Worst weeks dropped', 0, 4]];
const link = () => location.href.split('#')[0] + '#join-' + (V.code2 || '');
const invite = () => `You're invited to ${S.pool.name}, a free weekly hockey pick'em. You don't need to know hockey.\n\n1. Open ${link()}\n2. Enter your name and email, and choose a password (at least 6 characters).\n3. Tap the team you think wins each game.${S.pool.rules.best ? ` Star your ${S.pool.rules.best} key picks for extra points.` : ''}\n\nPicks lock when each game starts. There's a winner every week.`;
const site = () => location.href.split('#')[0];
// Opens the commissioner's own mail app. Players go in BCC so they don't see each other's addresses.
const mailTo = (uids, subject, body) => { const to = uids.map(k => V.mail?.[k]?.e).filter(Boolean); return to.length ? `mailto:${encodeURIComponent(S.user.email || '')}?bcc=${to.map(encodeURIComponent).join(',')}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` : ''; };
const mailBtn = (href, t) => href ? `<a class="btn red" href="${esc(href)}">${t}</a>` : '';
const upcoming = () => weeks().find(w => w.starts[0] > now());
function vRun() {
  const w = pickWeek(), r = V.rules || S.pool.rules, u = upcoming(), dirty = SET.some(s => r[s[0]] !== S.pool.rules[s[0]]);
  const open = w ? w.slate.filter(id => !locked(w, id)) : [], begun = w ? w.slate.filter(id => locked(w, id)) : [], others = Object.entries(S.players).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const late = w && V.has?.week === w.id ? others.filter(([k, p]) => p.active !== false && V.has.n[k] < w.slate.length) : null;
  const opt = id => `<option value="${id}">${esc(vs(w.games[id]))}, ${dayName(w.games[id].t)}</option>`;
  return `<div class="top"><div><h2>Commissioner</h2><p>Only you see this. The pool runs itself; these are for changes and fixes.</p></div>${w ? chooser(w) : ''}</div><div class="two">
  <div class="card"><h3>Invite players</h3><div class="tool" style="border:0;padding-top:0"><label for="inv">Message to send<textarea id="inv" readonly rows="9">${esc(V.code2 ? invite() : 'Loading the invite code…')}</textarea></label><div class="links">${btn('copy', 'Copy message', 'red')}${btn('newcode', 'Make a new code', 'soft')}</div><p class="dim small">A new code stops the old link from working. Players who already joined aren't affected.</p></div>
  <form class="tool" id="namef"><label for="pname">Pool name<input id="pname" maxlength="40" value="${esc(S.pool.name)}" autocomplete="off" required></label><button class="dark">Save name</button></form>
  <form class="tool" id="notef"><label for="note">Note at the top of everyone's picks<input id="note" maxlength="240" value="${esc(S.pool.note)}" placeholder="Such as: this week we're trying 4 key picks"></label><button class="dark">Post note</button></form></div>
  <div class="card"><h3>Rules</h3>${SET.map(([k, t, a, b]) => `<div class="set"><span>${t}${r[k] !== S.pool.rules[k] ? `<br><span class="small bad">Now ${S.pool.rules[k]}</span>` : ''}</span><span class="step">${btn('m:' + k, '−', '', `aria-label="Fewer: ${t}" ${r[k] <= a ? 'disabled' : ''}`)}<span class="num">${r[k]}</span>${btn('p:' + k, '+', '', `aria-label="More: ${t}" ${r[k] >= b ? 'disabled' : ''}`)}</span></div>`).join('')}<div class="tool"><p><b>A perfect week would be ${perfect(r)} points.</b> Changes start with ${u ? `${label(u.id)} (${md(u.id)})` : "the next week that hasn't started"}. Weeks already under way keep their rules. Dropped weeks change the season standings right away.</p>${btn('rules', 'Save rules', 'red', dirty ? '' : 'disabled')}</div></div>
  ${w ? `<div class="card"><h3>${label(w.id)}, ${range(w.id)}</h3>
  <div class="tool" style="border:0;padding-top:0"><p>${late ? (late.length ? `<b>Still missing picks:</b> ${late.map(([k, p]) => `${esc(p.name)} (${V.has.n[k]} of ${w.slate.length})`).join(', ')}` : '<b>Everyone has all their picks in.</b>') : 'See who still needs to finish their picks.'}</p>${btn('late', 'Check who is missing', 'dark')}${late?.length ? mailBtn(mailTo(late.map(([k]) => k).filter(k => k !== me()), `${S.pool.name}: finish your picks`, `You still have picks to make for ${label(w.id)}. Each game locks when it starts.\n\n${site()}`), 'Email them a reminder') : ''}</div>
  <div class="tool"><label for="ps">Enter picks for a player<select id="ps">${others.filter(([k, p]) => p.active !== false && k !== me()).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('')}</select></label>${btn('act', 'Open their picks', 'dark', open.length && others.length > 1 ? '' : 'disabled')}<p class="dim small">You'll see what they've picked so far. Games that have started stay locked, even for you.</p></div>
  <div class="tool"><label for="sw">Swap out a game<select id="sw">${open.map(opt).join('')}</select></label>${btn('swap', 'Replace this game', 'dark', open.length ? '' : 'disabled')}</div>
  <div class="tool"><label for="fx">Correct a result<select id="fx">${begun.map(id => { const o = outcome(w, S.results[w.id], id), g = w.games[id]; return `<option value="${id}">${esc(team(g.a).city)} ${o.a ?? ''}, ${esc(team(g.h).city)} ${o.h ?? ''}${w.fix?.[id] ? ' (corrected)' : ''}</option>`; }).join('')}</select></label><div class="inl"><label for="fa">Away goals<input id="fa" type="number" inputmode="numeric" min="0" max="30"></label><label for="fh">Home goals<input id="fh" type="number" inputmode="numeric" min="0" max="30"></label></div><div class="links">${btn('fix', 'Save score', 'dark', begun.length ? '' : 'disabled')}${btn('void', "Don't count this game", 'soft', begun.length ? '' : 'disabled')}${btn('unfix', 'Undo correction', 'soft', begun.length ? '' : 'disabled')}</div></div>
  <div class="tool"><p>${w.practice ? "This is a practice week. It doesn't count toward the season." : 'This week counts toward the season.'}</p>${btn('prac', w.practice ? 'Make it count' : 'Make it a practice week', 'soft')}</div></div>` : ''}
  <div class="card"><h3>Players</h3><div class="tool" style="border:0;padding-top:0"><p>Emails open in your own mail app with everyone in BCC, so players don't see each other's addresses.</p><div class="links">${mailBtn(mailTo(others.filter(([k, p]) => p.active !== false && k !== me()).map(([k]) => k), S.pool.name, `\n\n${site()}`), 'Email everyone')}${btn('mails', 'Copy all emails', 'soft')}</div><p class="dim small">New players' emails show up here after the next score update.</p></div>
  <form class="tool" id="resetf"><label for="rp">Give a player a new password<select id="rp">${others.filter(([k]) => k !== me()).map(([k, p]) => `<option value="${k}">${esc(p.name)}</option>`).join('')}</select></label><label for="rn">Temporary password (6 characters or more)<input id="rn" autocapitalize="none" autocorrect="off" spellcheck="false" minlength="6" maxlength="64" autocomplete="off" required></label><button class="dark">Set password</button><p class="dim small">It takes effect the next time scores update. Tell them to change it under Account.</p></form>
  ${others.filter(([k]) => k !== me()).map(([k, p]) => `<div class="set"><span>${esc(p.name)}${p.active === false ? ' <span class="dim small">(removed)</span>' : ''}<br><span class="dim small addr">${V.mail?.[k] ? esc(V.mail[k].e) + (V.mail[k].ok ? '' : ' (not confirmed)') : 'No email yet'}</span></span>${btn('rm:' + k, p.active === false ? 'Add back' : 'Remove', 'soft')}</div>`).join('') || '<p class="dim">No one else has joined yet.</p>'}</div></div>`;
}

// ---------- drawing ----------
const TABS = { picks: ['Picks', vPicks], week: ['Week', vWeek], season: ['Season', vSeason], chat: ['Chat', vChat], ideas: ['Ideas', vIdeas], help: ['Help', vHelp] }, MORE = { acct: vAcct, run: vRun };
let shown = '';
function draw(top) {
  if (!B || S.stage === 'load') return;
  const talk = $('talk'), low = !talk || talk.scrollHeight - talk.scrollTop - talk.clientHeight < 60, at = talk?.scrollTop;
  const inn = S.stage === 'in', view = inn ? V.tab : S.stage + V.form, box = $('view'), keep = {}, opened = [...box.querySelectorAll('details[open]')].map(d => d.id), f = document.activeElement;
  if (view === shown) for (const x of box.querySelectorAll('input,textarea,select')) if (x.id && x.id !== 'wk' && !x.readOnly && x.value !== (x.tagName === 'SELECT' ? x.options[0]?.value : x.defaultValue)) keep[x.id] = x.value;
  const fid = f?.id, sel = f?.selectionStart;
  const w = inn && S.weeks[current()];
  document.title = $('title').textContent = S.pool?.name || 'Hockey pool';
  $('sub').textContent = w ? `${label(w.id)}, ${range(w.id)}` : 'Pick winners. Free to play.';
  $('acct').hidden = !inn; $('navbar').hidden = !inn; $('clockbar').hidden = !B.preview;
  if (B.preview) $('clock').innerHTML = `<p>Preview, sample data<b>${new Date(S.clock).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</b></p>${btn('pv:skip', 'Skip a day')}${btn('pv:week', 'Finish week')}`;
  box.innerHTML = `<div role="status">${V.msg ? `<p class="msg">${esc(V.msg)}</p>` : S.error && inn ? `<p class="msg">${esc(S.error)}</p>` : ''}</div>` + (inn ? (TABS[V.tab]?.[1] || MORE[V.tab])() : vGate()) + (B.preview ? `<p class="note">Players, matchups, records and scores here are made up. ${btn('pv:reset', 'Start the preview over', 'soft')}</p>` : '');
  if ($('talk')) { $('talk').scrollTop = low ? 1e6 : at; if (!document.hidden) markSeen(); }
  const fresh = inn && V.tab !== 'chat' && !S.chatOff ? unread() : 0;
  if (inn) $('nav').innerHTML = Object.entries(TABS).map(([k, t]) => btn('tab:' + k, t[0] + (k === 'chat' && fresh ? `<span class="dot" aria-label="${fresh} new">${fresh}</span>` : ''), '', V.tab === k ? 'aria-current="page"' : '')).join('');
  for (const id in keep) if ($(id)) { const old = $(id).value; $(id).value = keep[id]; if ($(id).tagName === 'SELECT' && !$(id).value) $(id).value = old; }
  opened.forEach(id => { if ($(id)) $(id).open = true; });
  if (fid && $(fid)) { $(fid).focus({ preventScroll: true }); try { if (sel != null) $(fid).setSelectionRange(sel, sel); } catch {} }
  shown = view; if (top) scrollTo(0, 0);
}
const go = t => { V.tab = t; if (t === 'picks') V.week = ''; V.msg = ''; V.save = ''; V.rules = null; if (t !== 'picks') V.act = ''; if (t === 'run') B.getPrivate().then(c => { V.code2 = c.code || ''; V.mail = c.emails || {}; draw(); }).catch(() => {}); draw(true); };
const newCode = () => { const c = 'BCDFGHJKLMNPQRSTVWXZ23456789', n = crypto.getRandomValues(new Uint32Array(8)); return [...n].map(x => c[x % c.length]).join(''); };
// Runs something that can fail, and says how it went.
async function attempt(f, ok) { try { const m = await f(); V.msg = ok || m || ''; } catch (e) { V.msg = explain(e); } draw(); if (V.msg) scrollTo(0, 0); }

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const [a, x, y] = b.dataset.a.split(':'), w = pickWeek();
  if (a === 'tab') return go(x);
  if (a === 'acct' || a === 'acct2') return go('acct');
  if (a === 'confirm') return attempt(() => B.confirm(), "Sent. Check your inbox, and spam if you don't see it.");
  if (a === 'show') { ev.preventDefault(); const i = $(x), on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); return; }
  if (a === 'form') { V.form = x; V.msg = ''; return draw(true); }
  if (a === 'out') { V.tab = 'picks'; V.form = 'in'; V.act = ''; seen = null; return attempt(() => B.signOut()); }
  if (a === 'pv') { V.msg = ''; if (x === 'week') { V.tab = 'week'; V.week = current(); } if (x === 'reset') V.week = ''; B[x](); return draw(x === 'week'); }
  if (a === 'o') { V.open = V.open === x ? '' : x; return draw(); }
  if (a === 't') { if (locked(w, x)) return draw(); const e = structuredClone(entry(w)); if (e.p[x] === y) delete e.p[x]; else e.p[x] = y; V.msg = ''; return save(w, e); }
  if (a === 's') { const e = structuredClone(entry(w)); e.b = e.b.includes(x) ? e.b.filter(i => i !== x) : [...e.b, x]; return save(w, e); }
  if (a === 'fill') {
    const e = structuredClone(entry(w)), open = w.slate.filter(id => !locked(w, id)), coin = () => crypto.getRandomValues(new Uint8Array(1))[0] & 1;
    for (const id of open) e.p[id] ??= coin() ? 'a' : 'h';
    e.b = e.b.filter(id => e.p[id]); for (const id of open.sort(() => coin() - .5)) if (e.b.length < w.rules.best && !e.b.includes(id)) e.b.push(id);
    if (e.g === null && w.tieStart > now()) e.g = 4 + Math.floor(Math.random() * 5);
    return save(w, e);
  }
  if (a === 'actdone') { V.act = ''; return draw(true); }
  if (a === 'v') return attempt(() => B.vote(x, !S.ideas[x].v?.[me()]));
  if (a === 'u') return attempt(() => B.unsay(x));
  if (a === 'd') return attempt(() => B.delIdea(x), 'Idea deleted.');
  if (!isAdmin()) return;
  if (a === 'm' || a === 'p') { const s = SET.find(s => s[0] === x), r = V.rules ||= { ...S.pool.rules }; r[x] = Math.max(s[2], Math.min(s[3], r[x] + (a === 'p' ? 1 : -1))); return draw(); }
  if (a === 'rules') return attempt(async () => {
    const r = V.rules, u = upcoming(); await B.savePool({ rules: r });
    if (u) await B.saveWeek(u.id, { rules: { games: r.games, best: r.best, bonus: r.bonus }, ...(r.games !== u.rules.games ? { rebuild: true } : {}) });
    const again = u && r.games !== u.rules.games; V.rules = null; return `Rules saved.${again ? ` ${label(u.id)}'s game list will be remade the next time scores update.` : ''}`;
  });
  if (a === 'copy') { const t = $('inv'); return navigator.clipboard.writeText(t.value).then(() => { V.msg = 'Invite copied. Paste it into a text or group chat.'; draw(); scrollTo(0, 0); }, () => { t.focus(); t.select(); }); }
  if (a === 'mails') {
    const t = Object.entries(S.players).filter(([k, p]) => p.active !== false && k !== me()).map(([k]) => V.mail?.[k]?.e).filter(Boolean);
    const say = m => { V.msg = m; draw(); scrollTo(0, 0); };
    return t.length ? navigator.clipboard.writeText(t.join(', ')).then(() => say(`Copied ${plural(t.length, 'email')}. Paste them into BCC.`), () => say(t.join(', '))) : say('No player emails yet.');
  }
  if (a === 'newcode') return attempt(async () => { const c = newCode(); await B.setCode(c); V.code2 = c; }, 'New invite code made. The old link no longer works.');
  if (a === 'late') return attempt(async () => { const e = await B.entries(w.id); V.has = { week: w.id, n: Object.fromEntries(Object.keys(S.players).map(k => [k, Object.keys(cleanEntry(w, e[k]).p).length])) }; });
  if (a === 'act') { const k = $('ps').value; return attempt(async () => { S.entries[w.id + '/' + k] = await B.getEntry(w.id, k); V.tab = 'picks'; V.week = w.id; V.act = k; }); }
  if (a === 'swap') {
    const id = $('sw').value, old = w.games[id], near = Object.entries(w.extra || {}).filter(([, g]) => g.t > now()).sort((p, q) => Math.abs(p[1].t - old.t) - Math.abs(q[1].t - old.t))[0];
    if (!near) { V.msg = 'There are no other games left this week to swap in.'; return draw(); }
    const games = { ...w.games, [near[0]]: near[1] }, extra = { ...w.extra, [id]: old }; delete games[id]; delete extra[near[0]];
    return attempt(() => B.saveWeek(w.id, { ...arrange(games), extra }), `${vs(old)} is out and ${vs(near[1])} is in. Let players know so they can pick it.`);
  }
  if (a === 'fix' || a === 'void' || a === 'unfix') {
    const id = $('fx').value, A = $('fa').value, H = $('fh').value;
    if (a === 'fix' && (A === '' || H === '' || +A < 0 || +H < 0 || +A === +H)) { V.msg = "Enter goals for both teams. A finished game can't be tied."; draw(); return scrollTo(0, 0); }
    return attempt(() => B.saveWeek(w.id, { ['fix.' + id]: a === 'fix' ? [+A, +H] : a === 'void' ? 'void' : null }), a === 'fix' ? 'Score saved. Standings are updated.' : a === 'void' ? "That game won't count for anyone." : 'Back to the official result.');
  }
  if (a === 'prac') return attempt(() => B.saveWeek(w.id, { practice: !w.practice }));
  if (a === 'rm') return attempt(() => B.setActive(x, S.players[x].active === false));
});
document.addEventListener('change', e => {
  if (e.target.id === 'wk') { V.week = e.target.value; V.act = ''; V.open = ''; V.save = ''; draw(); }
  if (e.target.id === 'goals') { const w = pickWeek(), v = e.target.value, x = structuredClone(entry(w)); x.g = v === '' ? null : Math.max(0, Math.min(40, Math.round(+v))); e.target.value = e.target.defaultValue = x.g ?? ''; save(w, x); }
});
document.addEventListener('submit', async ev => {
  ev.preventDefault(); const f = ev.target, v = i => $(i)?.value.trim() || '', go2 = f.querySelector('button:not([type=button])'); if (go2.disabled) return; go2.disabled = true;
  const clear = () => f.isConnected && f.reset();
  const did = {
    joinf: () => attempt(async () => { await B.join({ name: v('jn'), email: v('je'), pin: v('jp'), code: v('jc') }); V.tab = 'help'; V.msg = ''; return "You're in! Here's how it works. Tap Picks when you're ready."; }),
    setupf: () => attempt(async () => { await B.setup({ title: v('pt'), name: v('jn'), email: v('je'), pin: v('jp'), code: newCode() }); go('run'); return 'Your pool is ready. Next, run "Update scores" on GitHub to load the first games (README, step 5).'; }),
    inf: () => attempt(() => B.signIn(v('si'), v('sp')).then(() => '')),
    forgotf: () => attempt(() => B.forgot(v('fe')), "If that email is on an account, a link is on its way. Check spam if you don't see it."),
    mailf: () => attempt(async () => { await B.addEmail(v('ae'), v('ap')); clear(); }, 'Check your inbox and tap the link to confirm. Until then, sign in the way you do now.'),
    pinf: () => attempt(async () => { await B.changePin(v('po'), v('pn')); clear(); }, 'Your password is changed.'),
    ideaf: () => attempt(async () => { const t = v('idea'); if (t) { clear(); await B.addIdea(t); } }),
    chatf: () => attempt(async () => { const t = v('chatt'); if (!t) return; clear(); try { await B.say(t); } catch (e) { if ($('chatt')) $('chatt').value = t; throw e; } }),
    namef: () => attempt(async () => { const t = v('pname'); if (!t) throw new Error('Enter a name for the pool.'); $('pname').defaultValue = t; await B.savePool({ name: t }); }, 'Pool name changed. Everyone sees it right away.'),
    notef: () => attempt(async () => { const t = v('note'); $('note').defaultValue = t; await B.savePool({ note: t }); }, 'Note posted.'),
    resetf: () => attempt(async () => { const k = $('rp').value, p = v('rn'); await B.resetPin(k, p); clear(); return `${S.players[k].name}'s new password will work after the next score update.`; })
  }[f.id];
  await did?.(); go2.disabled = false;
});

// ---------- start ----------
const m = /^#join-([A-Za-z0-9]+)$/.exec(location.hash); if (m) V.code = m[1].toUpperCase();
try {
  ({ backend: B, explain } = await import(firebaseConfig.projectId ? './live.js' : './preview.js'));
  B.start(S, () => draw());
  setInterval(() => { if (!document.hidden && S.stage === 'in' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) draw(); }, 60000);
} catch (e) { $('view').innerHTML = "<div class=\"card\"><h2>The pool can't load</h2><p>Check your internet connection and reload the page.</p></div>"; console.error(e); }
