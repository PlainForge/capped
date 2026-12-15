import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchCategory, merchantKey } from '../match.js';
import { planTransactions } from '../sync.js';

const cats = [
  { id: 'gro', name: 'Groceries' },
  { id: 'food', name: 'Food' },
  { id: 'cof', name: 'Coffee' },
  { id: 'car', name: 'Car', description: 'gas, parking, repairs' },
  { id: 'fun', name: 'Fun' },
  { id: 'flex', name: 'Flex' },
];
const pfc = (detailed) => ({ primary: detailed.split('_').slice(0, detailed.startsWith('FOOD_AND_DRINK') ? 3 : 1).join('_'), detailed });

test('merchant keys ignore case, accents and punctuation', () => {
  assert.equal(merchantKey('Café Nero #12'), 'cafe nero 12');
});

test('a category named in the shop is clear', () => {
  assert.deepEqual(matchCategory({ merchant: 'Corner Coffee Co', categories: cats }), { categoryId: 'cof', suggestions: [] });
});

test('the bank category picks the more specific match', () => {
  const r = matchCategory({ merchant: 'Safeway', pfc: { primary: 'FOOD_AND_DRINK', detailed: 'FOOD_AND_DRINK_GROCERIES' }, categories: cats });
  assert.equal(r.categoryId, 'gro');
});

test('a description can suggest, but not decide alone', () => {
  const mine = [{ id: 'v', name: 'Vehicle', description: 'gas, parking, repairs' }, { id: 'fun', name: 'Fun' }];
  const r = matchCategory({ merchant: 'Shell', pfc: { primary: 'TRANSPORTATION', detailed: 'TRANSPORTATION_GAS' }, categories: mine });
  assert.equal(r.categoryId, null);
  assert.deepEqual(r.suggestions, ['v']);
  // A category named for it decides.
  assert.equal(matchCategory({ merchant: 'Shell', pfc: { primary: 'TRANSPORTATION', detailed: 'TRANSPORTATION_GAS' }, categories: cats }).categoryId, 'car');
});

test('nothing fits: ask, with no suggestions', () => {
  assert.deepEqual(matchCategory({ merchant: 'Big Store', categories: cats }), { categoryId: null, suggestions: [] });
});

test('a remembered choice wins', () => {
  const r = matchCategory({ merchant: 'BIG STORE', categories: cats, memory: { 'big store': 'fun' } });
  assert.equal(r.categoryId, 'fun');
  const gone = matchCategory({ merchant: 'Big Store', categories: cats, memory: { 'big store': 'deleted' } });
  assert.equal(gone.categoryId, null);
});

test('a tie asks', () => {
  const two = [{ id: 'a', name: 'Coffee' }, { id: 'b', name: 'Coffee shops' }];
  const r = matchCategory({ merchant: 'Coffee', categories: two });
  assert.equal(r.categoryId, null);
  assert.equal(r.suggestions.length, 2);
});

test('planning: skips what isn\'t spending, files clear ones, asks the rest', () => {
  const base = { pending: false, iso_currency_code: 'USD', date: '2026-12-15', account_id: 'acc' };
  const { file, ask } = planTransactions({
    since: '2026-12-15',
    currency: 'USD',
    categories: cats,
    memory: {},
    tzOffset: 480,
    transactions: [
      { ...base, transaction_id: '1', amount: 4.5, merchant_name: 'Blue Bottle Coffee', personal_finance_category: pfc('FOOD_AND_DRINK_COFFEE') },
      { ...base, transaction_id: '2', amount: 30, merchant_name: 'Mystery LLC' },
      { ...base, transaction_id: '3', amount: 12, pending: true, merchant_name: 'Coffee' },
      { ...base, transaction_id: '4', amount: -20, merchant_name: 'Refund' },
      { ...base, transaction_id: '5', amount: 500, personal_finance_category: { primary: 'LOAN_PAYMENTS', detailed: 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT' } },
      { ...base, transaction_id: '6', amount: 8, date: '2026-12-14', merchant_name: 'Coffee' },
      { ...base, transaction_id: '7', amount: 9, iso_currency_code: 'EUR', merchant_name: 'Coffee Paris' },
    ],
  });
  assert.deepEqual(file.map((f) => [f.id, f.categoryId]), [['plaid_1', 'cof']]);
  assert.deepEqual(ask.map((a) => [a.id, a.reason]), [['plaid_2', 'no-match'], ['plaid_7', 'currency']]);
  // No exact time: noon where the person lives (UTC-8 → 20:00 UTC).
  assert.equal(file[0].at.toISOString(), '2026-12-15T20:00:00.000Z');
});
