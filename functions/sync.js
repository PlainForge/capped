import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { matchCategory } from './match.js';

// Where things live:
//   plaidItems/{itemId}           server only: uid, accessToken, cursor (no client can read it)
//   users/{uid}/banks/{itemId}    what the app shows: institution, accounts, groupId, since, status
//   users/{uid}/pending/{id}      payments waiting for the person to pick a category
//   groups/{gid}/transactions/plaid_{transactionId}   filed spending (the id makes filing idempotent)

// Money that isn't spending: income, moving money between your own accounts, paying a credit card.
const NOT_SPENDING = new Set(['INCOME', 'TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS']);

const pad = (n) => String(n).padStart(2, '0');
export function localDay(date, tzOffset = 0) {
  const d = new Date(date.getTime() - tzOffset * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// When it happened: Plaid's exact time if it has one, otherwise noon that day where the person lives.
function whenOf(t, tzOffset) {
  const exact = t.authorized_datetime || t.datetime;
  if (exact) return new Date(exact);
  const [y, m, d] = String(t.authorized_date || t.date).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12) + tzOffset * 60000);
}

// Sorts one batch of Plaid transactions: file, ask, or skip. Pure, so it's easy to test.
// A payment whose category isn't clear is filed in Flex (autoFlex marks it, so the app can offer to
// move it). Only a payment in another currency than the group's is asked about: adding it as it is
// would put the wrong amount on the budget.
export function planTransactions({ transactions, since, currency, categories, memory, tzOffset = 0 }) {
  const file = [];
  const ask = [];
  for (const t of transactions) {
    if (t.pending) continue; // added once it posts, so it isn't counted twice
    const amount = Math.round(Number(t.amount) * 100) / 100;
    if (!(amount > 0)) continue; // refunds and deposits
    if (NOT_SPENDING.has(t.personal_finance_category?.primary)) continue;
    const day = String(t.authorized_date || t.date || '');
    if (since && day < since) continue; // only from the day the bank was linked
    const merchant = String(t.merchant_name || t.name || '').trim().slice(0, 80);
    const at = whenOf(t, tzOffset);
    const txCurrency = t.iso_currency_code || t.unofficial_currency_code || null;
    const base = { id: `plaid_${t.transaction_id}`, amount, merchant, at, account: t.account_id, currency: txCurrency };
    const match = matchCategory({ merchant, pfc: t.personal_finance_category, categories, memory, amount });
    if (txCurrency && currency && txCurrency !== currency) {
      ask.push({ ...base, reason: 'currency', suggestions: match.categoryId ? [match.categoryId] : match.suggestions });
      continue;
    }
    file.push({
      ...base,
      categoryId: match.categoryId || 'flex',
      ...(match.itemId ? { itemId: match.itemId, itemName: match.itemName } : {}),
      ...(match.categoryId ? {} : { autoFlex: true }),
    });
  }
  return { file, ask };
}

