import { useEffect, useState } from 'react';
import { createAutoKey, deleteAutoKey, shortcutRequest, updateAutoKey, watchAutoKey } from '../lib/autoSpend';
import { linkBank, reconnectBank, setBankGroup, syncBanks, unlinkBank, watchBanks } from '../lib/bank';
import { usePendingCount, SORT_PENDING } from './PendingPrompt';
import { friendlyError } from '../lib/util';
import { Field } from './Field';
import Select from './Select';
import Icon from './Icon';
import Sheet from './Sheet';
import { useDialog } from './Dialog';

// The person's Apple Pay key: undefined while loading, null when it's off.
export function useAutoKey(uid) {
  const [key, setKey] = useState(undefined);
  useEffect(() => watchAutoKey(uid, setKey), [uid]);
  return key;
}

// Linked banks: undefined while loading.
export function useBanks(uid) {
  const [banks, setBanks] = useState(undefined);
  useEffect(() => watchBanks(uid, setBanks), [uid]);
  return banks;
}

// Profile row: "Automatic spending · Chase, Apple Pay". Opens the sheet with both.
export function AutoSpendRow({ uid, groups }) {
  const key = useAutoKey(uid);
  const banks = useBanks(uid);
  const waiting = usePendingCount(uid);
  const [open, setOpen] = useState(false);
  const loading = key === undefined || banks === undefined;
  const on = [...(banks || []).map((b) => b.institution), ...(key ? ['Apple Pay'] : [])];
  const summary = !groups.length
    ? 'Join or create a group first'
    : waiting
      ? `${waiting} ${waiting === 1 ? 'payment needs' : 'payments need'} a category`
      : on.length
        ? on.join(', ')
        : 'Link a bank account or Apple Pay';
  return (
    <>
      <button className="records-link auto-spend-link" onClick={() => setOpen(true)} disabled={!groups.length}>
        <span className="section-icon">
          <Icon name="bolt" size={20} />
        </span>
        <span className="records-link-text">
          <strong>Automatic spending</strong>
          <small>{loading ? 'Checking…' : summary}</small>
        </span>
        {!loading && (
          <span className={`auto-spend-state ${waiting ? 'ask' : on.length ? 'on' : ''}`}>
            {waiting ? waiting : on.length ? 'On' : 'Off'}
          </span>
        )}
        <Icon name="right" size={20} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Automatic spending">
        {open && (
          <AutoSpendSheet
            uid={uid}
            groups={groups}
            autoKey={key}
            banks={banks || []}
            waiting={waiting}
            onChoose={() => {
              // One sheet at a time: this one closes, then the question opens.
              setOpen(false);
              setTimeout(() => window.dispatchEvent(new Event(SORT_PENDING)), 280);
            }}
          />
        )}
      </Sheet>
    </>
  );
}

function AutoSpendSheet({ uid, groups, autoKey, banks, waiting, onChoose }) {
  const [tab, setTab] = useState('bank');
  return (
    <div className="auto-spend">
      {waiting > 0 && (
        <button type="button" className="auto-waiting" onClick={onChoose}>
          <Icon name="tag" size={18} />
          <span>
            {waiting} {waiting === 1 ? 'payment needs' : 'payments need'} a category
          </span>
          <strong>Choose</strong>
        </button>
      )}
      <div className="segmented two" role="tablist" aria-label="Source">
        {[
          ['bank', 'Bank account'],
          ['apple', 'Apple Pay'],
        ].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'bank' ? <BankSetup uid={uid} groups={groups} banks={banks} /> : <ApplePaySetup uid={uid} groups={groups} autoKey={autoKey} />}
    </div>
  );
}

function useBusy() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = async (what, fn) => {
    setBusy(what);
    setError('');
    setNotice('');
    try {
      const done = await fn();
      if (typeof done === 'string') setNotice(done);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy('');
    }
  };
  return { busy, error, notice, run };
}

const STATUS = {
  'login-required': 'The bank needs you to sign in again.',
  expiring: 'The bank connection expires soon. Sign in again to keep it.',
  revoked: 'Access was removed at the bank. Sign in again or unlink it.',
  'choose-group': 'You left that group. Pick another one to keep adding payments.',
  error: 'The last update didn’t work. Try Update now.',
};

