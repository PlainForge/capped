import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { hashPassword, randomCode } from './util';
import { roundMoney } from './money';

export const groupRef = (gid) => doc(db, 'groups', gid);
export const userRef = (uid) => doc(db, 'users', uid);
export const categoriesCol = (gid) => collection(db, 'groups', gid, 'categories');
export const transactionsCol = (gid) => collection(db, 'groups', gid, 'transactions');
// Private to the user: their profile income, which other people must not see.
export const financeRef = (uid) => doc(db, 'users', uid, 'private', 'finance');

const cleanBase = (base) => (base?.amount > 0 ? { amount: base.amount, per: base.per || 'month' } : null);

export async function getProfileIncome(uid) {
  try {
    const snap = await getDoc(financeRef(uid));
    return cleanBase(snap.data()?.income);
  } catch {
    return null;
  }
}

// Save the profile income and copy it to every group the user is in.
export async function setProfileIncome(uid, base, groups = []) {
  const income = cleanBase(base);
  await setDoc(financeRef(uid), { income });
  const batch = writeBatch(db);
  groups.forEach((g) =>
    batch.update(groupRef(g.id), { [`profileIncomes.${uid}`]: income ?? deleteField() }),
  );
  if (groups.length) await batch.commit();
}

// `income` is this group's own amount (null to use the profile income, `profileIncome`).
export async function createGroup(uid, { name, currency, timeframe, maxMembers, income, profileIncome, resetAt }) {
  const base = cleanBase(profileIncome);
  // The join code doc fails to write if the code is taken, so retry with a new one.
  for (let attempt = 0; attempt < 4; attempt++) {
    const ref = doc(collection(db, 'groups'));
    const code = randomCode();
    const batch = writeBatch(db);
    batch.set(ref, {
      name: name.trim(),
      ownerId: uid,
      members: [uid],
      maxMembers,
      currency,
      timeframe,
      periodStartAt: Timestamp.now(),
      resetAt: timeframe === 'date' && resetAt ? Timestamp.fromDate(resetAt) : null,
      code,
      hasPassword: false,
      incomes: typeof income === 'number' ? { [uid]: income } : {},
      profileIncomes: base ? { [uid]: base } : {},
      createdAt: serverTimestamp(),
    });
    batch.set(doc(ref, 'secret', 'config'), { passwordHash: '' });
    batch.set(doc(db, 'joinCodes', code), { groupId: ref.id, name: name.trim(), hasPassword: false });
    try {
      await batch.commit();
      return ref.id;
    } catch (err) {
      if (err.code !== 'permission-denied' || attempt === 3) throw err;
    }
  }
}

export async function lookupCode(code) {
  const snap = await getDoc(doc(db, 'joinCodes', code));
  if (!snap.exists()) return null;
  return { code, ...snap.data() };
}

export async function joinGroup(uid, { groupId, hasPassword }, password) {
  // Already a member? Reading the group only succeeds for members.
  try {
    const existing = await getDoc(groupRef(groupId));
    if (existing.exists()) return groupId;
  } catch {
    /* not a member yet */
  }
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', groupId, 'joins', uid), {
    passwordHash: hasPassword ? await hashPassword(groupId, password) : '',
    at: serverTimestamp(),
  });
  batch.update(groupRef(groupId), { members: arrayUnion(uid) });
  try {
    await batch.commit();
  } catch (err) {
    if (err.code === 'permission-denied') {
      throw new Error(hasPassword ? 'Wrong password, or the group is full.' : 'This group is full.');
    }
    throw err;
  }
  const base = await getProfileIncome(uid);
  if (base) updateDoc(groupRef(groupId), { [`profileIncomes.${uid}`]: base }).catch(() => {});
  return groupId;
}

export function updateGroup(gid, patch) {
  return updateDoc(groupRef(gid), patch);
}

// Start a fresh budget period now (for groups that don't reset on a schedule).
export function resetPeriod(gid) {
  return updateDoc(groupRef(gid), { periodStartAt: Timestamp.now() });
}

export function setResetDate(gid, date) {
  return updateDoc(groupRef(gid), { resetAt: Timestamp.fromDate(date) });
}

export async function renameGroup(group, name) {
  await updateDoc(groupRef(group.id), { name });
  if (group.ownerId && group.code) {
    // Only the owner may update the join code preview; ignore failures for others.
    updateDoc(doc(db, 'joinCodes', group.code), { name }).catch(() => {});
  }
}

export async function setGroupPassword(group, password) {
  const passwordHash = password ? await hashPassword(group.id, password) : '';
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', group.id, 'secret', 'config'), { passwordHash });
  batch.update(groupRef(group.id), { hasPassword: Boolean(password) });
  batch.update(doc(db, 'joinCodes', group.code), { hasPassword: Boolean(password) });
  await batch.commit();
}

