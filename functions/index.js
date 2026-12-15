// Capped's server part: linking bank accounts through Plaid. Plaid's secret never reaches the app;
// it lives in Secret Manager and only these functions use it.
//
// One-time setup (see README → "Bank accounts with Plaid"):
//   npx firebase functions:secrets:set PLAID_CLIENT_ID
//   npx firebase functions:secrets:set PLAID_SECRET
//   and PLAID_ENV etc. in functions/.env.capped-budget
import { createHash } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
// The SDK's classic client (Plaid ships it as 'plaid/legacy'); responses come back as { data }.
import { Configuration, PlaidApi, PlaidEnvironments } from 'plaid/legacy';
import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose';
import { localDay, syncItem } from './sync.js';

initializeApp();
const db = getFirestore();
setGlobalOptions({ region: 'us-central1', maxInstances: 5 });

const PLAID_CLIENT_ID = defineSecret('PLAID_CLIENT_ID');
const PLAID_SECRET = defineSecret('PLAID_SECRET');
const PLAID_ENV = defineString('PLAID_ENV', { default: 'sandbox' });
const PLAID_COUNTRY_CODES = defineString('PLAID_COUNTRY_CODES', { default: 'US' });
const PLAID_REDIRECT_URI = defineString('PLAID_REDIRECT_URI', { default: '' });
const PLAID_WEBHOOK_URL = defineString('PLAID_WEBHOOK_URL', { default: '' });
const secrets = [PLAID_CLIENT_ID, PLAID_SECRET];

function plaidClient() {
  const env = PLAID_ENV.value();
  if (!PlaidEnvironments[env]) throw new HttpsError('failed-precondition', `Unknown PLAID_ENV "${env}"`);
  return new PlaidApi(
    new Configuration({
      basePath: PlaidEnvironments[env],
      baseOptions: {
        headers: {
          'PLAID-CLIENT-ID': PLAID_CLIENT_ID.value(),
          'PLAID-SECRET': PLAID_SECRET.value(),
          'Plaid-Version': '2020-09-14',
        },
      },
    }),
  );
}

const countryCodes = () =>
  PLAID_COUNTRY_CODES.value()
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

function webhookUrl() {
  if (PLAID_WEBHOOK_URL.value()) return PLAID_WEBHOOK_URL.value();
  const project = process.env.GCLOUD_PROJECT;
  // Plaid can't reach the emulator, so no webhook there ("Sync now" still works).
  if (!project || process.env.FUNCTIONS_EMULATOR === 'true') return undefined;
  return `https://us-central1-${project}.cloudfunctions.net/plaidWebhook`;
}

function signedIn(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  return uid;
}

async function ownItem(uid, itemId) {
  if (typeof itemId !== 'string' || !itemId) throw new HttpsError('invalid-argument', 'Which bank?');
  const snap = await db.doc(`plaidItems/${itemId}`).get();
  if (!snap.exists || snap.data().uid !== uid) throw new HttpsError('not-found', 'That bank isn’t linked.');
  return snap.data();
}

async function memberOf(uid, groupId) {
  if (typeof groupId !== 'string' || !groupId) throw new HttpsError('invalid-argument', 'Pick a group.');
  const group = (await db.doc(`groups/${groupId}`).get()).data();
  if (!group || !(group.members || []).includes(uid)) throw new HttpsError('permission-denied', 'You’re not in that group.');
  return group;
}

// Plaid's errors, in words the app can show.
function plaidError(e) {
  const data = e?.response?.data;
  if (e instanceof HttpsError) return e;
  logger.error('plaid', data || e?.message);
  const keys = /client_id|secret/i.test(data?.error_message || '');
  if (data?.error_code === 'INVALID_API_KEYS' || (data?.error_type === 'INVALID_REQUEST' && keys))
    return new HttpsError('failed-precondition', 'Bank linking isn’t set up: check the Plaid keys (see README).');
  if (data?.display_message) return new HttpsError('failed-precondition', data.display_message);
  if (data?.error_code) return new HttpsError('failed-precondition', `The bank service refused this (${data.error_code}).`);
  return new HttpsError('unavailable', 'The bank service didn’t answer. Try again in a moment.');
}

// 1. A short-lived token that opens Plaid Link in the app. With itemId: to sign back in to a bank.
export const plaidLinkToken = onCall({ secrets }, async (request) => {
  const uid = signedIn(request);
  const itemId = request.data?.itemId;
  const access = itemId ? (await ownItem(uid, itemId)).accessToken : null;
  try {
    const { data } = await plaidClient().linkTokenCreate({
      user: { client_user_id: uid },
      client_name: 'Capped',
      language: 'en',
      country_codes: countryCodes(),
      ...(access ? { access_token: access } : { products: ['transactions'], transactions: { days_requested: 30 } }),
      ...(webhookUrl() ? { webhook: webhookUrl() } : {}),
      ...(PLAID_REDIRECT_URI.value() ? { redirect_uri: PLAID_REDIRECT_URI.value() } : {}),
    });
    return { linkToken: data.link_token };
  } catch (e) {
    throw plaidError(e);
  }
});

