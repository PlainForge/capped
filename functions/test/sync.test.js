// syncItem against the Firestore emulator, with a stand-in for Plaid.
// Run with: npm run test:functions (from the project folder).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { syncItem } from '../sync.js';

let db;
before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'needs the Firestore emulator');
  initializeApp({ projectId: 'demo-capped-fn' });
  db = getFirestore();
});
after(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-capped-fn/databases/(default)/documents`, { method: 'DELETE' });
});

// Hands out the pages it was given, one call at a time.
function fakePlaid(pages) {
  const calls = [];
  return {
    calls,
    async transactionsSync(req) {
      calls.push(req.cursor ?? null);
      const page = pages.shift();
      if (page instanceof Error) throw page;
      return { data: page };
    },
  };
}
const tx = (id, amount, merchant, extra = {}) => ({
  transaction_id: id,
  amount,
  merchant_name: merchant,
  date: '2026-12-15',
  pending: false,
  iso_currency_code: 'USD',
  account_id: 'acc1',
  ...extra,
});

async function seed() {
  await db.doc('groups/g1').set({ name: 'Home', members: ['u1'], ownerId: 'u1', currency: 'USD' });
  await db.doc('groups/g1/categories/cof').set({ name: 'Coffee', budget: 50 });
  await db.doc('groups/g1/categories/gro').set({ name: 'Groceries', budget: 400 });
  await db.doc('groups/g1/categories/subs').set({ name: 'Streaming', itemized: true, budget: 15.49, items: [{ id: 'n', name: 'Netflix', amount: 15.49 }] });
  await db.doc('plaidItems/item1').set({ uid: 'u1', accessToken: 'access-sandbox-x', cursor: null, seen: [] });
  await db.doc('users/u1/banks/item1').set({
    institution: 'First Platypus Bank',
    accounts: [{ id: 'acc1', name: 'Checking', mask: '0000' }],
    groupId: 'g1',
    since: '2026-12-15',
    tzOffset: 0,
    status: 'ok',
  });
  await db.doc('users/u1/private/merchants').set({ byGroup: { g1: { 'big store': 'gro' } } });
}

test('files clear payments, puts unclear ones in Flex, asks about other currencies, never repeats', async () => {
  await seed();
  const plaid = fakePlaid([
    { added: [tx('a', 4.5, 'Corner Coffee')], modified: [], removed: [], next_cursor: 'c1', has_more: true },
    {
      added: [
        tx('b', 60, 'Mystery Shop'),
        tx('c', 20, 'Big Store'),
        tx('d', 3, 'Coffee', { pending: true }),
        tx('e', 9, 'Café Paris', { iso_currency_code: 'EUR' }),
        tx('f', 15.49, 'NETFLIX.COM'),
      ],
      modified: [],
      removed: [],
      next_cursor: 'c2',
      has_more: false,
    },
  ]);
  const r = await syncItem(db, plaid, 'item1');
  assert.deepEqual(r, { filed: 4, asked: 1 });
  assert.deepEqual(plaid.calls, [null, 'c1']);

  const a = (await db.doc('groups/g1/transactions/plaid_a').get()).data();
  assert.equal(a.categoryId, 'cof');
  assert.equal(a.merchant, 'Corner Coffee');
  assert.equal(a.source, 'bank');
  assert.equal(a.uid, 'u1');
  assert.equal((await db.doc('groups/g1/transactions/plaid_c').get()).data().categoryId, 'gro'); // remembered
  const b = (await db.doc('groups/g1/transactions/plaid_b').get()).data();
  assert.equal(b.categoryId, 'flex');
  assert.equal(b.autoFlex, true);
  const f = (await db.doc('groups/g1/transactions/plaid_f').get()).data();
  assert.deepEqual([f.categoryId, f.itemId, f.itemName], ['subs', 'n', 'Netflix']);
  const e = (await db.doc('users/u1/pending/plaid_e').get()).data();
  assert.equal(e.amount, 9);
  assert.equal(e.reason, 'currency');
  assert.equal(e.account, 'First Platypus Bank ••0000');
  assert.equal(e.itemId, 'item1');
  assert.equal((await db.doc('plaidItems/item1').get()).data().cursor, 'c2');

  // The person deletes a filed one and sorts the waiting one; Plaid sends both again.
  await db.doc('groups/g1/transactions/plaid_a').delete();
  await db.doc('users/u1/pending/plaid_e').delete();
  const again = fakePlaid([{ added: [], modified: [tx('a', 4.5, 'Corner Coffee'), tx('e', 9, 'Café Paris', { iso_currency_code: 'EUR' })], removed: [], next_cursor: 'c3', has_more: false }]);
  assert.deepEqual(await syncItem(db, again, 'item1'), { filed: 0, asked: 0 });
  assert.equal((await db.doc('groups/g1/transactions/plaid_a').get()).exists, false);
  assert.equal(again.calls[0], 'c2');

  // Removed by Plaid: gone from spending too.
  const gone = fakePlaid([{ added: [], modified: [], removed: [{ transaction_id: 'c' }], next_cursor: 'c4', has_more: false }]);
  await syncItem(db, gone, 'item1');
  assert.equal((await db.doc('groups/g1/transactions/plaid_c').get()).exists, false);
});

test('a bank that needs signing in again is marked, and the cursor stays', async () => {
  await seed();
  await db.doc('plaidItems/item1').update({ cursor: 'keep' });
  const err = Object.assign(new Error('login'), { response: { data: { error_code: 'ITEM_LOGIN_REQUIRED' } } });
  const r = await syncItem(db, fakePlaid([err]), 'item1');
  assert.equal(r.error, 'ITEM_LOGIN_REQUIRED');
  assert.equal((await db.doc('users/u1/banks/item1').get()).data().status, 'login-required');
  assert.equal((await db.doc('plaidItems/item1').get()).data().cursor, 'keep');
});

test('after leaving the group, nothing is filed until another group is chosen', async () => {
  await seed();
  await db.doc('plaidItems/item1').update({ cursor: 'keep' });
  await db.doc('groups/g1').update({ members: [] });
  const plaid = fakePlaid([]);
  await syncItem(db, plaid, 'item1');
  assert.equal(plaid.calls.length, 0);
  assert.equal((await db.doc('users/u1/banks/item1').get()).data().status, 'choose-group');
});
