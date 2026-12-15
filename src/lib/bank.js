import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { app, db } from '../firebase';
import { useEmulators } from '../config';

// Linking bank accounts through Plaid. The Plaid keys stay on the server (functions/index.js);
// the app only gets a short-lived Link token and hands Plaid's one-time public token back.

let functions;
async function call(name, data) {
  const mod = await import('firebase/functions');
  if (!functions) {
    functions = mod.getFunctions(app, 'us-central1');
    if (useEmulators) mod.connectFunctionsEmulator(functions, window.location.hostname, 5001);
  }
  try {
    const res = await mod.httpsCallable(functions, name, { timeout: 120000 })(data);
    return res.data;
  } catch (e) {
    throw bankError(e);
  }
}

// What a failed call means, in words.
function bankError(e) {
  const code = String(e?.code || '').replace('functions/', '');
  if (code === 'not-found' && /not found/i.test(e?.message || '') && !/bank/i.test(e?.message || ''))
    return new Error('Bank linking isn’t set up on the server yet. The Cloud Functions need deploying (see README).');
  if (code === 'internal' && /internal/i.test(e?.message || ''))
    return new Error('Bank linking isn’t working on the server right now. If it was just set up, check the Plaid keys (see README).');
  if (code === 'unavailable' && !e?.message) return new Error('You seem to be offline. Try again when you’re connected.');
  return new Error(String(e?.message || 'Something went wrong.').replace(/\s*\[\d{3}\]$/, ''));
}

export function watchBanks(uid, onChange) {
  return onSnapshot(
    collection(db, 'users', uid, 'banks'),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onChange([]),
  );
}

export const setBankGroup = (uid, itemId, groupId) => updateDoc(doc(db, 'users', uid, 'banks', itemId), { groupId });
export const syncBanks = (itemId) => call('plaidSync', itemId ? { itemId } : {});
export const unlinkBank = (itemId) => call('plaidUnlink', { itemId });

// ---------- Plaid Link ----------

let linkScript;
function loadLink() {
  if (window.Plaid) return Promise.resolve(window.Plaid);
  linkScript ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js';
    s.async = true;
    s.onload = () => resolve(window.Plaid);
    s.onerror = () => {
      linkScript = null;
      reject(new Error('Couldn’t load the bank sign-in. Check your connection and try again.'));
    };
    document.head.appendChild(s);
  });
  return linkScript;
}

// Opens Plaid's sign-in. Resolves with the public token, or null if the person closed it.
async function openLink(token, receivedRedirectUri) {
  const Plaid = await loadLink();
  return new Promise((resolve, reject) => {
    const handler = Plaid.create({
      token,
      ...(receivedRedirectUri ? { receivedRedirectUri } : {}),
      onSuccess: (publicToken) => {
        handler.destroy();
        resolve(publicToken);
      },
      onExit: (err) => {
        handler.destroy();
        if (err?.display_message) reject(new Error(err.display_message));
        else resolve(null);
      },
    });
    handler.open();
  });
}

// Banks that sign in on their own site (OAuth) send the person back to /plaid-oauth; this is
// what that page needs to carry on.
const RESUME = 'capped-plaid-link';

// Link a new bank: its spending goes to `groupId` from today on.
export async function linkBank(groupId) {
  const { linkToken } = await call('plaidLinkToken', {});
  localStorage.setItem(RESUME, JSON.stringify({ linkToken, groupId }));
  const publicToken = await openLink(linkToken);
  localStorage.removeItem(RESUME);
  if (!publicToken) return null;
  return call('plaidExchange', { publicToken, groupId, tzOffset: new Date().getTimezoneOffset() });
}

// Sign in to a linked bank again (when the bank asks for it). Then fetch what was missed.
export async function reconnectBank(itemId) {
  const { linkToken } = await call('plaidLinkToken', { itemId });
  localStorage.setItem(RESUME, JSON.stringify({ linkToken, itemId }));
  const ok = await openLink(linkToken);
  localStorage.removeItem(RESUME);
  if (!ok) return null;
  return syncBanks(itemId);
}

// On /plaid-oauth, after the bank's own site.
export async function resumeLink() {
  const saved = JSON.parse(localStorage.getItem(RESUME) || 'null');
  if (!saved?.linkToken) return null;
  const publicToken = await openLink(saved.linkToken, window.location.href);
  localStorage.removeItem(RESUME);
  if (!publicToken) return null;
  if (saved.itemId) return syncBanks(saved.itemId);
  return call('plaidExchange', { publicToken, groupId: saved.groupId, tzOffset: new Date().getTimezoneOffset() });
}

// Each time the app opens (at most every 30 minutes): fetch anything Plaid's webhook hasn't sent.
const LAST_SYNC = 'capped-bank-sync';
export function syncOnOpen() {
  const last = Number(localStorage.getItem(LAST_SYNC) || 0);
  if (Date.now() - last < 30 * 60000) return;
  localStorage.setItem(LAST_SYNC, String(Date.now()));
  syncBanks().catch(() => {});
}