// 2. After Link: keep the bank's access token (server only) and start filing its spending.
export const plaidExchange = onCall({ secrets }, async (request) => {
  const uid = signedIn(request);
  const { publicToken, groupId, tzOffset } = request.data || {};
  if (typeof publicToken !== 'string' || !publicToken) throw new HttpsError('invalid-argument', 'Missing token.');
  await memberOf(uid, groupId);
  const offset = Number.isFinite(tzOffset) && Math.abs(tzOffset) <= 900 ? Math.round(tzOffset) : 0;
  const plaid = plaidClient();
  try {
    const { data } = await plaid.itemPublicTokenExchange({ public_token: publicToken });
    const itemId = data.item_id;
    const accessToken = data.access_token;
    const [{ data: acc }, { data: itemData }] = await Promise.all([
      plaid.accountsGet({ access_token: accessToken }),
      plaid.itemGet({ access_token: accessToken }),
    ]);
    let institution = 'Bank';
    const institutionId = itemData.item?.institution_id;
    if (institutionId) {
      try {
        const { data: inst } = await plaid.institutionsGetById({ institution_id: institutionId, country_codes: countryCodes() });
        institution = inst.institution?.name || institution;
      } catch {
        // The name is only for show.
      }
    }
    const accounts = acc.accounts.map((a) => ({ id: a.account_id, name: a.name, mask: a.mask || null, type: a.subtype || a.type }));
    await db.doc(`plaidItems/${itemId}`).set({ uid, accessToken, cursor: null, seen: [], createdAt: FieldValue.serverTimestamp() });
    await db.doc(`users/${uid}/banks/${itemId}`).set({
      institution,
      accounts,
      groupId,
      // Only spending from today on, in the person's own time zone: no flood of old payments.
      since: localDay(new Date(), offset),
      tzOffset: offset,
      status: 'ok',
      createdAt: FieldValue.serverTimestamp(),
    });
    await syncItem(db, plaid, itemId).catch((e) => logger.warn('first sync', e?.message));
    return { itemId, institution };
  } catch (e) {
    throw plaidError(e);
  }
});

// 3. "Sync now", and each time the app opens (Plaid's webhook does it on its own otherwise).
export const plaidSync = onCall({ secrets }, async (request) => {
  const uid = signedIn(request);
  const plaid = plaidClient();
  const items = request.data?.itemId
    ? [{ id: request.data.itemId, ...(await ownItem(uid, request.data.itemId)) }]
    : (await db.collection('plaidItems').where('uid', '==', uid).get()).docs.map((d) => ({ id: d.id }));
  let filed = 0;
  let asked = 0;
  for (const it of items) {
    const r = await syncItem(db, plaid, it.id);
    filed += r.filed;
    asked += r.asked;
  }
  return { filed, asked, banks: items.length };
});

// 4. Unlink: Plaid forgets the login, and so does Capped. Filed spending stays.
export const plaidUnlink = onCall({ secrets }, async (request) => {
  const uid = signedIn(request);
  const itemId = request.data?.itemId;
  const item = await ownItem(uid, itemId);
  try {
    await plaidClient().itemRemove({ access_token: item.accessToken });
  } catch (e) {
    logger.warn('itemRemove', e?.response?.data || e?.message);
  }
  const waiting = await db.collection(`users/${uid}/pending`).get();
  const batch = db.batch();
  waiting.docs.filter((d) => d.data().source === 'bank' && d.data().itemId === itemId).forEach((d) => batch.delete(d.ref));
  batch.delete(db.doc(`plaidItems/${itemId}`));
  batch.delete(db.doc(`users/${uid}/banks/${itemId}`));
  await batch.commit();
  return { ok: true };
});

// Plaid signs each webhook (a JWT in Plaid-Verification); anything unsigned is ignored.
const keyCache = new Map();
async function verifiedWebhook(req, plaid) {
  const token = req.get('Plaid-Verification');
  if (!token) return false;
  const { alg, kid } = decodeProtectedHeader(token);
  if (alg !== 'ES256' || !kid) return false;
  let jwk = keyCache.get(kid);
  if (!jwk) {
    const { data } = await plaid.webhookVerificationKeyGet({ key_id: kid });
    jwk = data.key;
    keyCache.set(kid, jwk);
  }
  const { payload } = await jwtVerify(token, await importJWK(jwk, 'ES256'), { maxTokenAge: '5 min' });
  const hash = createHash('sha256').update(req.rawBody).digest('hex');
  return payload.request_body_sha256 === hash;
}

// 5. Plaid calls this when a bank has new transactions or needs the person to sign in again.
export const plaidWebhook = onRequest({ secrets }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }
  const plaid = plaidClient();
  try {
    if (!(await verifiedWebhook(req, plaid))) {
      res.status(401).end();
      return;
    }
  } catch (e) {
    logger.warn('webhook verification', e?.message);
    res.status(401).end();
    return;
  }
  const { webhook_type: type, webhook_code: code, item_id: itemId, error } = req.body || {};
  const item = itemId && (await db.doc(`plaidItems/${itemId}`).get()).data();
  if (!item) {
    res.json({ ok: true });
    return;
  }
  const bankRef = db.doc(`users/${item.uid}/banks/${itemId}`);
  if (type === 'TRANSACTIONS' && (code === 'SYNC_UPDATES_AVAILABLE' || code === 'DEFAULT_UPDATE' || code === 'INITIAL_UPDATE')) {
    await syncItem(db, plaid, itemId);
  } else if (type === 'ITEM' && code === 'ERROR' && error?.error_code === 'ITEM_LOGIN_REQUIRED') {
    await bankRef.set({ status: 'login-required' }, { merge: true });
  } else if (type === 'ITEM' && (code === 'PENDING_EXPIRATION' || code === 'PENDING_DISCONNECT')) {
    await bankRef.set({ status: 'expiring' }, { merge: true });
  } else if (type === 'ITEM' && code === 'LOGIN_REPAIRED') {
    await bankRef.set({ status: 'ok' }, { merge: true });
  } else if (type === 'ITEM' && code === 'USER_PERMISSION_REVOKED') {
    await bankRef.set({ status: 'revoked' }, { merge: true });
  }
  res.json({ ok: true });
});
