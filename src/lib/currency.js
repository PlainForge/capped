import { getDocs, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { categoriesCol, groupRef, transactionsCol } from './data';
import { periodsCol } from './records';
import { roundMoney } from './money';
import { hasOwnIncome, scaleIncome } from './income';

// Today's exchange rate from one currency to another (free, no key; only the two codes are sent).
export async function fetchRate(from, to) {
  if (from === to) return 1;
  const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`);
  const json = await res.json();
  const rate = json?.rates?.[to];
  if (json?.result !== 'success' || !(rate > 0)) throw new Error('rate');
  return rate;
}

// Host only: switch the group to another currency and convert its amounts at `rate`:
// every category budget, every spending entry (each keeps a note of the conversion), every saved
// cycle (so records still compare like with like), and each
// member's income in this group. Incomes that came from a member's profile become a group amount
// (converted), so Flex stays right; members can switch back to their profile income later.
export async function convertGroupCurrency(group, to, rate) {
  const conv = (n) => roundMoney((Number(n) || 0) * rate);
  const [cats, spending, cycles] = await Promise.all([
    getDocs(categoriesCol(group.id)),
    getDocs(transactionsCol(group.id)),
    getDocs(periodsCol(group.id)),
  ]);
  const fx = { from: group.currency || 'USD', to, rate, at: serverTimestamp() };

  const writes = [
    ...cats.docs.map((d) => (batch) => batch.update(d.ref, { budget: conv(d.data().budget) })),
    ...spending.docs.map((d) => (batch) => batch.update(d.ref, { amount: conv(d.data().amount), fx })),
    ...cycles.docs.map((d) => (batch) => batch.update(d.ref, convertRecord(d.data(), conv, to, fx))),
  ];
  const incomes = {};
  (group.members || []).forEach((uid) => {
    const amount = hasOwnIncome(group, uid) ? group.incomes[uid] : scaleIncome(group.profileIncomes?.[uid], group);
    if (amount > 0) incomes[uid] = conv(amount);
  });

  // Firestore takes up to 500 writes at a time. The currency itself changes in the last batch,
  // after every amount is converted.
  for (let i = 0; i < writes.length; i += 450) {
    const batch = writeBatch(db);
    writes.slice(i, i + 450).forEach((w) => w(batch));
    await batch.commit();
  }
  const last = writeBatch(db);
  last.update(groupRef(group.id), { currency: to, incomes });
  await last.commit();
}

// A saved cycle with every amount converted.
function convertRecord(r, conv, to, fx) {
  const members = {};
  Object.entries(r.members || {}).forEach(([uid, n]) => {
    members[uid] = conv(n);
  });
  return {
    currency: to,
    income: conv(r.income),
    budgeted: conv(r.budgeted),
    categories: (r.categories || []).map((c) => ({ ...c, budget: conv(c.budget), spent: conv(c.spent) })),
    flex: { budget: conv(r.flex?.budget), spent: conv(r.flex?.spent) },
    other: conv(r.other),
    spent: conv(r.spent),
    members,
    fx,
  };
}