// A number sets this person's own income for the group; null goes back to the profile income.
export function setIncome(gid, uid, amount) {
  return updateDoc(groupRef(gid), {
    [`incomes.${uid}`]: typeof amount === 'number' ? amount : deleteField(),
  });
}

export function removeMember(gid, uid) {
  return updateDoc(groupRef(gid), {
    members: arrayRemove(uid),
    [`incomes.${uid}`]: deleteField(),
    [`profileIncomes.${uid}`]: deleteField(),
  });
}

export async function deleteGroup(group) {
  const gid = group.id;
  const subs = ['categories', 'transactions', 'joins'];
  for (const name of subs) {
    const snap = await getDocs(collection(db, 'groups', gid, name));
    for (let i = 0; i < snap.docs.length; i += 450) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', gid, 'secret', 'config'));
  batch.delete(doc(db, 'joinCodes', group.code));
  batch.delete(groupRef(gid));
  await batch.commit();
}

// A category can take its budget from a list (subscriptions, bills): items[{ id, name, amount,
// addedBy, addedAt }], and its budget is always their total.
export const itemsTotal = (items) => roundMoney((items || []).reduce((s, i) => s + (Number(i.amount) || 0), 0));
const itemId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).replace(/-/g, '').slice(0, 10);
export const newItem = (uid, name, amount) => ({ id: itemId(), name: name.trim().slice(0, 40), amount: roundMoney(amount), addedBy: uid, addedAt: Date.now() });

export function saveCategory(gid, { id, name, budget, description, icon, iconColor, color, order, itemized, items }) {
  const data = {
    name: name.trim(),
    budget,
    description: description.trim(),
    icon: icon || 'tag',
    iconColor: iconColor || 'blue',
    color: color || null,
    itemized: Boolean(itemized),
  };
  if (!id) {
    const list = itemized ? items || [] : [];
    return addDoc(categoriesCol(gid), {
      ...data,
      ...(itemized ? { items: list, budget: itemsTotal(list) } : {}),
      order: order ?? Date.now(),
      createdAt: serverTimestamp(),
    });
  }
  if (!itemized) return updateDoc(doc(categoriesCol(gid), id), data);
  // The list may have changed meanwhile (anyone can add to it): total it as it is now.
  return runTransaction(db, async (tx) => {
    const ref = doc(categoriesCol(gid), id);
    const snap = await tx.get(ref);
    tx.update(ref, { ...data, budget: itemsTotal(snap.data()?.items) });
  });
}

// Adds to or takes from a category's list, keeping its budget the list's total.
function changeItems(gid, cid, change) {
  return runTransaction(db, async (tx) => {
    const ref = doc(categoriesCol(gid), cid);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('That category was deleted.');
    const items = change(snap.data().items || []);
    tx.update(ref, { items, ...(snap.data().itemized ? { budget: itemsTotal(items) } : {}) });
  });
}
export const addCategoryItem = (gid, cid, item) => changeItems(gid, cid, (items) => [...items, item]);
export const removeCategoryItem = (gid, cid, id) => changeItems(gid, cid, (items) => items.filter((i) => i.id !== id));
export const updateCategoryItem = (gid, cid, id, patch) =>
  changeItems(gid, cid, (items) =>
    items.map((i) => (i.id === id ? { ...i, ...(patch.name != null ? { name: patch.name.trim().slice(0, 40) } : {}), ...(patch.amount != null ? { amount: roundMoney(patch.amount) } : {}) } : i)),
  );

export function deleteCategory(gid, id) {
  return deleteDoc(doc(categoriesCol(gid), id));
}

// extra: { itemId, itemName } when it's an item from the category's list.
export function addSpending(gid, uid, categoryId, amount, date, extra = {}) {
  return addDoc(transactionsCol(gid), {
    ...extra,
    uid,
    categoryId,
    amount,
    createdAt: date ? Timestamp.fromDate(date) : Timestamp.now(),
  });
}

// Move your own entry to another category (and item), e.g. an automatic one that landed in Flex.
export function moveTransaction(gid, id, categoryId, item) {
  return updateDoc(doc(transactionsCol(gid), id), {
    categoryId,
    itemId: item?.id || deleteField(),
    itemName: item?.name || deleteField(),
    autoFlex: deleteField(),
  });
}

export function deleteTransaction(gid, id) {
  return deleteDoc(doc(transactionsCol(gid), id));
}

export function updateProfile(uid, patch) {
  return updateDoc(userRef(uid), patch);
}
