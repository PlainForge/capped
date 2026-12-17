// Security rules tests. Run with: npm run test:rules (needs Java for the emulator).
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  arrayRemove,
  arrayUnion,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  addDoc,
  collection,
} from 'firebase/firestore';
import { createHash } from 'node:crypto';

const hash = (gid, pw) => createHash('sha256').update(`${gid}:${pw}`).digest('hex');

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-capped-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

const dbAs = (uid) => env.authenticatedContext(uid).firestore();

async function createGroup(uid, { gid = 'g1', code = 'ABC234', maxMembers = 2 } = {}) {
  const db = dbAs(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', gid), {
    name: 'Home', ownerId: uid, members: [uid], maxMembers, currency: 'USD',
    timeframe: 'month', code, hasPassword: false, incomes: {}, createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'groups', gid, 'secret', 'config'), { passwordHash: '' });
  batch.set(doc(db, 'joinCodes', code), { groupId: gid, name: 'Home', hasPassword: false });
  await batch.commit();
}

function joinBatch(uid, gid, passwordHash = '') {
  const db = dbAs(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', gid, 'joins', uid), { passwordHash, at: serverTimestamp() });
  batch.update(doc(db, 'groups', gid), { members: arrayUnion(uid) });
  return batch.commit();
}

describe('groups', () => {
  test('owner can create a group with a join code', async () => {
    await assertSucceeds(createGroup('alice'));
  });

  test('cannot steal an existing join code', async () => {
    await createGroup('alice');
    await assertFails(createGroup('bob', { gid: 'g2', code: 'ABC234' }));
  });

  test('non-members cannot read a group, but can look up the code', async () => {
    await createGroup('alice');
    await assertFails(getDoc(doc(dbAs('bob'), 'groups', 'g1')));
    await assertSucceeds(getDoc(doc(dbAs('bob'), 'joinCodes', 'ABC234')));
  });

  test('join without password, then group is full', async () => {
    await createGroup('alice');
    await assertSucceeds(joinBatch('bob', 'g1'));
    await assertSucceeds(getDoc(doc(dbAs('bob'), 'groups', 'g1')));
    await assertFails(joinBatch('carol', 'g1'));
  });

  test('cannot add yourself without a join ticket', async () => {
    await createGroup('alice');
    await assertFails(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { members: arrayUnion('bob') }));
  });

  test('password is enforced', async () => {
    await createGroup('alice');
    await assertSucceeds(
      setDoc(doc(dbAs('alice'), 'groups', 'g1', 'secret', 'config'), { passwordHash: hash('g1', 'pw') }),
    );
    await assertFails(joinBatch('bob', 'g1', ''));
    await assertFails(joinBatch('bob', 'g1', hash('g1', 'nope')));
    await assertSucceeds(joinBatch('bob', 'g1', hash('g1', 'pw')));
  });

  test('a removed member cannot rejoin by reusing an old ticket', async () => {
    await createGroup('alice');
    await assertSucceeds(
      setDoc(doc(dbAs('alice'), 'groups', 'g1', 'secret', 'config'), { passwordHash: hash('g1', 'pw') }),
    );
    await assertSucceeds(joinBatch('bob', 'g1', hash('g1', 'pw')));
    await assertSucceeds(updateDoc(doc(dbAs('alice'), 'groups', 'g1'), { members: arrayRemove('bob') }));
    await assertFails(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { members: arrayUnion('bob') }));
  });

  test('members cannot read the secret or change host-only fields', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    await assertFails(getDoc(doc(dbAs('bob'), 'groups', 'g1', 'secret', 'config')));
    await assertFails(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { maxMembers: 5 }));
    await assertFails(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { members: ['bob'] }));
    await assertSucceeds(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { name: 'Our home', 'incomes.bob': 3000 }));
  });

  test('members can reset the budget period or set a reset date', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    await assertSucceeds(
      updateDoc(doc(dbAs('bob'), 'groups', 'g1'), {
        timeframe: 'date',
        periodStartAt: Timestamp.now(),
        resetAt: Timestamp.fromDate(new Date(Date.now() + 86400000)),
      }),
    );
  });

  test('members can share their profile income with the group', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    await assertSucceeds(
      updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { 'profileIncomes.bob': { amount: 4000, per: 'month' } }),
    );
  });

  test('profile income is private to its owner', async () => {
    const mine = doc(dbAs('alice'), 'users', 'alice', 'private', 'finance');
    await assertSucceeds(setDoc(mine, { income: { amount: 3000, per: 'month' } }));
    await assertSucceeds(getDoc(mine));
    await assertFails(getDoc(doc(dbAs('bob'), 'users', 'alice', 'private', 'finance')));
    await assertFails(setDoc(doc(dbAs('bob'), 'users', 'alice', 'private', 'finance'), { income: null }));
  });

  test('a member can leave', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    await assertSucceeds(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { members: arrayRemove('bob') }));
  });

  test('categories and spending are member-only', async () => {
    await createGroup('alice');
    const cat = doc(dbAs('alice'), 'groups', 'g1', 'categories', 'c1');
    await assertSucceeds(setDoc(cat, { name: 'Food', budget: 400, description: '', order: 1 }));
    await assertFails(getDoc(doc(dbAs('bob'), 'groups', 'g1', 'categories', 'c1')));
    const tx = { uid: 'alice', categoryId: 'c1', amount: 12.5, createdAt: Timestamp.now() };
    await assertSucceeds(addDoc(collection(dbAs('alice'), 'groups', 'g1', 'transactions'), tx));
    await assertFails(addDoc(collection(dbAs('alice'), 'groups', 'g1', 'transactions'), { ...tx, uid: 'bob' }));
    await assertFails(addDoc(collection(dbAs('bob'), 'groups', 'g1', 'transactions'), { ...tx, uid: 'bob' }));
  });

  test('members save and read records; only the host deletes them', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    const record = (uid) => ({
      start: Timestamp.fromMillis(1000), end: Timestamp.fromMillis(2000), spent: 40,
      categories: [], members: { bob: 40 }, savedBy: uid, savedAt: serverTimestamp(),
    });
    const ref = (uid) => doc(dbAs(uid), 'groups', 'g1', 'periods', '1000');
    await assertSucceeds(setDoc(ref('bob'), record('bob')));
    await assertFails(setDoc(ref('bob'), record('alice'))); // can't sign it as someone else
    await assertFails(setDoc(ref('bob'), { ...record('bob'), spent: 'lots' }));
    await assertFails(getDoc(ref('carol')));
    await assertFails(setDoc(ref('carol'), record('carol')));
    await assertSucceeds(updateDoc(doc(dbAs('bob'), 'groups', 'g1'), { archivedUntil: Timestamp.now() }));
    await assertFails(deleteDoc(ref('bob')));
    await assertSucceeds(deleteDoc(ref('alice')));
  });

  test('you can move your own entry to another category, and nothing else', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    const ref = (uid) => doc(dbAs(uid), 'groups', 'g1', 'transactions', 'm1');
    await assertSucceeds(setDoc(ref('bob'), { uid: 'bob', categoryId: 'flex', amount: 10, autoFlex: true, createdAt: Timestamp.now() }));
    await assertSucceeds(updateDoc(ref('bob'), { categoryId: 'subs', itemId: 'n', itemName: 'Netflix', autoFlex: deleteField() }));
    await assertFails(updateDoc(ref('bob'), { categoryId: 'c1', amount: 1 }));
    await assertFails(updateDoc(ref('alice'), { categoryId: 'c1' })); // not hers (the host converts amounts only)
    await assertFails(updateDoc(ref('carol'), { categoryId: 'c1' }));
  });

  test('only the host converts amounts to a new currency', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    const txRef = (uid) => doc(dbAs(uid), 'groups', 'g1', 'transactions', 't1');
    await assertSucceeds(setDoc(txRef('bob'), { uid: 'bob', categoryId: 'c1', amount: 10, createdAt: Timestamp.now() }));
    const fx = { from: 'USD', to: 'PHP', rate: 58, at: serverTimestamp() };
    await assertFails(updateDoc(txRef('bob'), { amount: 1 })); // members can't edit spending
    await assertFails(updateDoc(txRef('alice'), { amount: 580, uid: 'alice', fx })); // only the amount
    await assertFails(updateDoc(txRef('alice'), { amount: 'lots', fx }));
    await assertSucceeds(updateDoc(txRef('alice'), { amount: 580, fx }));

    const recRef = (uid) => doc(dbAs(uid), 'groups', 'g1', 'periods', '1000');
    await assertSucceeds(setDoc(recRef('bob'), {
      start: Timestamp.fromMillis(1000), end: Timestamp.fromMillis(2000), spent: 40,
      categories: [], members: { bob: 40 }, savedBy: 'bob', savedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(recRef('carol'), { spent: 2320, currency: 'PHP', fx }));
    await assertSucceeds(updateDoc(recRef('alice'), { spent: 2320, members: { bob: 2320 }, currency: 'PHP', fx }));
  });

  test('owner can delete the group, its secret and its code', async () => {
    await createGroup('alice');
    await joinBatch('bob', 'g1');
    await assertFails(deleteDoc(doc(dbAs('bob'), 'groups', 'g1')));
    const db = dbAs('alice');
    await assertSucceeds(deleteDoc(doc(db, 'groups', 'g1', 'joins', 'bob')));
    const batch = writeBatch(db);
    batch.delete(doc(db, 'groups', 'g1', 'secret', 'config'));
    batch.delete(doc(db, 'joinCodes', 'ABC234'));
    batch.delete(doc(db, 'groups', 'g1'));
    await assertSucceeds(batch.commit());
  });
});

