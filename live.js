// Talks to Firebase: sign-in, saving picks, and live updates.
import { firebaseConfig } from './config.js';
import { cleanEntry, emptyEntry } from './logic.js';
const V = 'https://www.gstatic.com/firebasejs/12.0.0/';
const { initializeApp } = await import(V + 'firebase-app.js');
const A = await import(V + 'firebase-auth.js'), F = await import(V + 'firebase-firestore.js');
const app = initializeApp(firebaseConfig), auth = A.getAuth(app), db = F.getFirestore(app);

// Firebase needs an email for every account. Players who skip it get a made-up one
// from a reserved domain that can never receive mail.
const NOMAIL = '@players.example.com';
const slug = n => { const s = n.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, ''); return s || 'p' + [...n].map(c => c.codePointAt(0).toString(16)).join(''); };
const loginFor = id => id.includes('@') ? id.trim() : slug(id) + NOMAIL;
const real = u => u?.email && !u.email.endsWith(NOMAIL) ? u.email : null;
const doc = p => F.doc(db, p), read = async p => { const d = await F.getDoc(doc(p)); return d.exists() ? d.data() : null; };

const SAY = {
  'auth/invalid-credential': "That name and password don't match. Sign in with your email. If you joined without one, use your name.",
  'auth/email-already-in-use': 'That name or email already has an account. Sign in instead, or choose a different name.',
  'auth/invalid-email': "That email doesn't look right.",
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
  'auth/network-request-failed': "Can't connect. Check your internet and try again.",
  'permission-denied': "That wasn't allowed. The game may have just started, or the invite code may be wrong."
};
export const explain = e => SAY[e.code] || SAY['auth/' + e.code] || e.message || 'Something went wrong. Try again.';

let S, changed, stops = [], busy = false;
const stop = () => { stops.forEach(f => f()); stops = []; };
const on = (ref, f) => stops.push(F.onSnapshot(ref, s => { f(s); changed(); }, e => { S.error = explain(e); changed(); }));
const all = s => Object.fromEntries(s.docs.map(d => [d.id, d.data()]));

async function enter(u) {
  stop();
  if (u && !u.emailVerified) await u.reload().catch(() => {});
  S.user = u ? { uid: u.uid, email: real(u), confirmed: u.emailVerified } : null; S.entries = {}; S.error = '';
  try { S.pool = await read('config/pool'); } catch (e) { S.error = explain(e); }
  if (!u) { S.stage = S.error ? 'error' : S.pool ? 'out' : 'setup'; return changed(); }
  if (!S.pool) { S.stage = 'setup'; return changed(); }
  const me = await read('players/' + u.uid).catch(() => null);
  if (!me) { S.stage = 'finish'; return changed(); }
  if (me.active === false) { S.stage = 'removed'; return changed(); }
  S.stage = 'in';
  const open = new Set();
  on(doc('config/pool'), s => S.pool = s.data());
  on(F.collection(db, 'players'), s => S.players = all(s));
  on(F.collection(db, 'results'), s => S.results = all(s));
  on(F.collection(db, 'ideas'), s => S.ideas = all(s));
  // Newest 40 messages. If the chat rules aren't published yet, only the chat is affected.
  stops.push(F.onSnapshot(F.query(F.collection(db, 'chat'), F.orderBy('at', 'desc'), F.limit(40)), s => {
    S.chat = s.docs.map(d => { const x = d.data({ serverTimestamps: 'estimate' }); return { id: d.id, t: x.t, uid: x.uid, at: x.at.toMillis() }; }).reverse(); S.chatOff = false; changed();
  }, () => { S.chatOff = true; changed(); }));
  on(doc('teams/current'), s => S.teams = s.data() || {});
  on(doc('status/bot'), s => S.bot = s.data()?.at || 0);
  on(F.collection(db, 'weeks'), s => {
    S.weeks = all(s); S.loaded = true;
    for (const [id, w] of Object.entries(S.weeks)) if (!open.has(id) && w.starts.at(-1) > Date.now() - 12096e5) {
      open.add(id);
      on(doc(`weeks/${id}/entries/${u.uid}`), d => { if (!d.metadata.hasPendingWrites && !S.saving) S.entries[id + '/' + u.uid] = d.data() || emptyEntry(); });
    }
  });
}
const join = async (u, name, code) => {
  await F.setDoc(doc('joins/' + u.uid), { code: code.trim().toUpperCase() });
  const taken = (await F.getDocs(F.collection(db, 'players'))).docs.some(d => d.id !== u.uid && slug(d.data().name) === slug(name));
  if (taken) throw new Error('Someone is already using that name. Try adding a last initial.');
  await F.setDoc(doc('players/' + u.uid), { name: name.trim(), active: true, at: Date.now() });
};
const quietly = async f => { busy = true; try { return await f(); } finally { busy = false; await enter(auth.currentUser); } };

