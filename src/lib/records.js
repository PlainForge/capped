import { collection, doc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { categoriesCol, groupRef, transactionsCol } from './data';
import { budgetedTotal, FLEX_ID, flexCategory, spendingByCategory } from './flex';
import { groupIncome } from './income';
import { roundMoney } from './money';
import { periodEnd, periodStart, toDate } from './period';

// Records: every finished budget cycle is saved under groups/{gid}/periods/{start ms} with what
// was budgeted and spent, so the group can look back after its numbers reset.
//
// A "Reset now" saves the cycle right before resetting. Scheduled resets (a day, week, month or
// year ending, or the chosen reset date passing) happen without anyone writing anything, so the
// first member to open the group afterwards saves the cycles that finished (up to the last 12).
// groups/{gid}.archivedUntil marks how far that has got. The id is the cycle's start, so two
// members saving the same cycle at once just write the same record.

export const periodsCol = (gid) => collection(db, 'groups', gid, 'periods');
const MAX_CATCH_UP = 12;

async function spendingBetween(gid, start, end) {
  const snap = await getDocs(
    query(transactionsCol(gid), where('createdAt', '>=', Timestamp.fromDate(start)), where('createdAt', '<', Timestamp.fromDate(end))),
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// The record for one cycle, from its spending and the categories' budgets.
export function buildRecord(group, categories, transactions, start, end) {
  const spentBy = spendingByCategory(transactions);
  const members = {};
  transactions.forEach((t) => {
    members[t.uid] = roundMoney((members[t.uid] || 0) + (Number(t.amount) || 0));
  });
  const spent = roundMoney(transactions.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const inCategories = roundMoney(categories.reduce((s, c) => s + (spentBy[c.id] || 0), 0));
  const flex = flexCategory(categories, group);
  return {
    start: Timestamp.fromDate(start),
    end: Timestamp.fromDate(end),
    timeframe: group.timeframe,
    currency: group.currency || 'USD',
    income: groupIncome(group),
    budgeted: budgetedTotal(categories),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon || null,
      iconColor: c.iconColor || null,
      color: c.color || null,
      budget: Number(c.budget) || 0,
      spent: spentBy[c.id] || 0,
    })),
    flex: { budget: flex.budget, spent: spentBy[FLEX_ID] || 0 },
    // Spending in categories deleted since.
    other: Math.max(0, roundMoney(spent - inCategories - (spentBy[FLEX_ID] || 0))),
    spent,
    entries: transactions.length,
    members,
  };
}

async function saveCycle(group, uid, start, end, reason) {
  if (!(end > start)) return;
  const [catSnap, transactions] = await Promise.all([getDocs(categoriesCol(group.id)), spendingBetween(group.id, start, end)]);
  const categories = catSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const record = buildRecord(group, categories, transactions, start, end);
  await setDoc(doc(periodsCol(group.id), String(start.getTime())), {
    ...record,
    reason,
    savedBy: uid,
    savedAt: serverTimestamp(),
  });
}

// "Reset now": save the cycle so far, then start a new one.
export async function saveAndReset(group, uid) {
  const now = new Date();
  await saveCycle(group, uid, periodStart(group, now), now, 'reset');
  await updateDoc(groupRef(group.id), { periodStartAt: Timestamp.fromDate(now), archivedUntil: Timestamp.fromDate(now) });
}

// Cycles that ended on schedule and haven't been saved yet, oldest first.
export function unsavedCycles(group, now = new Date()) {
  const saved = toDate(group.archivedUntil);
  const created = toDate(group.createdAt);
  if (group.timeframe === 'manual') return [];
  if (group.timeframe === 'date') {
    const reset = toDate(group.resetAt);
    if (!reset || now < reset || (saved && saved >= reset)) return [];
    const start = toDate(group.periodStartAt) || created;
    return start && start < reset ? [{ start, end: reset }] : [];
  }
  const current = periodStart(group, now);
  const floor = saved || (created ? periodStart(group, created) : null);
  if (!floor || floor >= current) return [];
  const cycles = [];
  let end = current;
  while (cycles.length < MAX_CATCH_UP) {
    const start = periodStart(group, new Date(end.getTime() - 1));
    if (start < floor) break;
    cycles.unshift({ start, end });
    end = start;
  }
  return cycles;
}

const inFlight = new Set();

// Save any cycles that finished on schedule. Safe to call often: it does nothing when there's
// nothing to save, and each group is only worked on once at a time.
export async function saveFinishedCycles(group, uid) {
  const cycles = unsavedCycles(group);
  if (!cycles.length || inFlight.has(group.id)) return;
  inFlight.add(group.id);
  try {
    for (const { start, end } of cycles) await saveCycle(group, uid, start, end, 'schedule');
    await updateDoc(groupRef(group.id), { archivedUntil: Timestamp.fromDate(cycles[cycles.length - 1].end) });
  } finally {
    inFlight.delete(group.id);
  }
}

// Pick the next reset date. If the last one has passed, its cycle is saved first and the new
// cycle starts on that date.
export async function chooseResetDate(group, uid, date) {
  const reset = toDate(group.resetAt);
  const patch = { resetAt: Timestamp.fromDate(date) };
  if (group.timeframe === 'date' && reset && reset <= new Date()) {
    await saveFinishedCycles(group, uid);
    patch.periodStartAt = Timestamp.fromDate(reset);
  }
  await updateDoc(groupRef(group.id), patch);
}

// A short name for a cycle: "December 2026", "Dec 7 – 13", "Dec 11", "2026" or a date range.
export function cycleLabel(timeframe, start, end) {
  const s = toDate(start);
  const e = end ? toDate(end) : null;
  const sameYear = s.getFullYear() === new Date().getFullYear();
  const day = (d, year) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
  if (timeframe === 'month') return s.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (timeframe === 'year') return String(s.getFullYear());
  if (timeframe === 'day') return day(s, !sameYear);
  if (!e) return `Since ${day(s, !sameYear)}`;
  const last = new Date(e.getTime() - 1); // the end is exclusive
  if (last.toDateString() === s.toDateString()) return day(s, !sameYear);
  return `${day(s, false)} – ${day(last, !sameYear || last.getFullYear() !== s.getFullYear())}`;
}

// The current cycle's end for labels (null when it has none).
export const currentEnd = (group) => periodEnd(group);