function ago(ts) {
  const d = ts?.toDate?.();
  if (!d) return 'Not updated yet';
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return 'Updated just now';
  if (min < 60) return `Updated ${min} min ago`;
  if (min < 60 * 24) return `Updated ${Math.round(min / 60)} h ago`;
  return `Updated ${d.toLocaleDateString()}`;
}

function filedNotice(r) {
  if (!r) return '';
  const parts = [];
  if (r.filed) parts.push(`${r.filed} added`);
  if (r.asked) parts.push(`${r.asked} to sort`);
  return parts.length ? `Updated: ${parts.join(', ')}.` : 'Up to date: nothing new.';
}

function BankSetup({ uid, groups, banks }) {
  const ask = useDialog();
  const { busy, error, notice, run } = useBusy();
  const [groupId, setGroupId] = useState(groups[0]?.id || '');
  const groupOptions = groups.map((g) => ({ value: g.id, label: g.name }));

  const unlink = async (bank) => {
    const ok = await ask({
      title: `Unlink ${bank.institution}?`,
      message: 'New payments stop coming in, and the bank forgets Capped. Spending already added stays.',
      confirmLabel: 'Unlink',
      danger: true,
    });
    if (ok) run(`unlink-${bank.id}`, async () => {
      await unlinkBank(bank.id);
      return `${bank.institution} unlinked.`;
    });
  };

  return (
    <div className="auto-spend-pane">
      <p className="muted small-text">
        Link a bank account or card and what you spend with it is added for you, from today on. Payments that clearly
        belong to a category (or an item in a list, like Netflix) go there; the rest go to Flex, and you can move them
        from the list of entries (the tag button). Capped connects through Plaid: you sign in to
        your bank with Plaid, and Capped never sees your bank password.
      </p>

      {banks.map((bank) => (
        <div key={bank.id} className={`bank-card ${STATUS[bank.status] ? 'warn' : ''}`}>
          <div className="bank-card-head">
            <span className="bank-card-icon" aria-hidden="true">
              <Icon name="wallet" size={20} />
            </span>
            <span className="bank-card-text">
              <strong>{bank.institution}</strong>
              <small>
                {(bank.accounts || []).map((a) => (a.mask ? `${a.name} ••${a.mask}` : a.name)).join(' · ') || 'Accounts'}
              </small>
            </span>
          </div>
          <p className={`small-text ${STATUS[bank.status] ? 'bank-warn' : 'muted'}`}>{STATUS[bank.status] || ago(bank.lastSync)}</p>
          <Field label="Add payments to" as="div">
            <Select
              label={`Add ${bank.institution} payments to`}
              value={groups.some((g) => g.id === bank.groupId) ? bank.groupId : ''}
              options={[...(groups.some((g) => g.id === bank.groupId) ? [] : [{ value: '', label: 'Pick a group' }]), ...groupOptions]}
              onChange={(v) => v && run(`group-${bank.id}`, () => setBankGroup(uid, bank.id, v))}
              disabled={Boolean(busy)}
            />
          </Field>
          <div className="bank-card-actions">
            {['login-required', 'expiring', 'revoked'].includes(bank.status) ? (
              <button
                type="button"
                className="pill-btn solid"
                disabled={Boolean(busy)}
                onClick={() => run(`re-${bank.id}`, async () => filedNotice(await reconnectBank(bank.id)))}
              >
                {busy === `re-${bank.id}` ? 'Opening…' : 'Sign in again'}
              </button>
            ) : (
              <button
                type="button"
                className="pill-btn"
                disabled={Boolean(busy)}
                onClick={() => run(`sync-${bank.id}`, async () => filedNotice(await syncBanks(bank.id)))}
              >
                <Icon name="reset" size={16} /> {busy === `sync-${bank.id}` ? 'Updating…' : 'Update now'}
              </button>
            )}
            <button type="button" className="pill-btn quiet danger-text" disabled={Boolean(busy)} onClick={() => unlink(bank)}>
              Unlink
            </button>
          </div>
        </div>
      ))}

      <div className="bank-new">
        <Field label={banks.length ? 'Link another: add its payments to' : 'Add payments to'} as="div">
          <Select label="Add the new bank’s payments to" value={groupId} options={groupOptions} onChange={setGroupId} disabled={Boolean(busy)} />
        </Field>
        <button
          className="btn primary full"
          disabled={Boolean(busy) || !groupId}
          onClick={() =>
            run('link', async () => {
              const r = await linkBank(groupId);
              return r ? `${r.institution} linked. New payments will show up here.` : '';
            })
          }
        >
          <Icon name="plus" size={20} /> {busy === 'link' ? 'Opening Plaid…' : banks.length ? 'Link another bank' : 'Link a bank account'}
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      {notice && <p className="notice banner" role="status">{notice}</p>}

      <p className="muted small-text">
        Skipped: money coming in, transfers between your accounts and credit card bill payments, so nothing counts twice.
        Card payments still pending at the bank are added once they post (usually 1–3 days). Payments in another currency
        than the group’s are asked about.
      </p>
    </div>
  );
}

