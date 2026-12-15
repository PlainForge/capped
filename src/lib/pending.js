import { collection, deleteDoc, doc, onSnapshot, orderBy, query, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { transactionsCol } from './data';
import { merchantKey } from '../../functions/match.js';

// Payments from a bank or Apple Pay whose category wasn't clear: users/{uid}/pending.
// The person picks one (or skips it), and can have Capped remember the shop.

export const pendingCol = (uid) => collection(db, 'users', uid, 'pending');
export const merchantsRef = (uid) => doc(db, 'users', uid, 'private', 'merchants');

export function watchPending(uid, onChange) {
  return onSnapshot(
    query(pendingCol(uid), orderBy('at', 'asc')),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    () => onChange([]),
  );
}

// File it as spending in the chosen category, under the same id (so it's never filed twice).
export async function resolvePending(uid, item, categoryId, remember) {
  const batch = writeBatch(db);
  batch.set(doc(transactionsCol(item.groupId), item.id), {
    uid,
    categoryId,
    amount: item.amount,
    createdAt: item.at,
    ...(item.merchant ? { merchant: item.merchant } : {}),
    source: item.source || 'bank',
  });
  batch.delete(doc(pendingCol(uid), item.id));
  const key = merchantKey(item.merchant);
  if (remember && key) {
    batch.set(merchantsRef(uid), { byGroup: { [item.groupId]: { [key]: categoryId } } }, { merge: true });
  }
  await batch.commit();
}

export const skipPending = (uid, id) => deleteDoc(doc(pendingCol(uid), id));
