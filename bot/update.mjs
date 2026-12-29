import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { feed } from './nhl.mjs';
import { run } from './run.mjs';

if (!process.env.FIREBASE_KEY) { console.log('::warning::No FIREBASE_KEY secret yet. See README, step 5.'); process.exit(0); }
let key;
try { key = JSON.parse(process.env.FIREBASE_KEY); } catch { console.error('FIREBASE_KEY is not valid. Paste the whole contents of the key file, from { to }.'); process.exit(1); }
initializeApp({ credential: cert(key) });
const fs = getFirestore(), auth = getAuth();
const db = {
  get: async p => { const d = await fs.doc(p).get(); return d.exists ? d.data() : null; },
  list: async p => Object.fromEntries((await fs.collection(p).get()).docs.map(d => [d.id, d.data()])),
  set: (p, v) => fs.doc(p).set(v),
  update: (p, v) => fs.doc(p).update(v),
  del: p => fs.doc(p).delete()
};
const emails = async () => {
  const out = {};
  for (let page; ;) {
    const r = await auth.listUsers(1000, page);
    for (const u of r.users) if (u.email && !u.email.endsWith('@players.example.com')) out[u.uid] = { e: u.email, ok: u.emailVerified };
    if (!(page = r.pageToken)) return out;
  }
};
console.log('Result:', await run({ db, get: feed, emails, setPin: (uid, password) => auth.updateUser(uid, { password }) }));
process.exit(0);