function CopyBox({ label, text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="copy-box">
      <code>{text}</code>
      <button type="button" className="pill-btn" onClick={copy} aria-label={`Copy ${label}`}>
        <Icon name={copied ? 'check' : 'copy'} size={16} />
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function ApplePaySetup({ uid, groups, autoKey }) {
  const ask = useDialog();
  const { busy, error, run } = useBusy();
  const [groupId, setGroupId] = useState(autoKey?.groupId || groups[0]?.id || '');

  useEffect(() => {
    if (autoKey) setGroupId(autoKey.groupId);
  }, [autoKey]);

  const groupOptions = groups.map((g) => ({ value: g.id, label: g.name }));
  const chooseGroup = (v) => {
    setGroupId(v);
    if (autoKey) run('group', () => updateAutoKey(autoKey.id, { groupId: v }));
  };

  const turnOff = async () => {
    const ok = await ask({
      title: 'Turn off Apple Pay?',
      message: 'The Shortcut’s address stops working right away. You can delete the automation in the Shortcuts app.',
      confirmLabel: 'Turn off',
      danger: true,
    });
    if (ok) run('off', () => deleteAutoKey(autoKey.id));
  };

  const request = autoKey && shortcutRequest(autoKey.id);

  return (
    <div className="auto-spend-pane">
      <p className="muted small-text">
        Pay with Apple Pay on your iPhone and the payment is added to your spending: amount, shop and time. It works
        through the Shortcuts app, so no bank login is shared. Payments are added the next time Capped is open; if the
        shop doesn’t clearly match a category or list item, it goes to Flex, and you can move it.
      </p>

      <Field label="Add payments to" as="div">
        <Select label="Add Apple Pay payments to" value={groupId} options={groupOptions} onChange={chooseGroup} disabled={Boolean(busy)} />
      </Field>

      {error && <p className="error">{error}</p>}

      {!autoKey ? (
        <button className="btn primary full" disabled={Boolean(busy) || !groupId} onClick={() => run('on', () => createAutoKey(uid, groupId))}>
          {busy === 'on' ? 'Turning on…' : 'Turn on'}
        </button>
      ) : (
        <>
          <ol className="auto-steps">
            <li>
              <strong>Open Shortcuts</strong> on your iPhone, go to <em>Automation</em>, tap <em>+</em> and choose{' '}
              <em>Transaction</em>. Pick your cards, keep <em>When I Tap</em>, and choose <em>Run Immediately</em>.
            </li>
            <li>
              Add the action <strong>Get Contents of URL</strong> and paste this address:
              <CopyBox label="address" text={request.url} />
            </li>
            <li>
              Tap <em>Show More</em>. Set <em>Method</em> to <strong>POST</strong> and <em>Request Body</em> to{' '}
              <strong>JSON</strong>. Add a <em>Dictionary</em> field named <code>fields</code>, and inside it three
              Dictionary fields, each with one Text field named <code>stringValue</code>:
              <pre className="auto-body">{`fields
  amount    → stringValue: Amount
  merchant  → stringValue: Merchant
  at        → stringValue: Current Date`}</pre>
              <span className="muted small-text">
                Amount and Merchant come from the Shortcut Input. For Current Date, tap it and set the date format to
                ISO 8601.
              </span>
            </li>
            <li>
              <strong>Pay with Apple Pay.</strong> Open Capped and the payment is there, in this group’s spending.
            </li>
          </ol>
          <p className="muted small-text">
            Amounts are added in the group’s currency as they are. Keep the address private: anyone who has it can add
            spending to your account.
          </p>
          <button className="btn danger full" disabled={Boolean(busy)} onClick={turnOff}>
            Turn off
          </button>
        </>
      )}
    </div>
  );
}