describe('automatic spending (Apple Pay inbox)', () => {
  const KEY = 'a'.repeat(48);
  const keyDoc = (uid, key = KEY) => doc(dbAs(uid), 'autoKeys', key);
  const anon = () => env.unauthenticatedContext().firestore();
  const inbox = (db) => collection(db, 'autoKeys', KEY, 'inbox');

  test('a member makes a key for their group; only they can see it', async () => {
    await createGroup('alice');
    const key = { uid: 'alice', groupId: 'g1', categoryId: 'flex', createdAt: serverTimestamp() };
    await assertFails(setDoc(keyDoc('alice', 'short'), key)); // must be long and random
    await assertFails(setDoc(keyDoc('bob'), { ...key, uid: 'bob' })); // not in the group
    await assertFails(setDoc(keyDoc('bob'), key)); // not as someone else
    await assertSucceeds(setDoc(keyDoc('alice'), key));
    await assertSucceeds(getDoc(keyDoc('alice')));
    await assertFails(getDoc(keyDoc('bob')));
    await assertFails(getDoc(doc(anon(), 'autoKeys', KEY)));
    await assertFails(updateDoc(keyDoc('alice'), { uid: 'bob' }));
    await assertSucceeds(updateDoc(keyDoc('alice'), { categoryId: 'c1' }));
  });

  test('the Shortcut posts without signing in; only the owner reads and clears', async () => {
    await createGroup('alice');
    await setDoc(keyDoc('alice'), { uid: 'alice', groupId: 'g1', categoryId: 'flex', createdAt: serverTimestamp() });
    const pay = { amount: '$12.50', merchant: 'Corner Coffee', at: '2026-12-15T09:30:00-08:00' };
    await assertSucceeds(addDoc(inbox(anon()), pay));
    await assertSucceeds(addDoc(inbox(anon()), { amount: '$3.00' }));
    await assertFails(addDoc(collection(anon(), 'autoKeys', 'b'.repeat(48), 'inbox'), pay)); // unknown key
    await assertFails(addDoc(inbox(anon()), { ...pay, uid: 'alice' })); // extra fields
    await assertFails(addDoc(inbox(anon()), { amount: 12.5 }));
    await assertFails(addDoc(inbox(anon()), { amount: 'x'.repeat(40) }));
    const ref = await addDoc(inbox(dbAs('alice')), pay);
    await assertFails(getDoc(doc(anon(), 'autoKeys', KEY, 'inbox', ref.id)));
    await assertFails(getDoc(doc(dbAs('bob'), 'autoKeys', KEY, 'inbox', ref.id)));
    await assertFails(deleteDoc(doc(dbAs('bob'), 'autoKeys', KEY, 'inbox', ref.id)));
    await assertSucceeds(getDoc(doc(dbAs('alice'), 'autoKeys', KEY, 'inbox', ref.id)));
    await assertSucceeds(deleteDoc(doc(dbAs('alice'), 'autoKeys', KEY, 'inbox', ref.id)));
    await assertSucceeds(deleteDoc(keyDoc('alice')));
    await assertFails(addDoc(inbox(anon()), pay)); // a deleted key stops working
  });
});