export const backend = {
  start(state, cb) { S = state; changed = cb; A.onAuthStateChanged(auth, u => { if (!busy) enter(u); }); },
  now: () => Date.now(),
  signIn: (id, pin) => A.signInWithEmailAndPassword(auth, loginFor(id), pin),
  signOut: () => A.signOut(auth),
  join: ({ name, email, pin, code }) => quietly(async () => {
    const u = auth.currentUser || (await A.createUserWithEmailAndPassword(auth, email, pin)).user;
    await join(u, name, code);
    if (real(u) && !u.emailVerified) A.sendEmailVerification(u).catch(() => {});
  }),
  setup: ({ name, email, pin, title, code }) => quietly(async () => {
    const u = auth.currentUser || (await A.createUserWithEmailAndPassword(auth, email, pin)).user;
    if (!await read('config/pool')) await F.setDoc(doc('config/pool'), { name: title, admins: [u.uid], ...S.newPool });
    await F.setDoc(doc('config/private'), { code });
    await join(u, name, code);
    if (!u.emailVerified) A.sendEmailVerification(u).catch(() => {});
  }),
  confirm: () => A.sendEmailVerification(auth.currentUser),
  forgot: email => A.sendPasswordResetEmail(auth, email),
  async addEmail(email, pin) {
    const u = auth.currentUser;
    await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, pin));
    await A.verifyBeforeUpdateEmail(u, email);
  },
  async changePin(old, pin) {
    const u = auth.currentUser;
    await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, old));
    await A.updatePassword(u, pin);
  },
  saveEntry: (w, uid, e) => F.setDoc(doc(`weeks/${w}/entries/${uid}`), cleanEntry(S.weeks[w], e)),
  getEntry: async (w, uid) => await read(`weeks/${w}/entries/${uid}`) || emptyEntry(),
  entries: async w => all(await F.getDocs(F.collection(db, `weeks/${w}/entries`))),
  savePool: v => F.updateDoc(doc('config/pool'), v),
  saveWeek: (w, v) => F.updateDoc(doc('weeks/' + w), v),
  // The invite code and the email list. Only the commissioner can read these.
  getPrivate: async () => await read('config/private') || {},
  setCode: code => F.setDoc(doc('config/private'), { code }, { merge: true }),
  setActive: (uid, active) => F.updateDoc(doc('players/' + uid), { active }),
  resetPin: (uid, pin) => F.setDoc(doc('resets/' + uid), { pin }),
  addIdea: t => F.addDoc(F.collection(db, 'ideas'), { t, uid: S.user.uid, at: Date.now(), v: { [S.user.uid]: true } }),
  vote: (id, yes) => F.updateDoc(doc('ideas/' + id), { ['v.' + S.user.uid]: yes ? true : F.deleteField() }),
  say: t => F.addDoc(F.collection(db, 'chat'), { t, uid: S.user.uid, at: F.serverTimestamp() }),
  unsay: id => F.deleteDoc(doc('chat/' + id)),
  delIdea: id => F.deleteDoc(doc('ideas/' + id))
};