// Pulls everything new for one bank login from Plaid and files or queues it.
export async function syncItem(db, plaid, itemId) {
  const itemRef = db.doc(`plaidItems/${itemId}`);
  const item = (await itemRef.get()).data();
  if (!item) return { filed: 0, asked: 0 };
  const bankRef = db.doc(`users/${item.uid}/banks/${itemId}`);
  const bank = (await bankRef.get()).data() || {};

  const group = bank.groupId ? (await db.doc(`groups/${bank.groupId}`).get()).data() : null;
  if (!group || !(group.members || []).includes(item.uid)) {
    // Keep the cursor where it is, so nothing is lost while no group is chosen.
    await bankRef.set({ status: 'choose-group', lastTry: FieldValue.serverTimestamp() }, { merge: true });
    return { filed: 0, asked: 0 };
  }

  // Read every change since the last cursor. If Plaid's data changes mid-way, start again.
  let cursor = item.cursor || undefined;
  let added = [];
  let removed = [];
  for (let attempt = 0; ; attempt++) {
    added = [];
    removed = [];
    let next = item.cursor || undefined;
    try {
      for (;;) {
        const { data } = await plaid.transactionsSync({ access_token: item.accessToken, cursor: next, count: 500 });
        added.push(...data.added, ...data.modified);
        removed.push(...data.removed);
        next = data.next_cursor;
        if (!data.has_more) break;
      }
      cursor = next;
      break;
    } catch (e) {
      const code = e?.response?.data?.error_code;
      if (code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION' && attempt < 3) continue;
      const status = code === 'ITEM_LOGIN_REQUIRED' ? 'login-required' : 'error';
      await bankRef.set(
        { status, error: code || 'unknown', lastTry: FieldValue.serverTimestamp() },
        { merge: true },
      );
      return { filed: 0, asked: 0, error: code || 'unknown' };
    }
  }

  const gid = bank.groupId;
  const [catSnap, memorySnap] = await Promise.all([
    db.collection(`groups/${gid}/categories`).get(),
    db.doc(`users/${item.uid}/private/merchants`).get(),
  ]);
  const categories = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const memory = memorySnap.data()?.byGroup?.[gid] || {};
  const accounts = Object.fromEntries((bank.accounts || []).map((a) => [a.id, a]));
  const { file, ask } = planTransactions({
    transactions: added,
    since: bank.since,
    currency: group.currency || 'USD',
    categories,
    memory,
    tzOffset: bank.tzOffset || 0,
  });

  const accountLabel = (id) => {
    const a = accounts[id];
    return [bank.institution, a?.mask ? `••${a.mask}` : a?.name].filter(Boolean).join(' ');
  };

  // Never hand out a payment twice: not one already filed, and not one the person already
  // sorted, skipped or deleted (Plaid can send the same transaction again).
  const seen = new Set(item.seen || []);
  const existing = new Set();
  const refs = file.map((f) => db.doc(`groups/${gid}/transactions/${f.id}`));
  for (let i = 0; i < refs.length; i += 300) {
    const snaps = await db.getAll(...refs.slice(i, i + 300));
    snaps.forEach((snap) => snap.exists && existing.add(snap.id));
  }
  const fresh = (x) => !seen.has(x.id) && !existing.has(x.id);
  const toFile = file.filter(fresh);
  const toAsk = ask.filter(fresh);

  const writes = [];
  for (const f of toFile) {
    writes.push((b) =>
      b.set(db.doc(`groups/${gid}/transactions/${f.id}`), {
        uid: item.uid,
        categoryId: f.categoryId,
        amount: f.amount,
        createdAt: Timestamp.fromDate(f.at),
        ...(f.merchant ? { merchant: f.merchant } : {}),
        ...(f.itemId ? { itemId: f.itemId, itemName: f.itemName } : {}),
        ...(f.autoFlex ? { autoFlex: true } : {}),
        source: 'bank',
      }),
    );
  }
  for (const a of toAsk) {
    writes.push((b) =>
      b.set(db.doc(`users/${item.uid}/pending/${a.id}`), {
        groupId: gid,
        amount: a.amount,
        currency: a.currency,
        merchant: a.merchant,
        at: Timestamp.fromDate(a.at),
        source: 'bank',
        itemId,
        account: accountLabel(a.account),
        reason: a.reason,
        suggestions: a.suggestions,
        createdAt: FieldValue.serverTimestamp(),
      }),
    );
  }
  // Plaid takes a transaction back when it changes it (a pending charge that posts comes back new).
  for (const r of removed) {
    const id = `plaid_${r.transaction_id}`;
    writes.push((b) => b.delete(db.doc(`groups/${gid}/transactions/${id}`)));
    writes.push((b) => b.delete(db.doc(`users/${item.uid}/pending/${id}`)));
  }
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    writes.slice(i, i + 400).forEach((w) => w(batch));
    await batch.commit();
  }

  // Remember what was handed out (the last 2,000).
  const keep = [...seen, ...toFile.map((x) => x.id), ...toAsk.map((x) => x.id)].slice(-2000);
  await itemRef.update({ cursor, seen: keep, syncedAt: FieldValue.serverTimestamp() });
  await bankRef.set(
    { status: 'ok', error: FieldValue.delete(), lastSync: FieldValue.serverTimestamp() },
    { merge: true },
  );
  return { filed: toFile.length, asked: toAsk.length };
}