describe('banks and payments waiting for a category', () => {
  test('bank logins are never readable; linked banks are the owner\'s only', async () => {
    await createGroup('alice');
    await createGroup('bob', { gid: 'g2', code: 'BCD345' });
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'plaidItems', 'i1'), { uid: 'alice', accessToken: 'secret' });
      await setDoc(doc(db, 'users', 'alice', 'banks', 'i1'), { institution: 'Bank', groupId: 'g1', status: 'ok' });
    });
    await assertFails(getDoc(doc(dbAs('alice'), 'plaidItems', 'i1')));
    await assertFails(setDoc(doc(dbAs('alice'), 'plaidItems', 'i2'), { uid: 'alice', accessToken: 'x' }));
    const bank = (uid) => doc(dbAs(uid), 'users', 'alice', 'banks', 'i1');
    await assertSucceeds(getDoc(bank('alice')));
    await assertFails(getDoc(bank('bob')));
    await assertFails(updateDoc(bank('alice'), { status: 'ok', institution: 'Other' }));
    await assertFails(updateDoc(bank('alice'), { groupId: 'g2' })); // not her group
    await assertFails(setDoc(doc(dbAs('alice'), 'users', 'alice', 'banks', 'i3'), { groupId: 'g1' }));
    await assertSucceeds(updateDoc(bank('alice'), { groupId: 'g1' }));
  });

  test('only the owner sees and sorts waiting payments', async () => {
    await createGroup('alice');
    const item = { groupId: 'g1', amount: 4.5, merchant: 'Shop', at: Timestamp.now(), source: 'apple-pay' };
    const ref = (uid) => doc(dbAs(uid), 'users', 'alice', 'pending', 'p1');
    await assertFails(setDoc(ref('bob'), item));
    await assertFails(setDoc(ref('alice'), { ...item, amount: '4.5' }));
    await assertFails(setDoc(doc(dbAs('alice'), 'users', 'alice', 'pending', 'p2'), { ...item, groupId: 'nope' }));
    await assertSucceeds(setDoc(ref('alice'), item));
    await assertFails(getDoc(ref('bob')));
    await assertFails(updateDoc(ref('alice'), { amount: 1 }));
    await assertSucceeds(getDoc(ref('alice')));
    await assertSucceeds(deleteDoc(ref('alice')));
  });
});
