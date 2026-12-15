import { useEffect } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { firebaseConfig, useEmulators } from '../config';
import { transactionsCol } from './data';
import { roundMoney } from './money';
import { matchCategory } from '../../functions/match.js';
import { merchantsRef, pendingCol } from './pending';

// Automatic spending from Apple Pay.
//
// An iPhone Shortcuts automation ("When I tap any Wallet card") posts each payment's amount and
// merchant to a private inbox: autoKeys/{key}/inbox. The key is a long random id that only the
// person's own phone knows, so no password goes into the Shortcut. Whenever Capped is open it
// turns waiting payments into spending in the chosen group and empties the inbox. When the shop
// doesn't clearly belong to one category, the payment waits in users/{uid}/pending and the app asks.

const keysCol = collection(db, 'autoKeys');
const inboxCol = (key) => collection(db, 'autoKeys', key, 'inbox');

function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function watchAutoKey(uid, onChange) {
  return onSnapshot(
    query(keysCol, where('uid', '==', uid)),
    (snap) => onChange(snap.docs[0] ? { id: snap.docs[0].id, ...snap.docs[0].data() } : null),
    () => onChange(null),
  );
}

export async function createAutoKey(uid, groupId) {
  const id = randomKey();
  await setDoc(doc(keysCol, id), { uid, groupId, createdAt: serverTimestamp() });
  return id;
}

export function updateAutoKey(id, patch) {
  return updateDoc(doc(keysCol, id), patch);
}

// Turning it off deletes the key, so the Shortcut's address stops working at once.
export async function deleteAutoKey(id) {
  const waiting = await getDocs(inboxCol(id));
  await Promise.all(waiting.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(keysCol, id));
}

// The address and body the Shortcut sends. Firestore's REST API wants each field typed.
export function shortcutRequest(key) {
  const base = useEmulators
    ? `http://${window.location.hostname}:8080/v1`
    : 'https://firestore.googleapis.com/v1';
  const url = `${base}/projects/${firebaseConfig.projectId}/databases/(default)/documents/autoKeys/${key}/inbox?key=${firebaseConfig.apiKey}`;
  return {
    url,
    body: { fields: { amount: { stringValue: 'Amount' }, merchant: { stringValue: 'Merchant' }, at: { stringValue: 'Current Date' } } },
  };
}

// Wallet amounts arrive as text such as "$1,234.56", "₱1,234.56" or "1.234,56 €".
export function parseAmount(text) {
  let s = String(text ?? '').replace(/[^\d.,]/g, '');
  if (!s) return 0;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    // Both appear: the later one is the decimal point.
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma !== -1) {
    // Only commas: "12,50" is a decimal, "1,250" is thousands.
    s = /,\d{1,2}$/.test(s) && s.split(',').length === 2 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if ((s.match(/\./g) || []).length > 1) {
    s = s.replace(/\./g, ''); // "1.234.567"
  }
  const n = roundMoney(Number(s));
  return Number.isFinite(n) && n > 0 && n < 1e9 ? n : 0;
}

// Moves one payment from the inbox into the group's spending. A transaction, so two open copies
// of the app never add the same payment twice.
async function takePayment(key, itemRef, uid, categories, memory) {
  await runTransaction(db, async (tx) => {
    const item = await tx.get(itemRef);
    if (!item.exists()) return;
    const data = item.data();
    tx.delete(itemRef);
    const amount = parseAmount(data.amount);
    if (!amount) return; // unreadable: drop it
    const merchant = String(data.merchant || '').trim().slice(0, 80);
    const when = new Date(String(data.at || '').replace(' at ', ' '));
    const ok = when.getTime() > Date.now() - 400 * 864e5 && when.getTime() < Date.now() + 864e5;
    const at = Timestamp.fromDate(ok ? when : new Date());
    const { categoryId, suggestions } = matchCategory({ merchant, categories, memory });
    if (categoryId) {
      tx.set(doc(transactionsCol(key.groupId), item.id), {
        uid,
        categoryId,
        amount,
        createdAt: at,
        ...(merchant ? { merchant } : {}),
        source: 'apple-pay',
      });
    } else {
      tx.set(doc(pendingCol(uid), item.id), {
        groupId: key.groupId,
        amount,
        currency: null,
        merchant,
        at,
        source: 'apple-pay',
        account: 'Apple Pay',
        reason: suggestions.length ? 'several' : 'no-match',
        suggestions,
        createdAt: serverTimestamp(),
      });
    }
  });
}

// Runs while the app is open: watches the person's inbox and files each payment.
export function useAutoSpendInbox(uid, groups) {
  const groupIds = (groups || []).map((g) => g.id).join(',');
  useEffect(() => {
    if (!uid || !groupIds) return undefined;
    let stopInbox = () => {};
    const stopKey = watchAutoKey(uid, (key) => {
      stopInbox();
      stopInbox = () => {};
      if (!key) return;
      if (!groupIds.split(',').includes(key.groupId)) return;
      let busy = Promise.resolve();
      stopInbox = onSnapshot(
        inboxCol(key.id),
        (snap) => {
          if (snap.empty) return;
          busy = busy.then(async () => {
            const [cats, remembered] = await Promise.all([
              getDocs(collection(db, 'groups', key.groupId, 'categories')),
              getDoc(merchantsRef(uid)).catch(() => null),
            ]);
            const categories = cats.docs.map((d) => ({ id: d.id, ...d.data() }));
            const memory = remembered?.data()?.byGroup?.[key.groupId] || {};
            for (const d of snap.docs) {
              try {
                await takePayment(key, d.ref, uid, categories, memory);
              } catch {
                // Left in the inbox; tried again next time.
              }
            }
          });
        },
        () => {},
      );
    });
    return () => {
      stopKey();
      stopInbox();
    };
  }, [uid, groupIds]);
}
