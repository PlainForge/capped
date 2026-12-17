import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { resolvePending, skipPending, watchPending } from '../lib/pending';
import { useCategories } from '../lib/hooks';
import { flexCategory } from '../lib/flex';
import { categoryVars } from '../lib/categoryStyle';
import { formatMoney } from '../lib/money';
import { friendlyError } from '../lib/util';
import CategoryIcon from './CategoryIcon';
import Sheet from './Sheet';

// "Which category?" for bank payments in another currency than the group's (the only ones asked
// about; any other unclear payment goes to Flex).
// It opens on its own when one is waiting. "Later" puts it away until a new one arrives or the
// app is opened again; Profile → Automatic spending → Choose brings it back.

export const SORT_PENDING = 'capped:sort-pending';

let shared = { uid: null, items: undefined, listeners: new Set(), stop: null };
function subscribe(uid, fn) {
  if (shared.uid !== uid) {
    shared.stop?.();
    shared = { uid, items: undefined, listeners: shared.listeners, stop: null };
    shared.stop = watchPending(uid, (items) => {
      shared.items = items;
      shared.listeners.forEach((l) => l(items));
    });
  }
  shared.listeners.add(fn);
  if (shared.items !== undefined) fn(shared.items);
  return () => shared.listeners.delete(fn);
}

export function usePending(uid) {
  const [items, setItems] = useState(undefined);
  useEffect(() => (uid ? subscribe(uid, setItems) : undefined), [uid]);
  return items;
}

export function usePendingCount(uid) {
  return usePending(uid)?.length || 0;
}

export default function PendingPrompt() {
  const { user } = useAuth();
  const groups = useGroups();
  const items = usePending(user.uid);
  const [open, setOpen] = useState(false);
  const snoozedAt = useRef(null); // ids waiting when "Later" was tapped

  const ids = (items || []).map((i) => i.id).join(',');
  useEffect(() => {
    if (!items?.length) {
      setOpen(false);
      return;
    }
    const before = snoozedAt.current;
    if (!before || items.some((i) => !before.has(i.id))) setOpen(true);
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const reopen = () => {
      snoozedAt.current = null;
      if (items?.length) setOpen(true);
    };
    window.addEventListener(SORT_PENDING, reopen);
    return () => window.removeEventListener(SORT_PENDING, reopen);
  }, [items]);

  const later = () => {
    snoozedAt.current = new Set((items || []).map((i) => i.id));
    setOpen(false);
  };

  // Payments for a group the person has left can't be filed there: let them go.
  const item = items?.find((i) => groups?.some((g) => g.id === i.groupId));
  useEffect(() => {
    if (!items || !groups) return;
    items.filter((i) => !groups.some((g) => g.id === i.groupId)).forEach((i) => skipPending(user.uid, i.id).catch(() => {}));
  }, [items, groups, user.uid]);

  const group = item && groups.find((g) => g.id === item.groupId);
  return (
    <Sheet open={open && Boolean(item)} onClose={later} title="Which category?">
      {item && group && (
        <PendingCard
          key={item.id}
          uid={user.uid}
          item={item}
          group={group}
          index={items.indexOf(item)}
          total={items.length}
          onLater={later}
        />
      )}
    </Sheet>
  );
}

function PendingCard({ uid, item, group, index, total, onLater }) {
  const own = useCategories(group.id);
  const categories = useMemo(() => (own ? [...own, flexCategory(own, group)] : []), [own, group]);
  const [remember, setRemember] = useState(Boolean(item.merchant));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currency = group.currency || 'USD';
  const when = item.at?.toDate?.();

  // Suggestions first, then the rest in their usual order.
  const suggested = new Set(item.suggestions || []);
  const ordered = [
    ...(item.suggestions || []).map((id) => categories.find((c) => c.id === id)).filter(Boolean),
    ...categories.filter((c) => !suggested.has(c.id)),
  ];

  const act = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <div className="pending">
      <div className="pending-head">
        <span className="pending-count">
          {index + 1} of {total}
        </span>
        <strong className="pending-amount">{formatMoney(item.amount, currency)}</strong>
        <span className="pending-shop">{item.merchant || 'Unknown shop'}</span>
        <small className="muted">
          {[
            when?.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
            when?.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
            item.account,
            group.name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </div>

      {item.reason === 'currency' && item.currency && (
        <p className="pending-note">
          This was charged in {item.currency}. {group.name} uses {currency}, so it’s added as {formatMoney(item.amount, currency)}{' '}
          unless you skip it.
        </p>
      )}

      {own === undefined ? (
        <p className="muted small-text">Loading categories…</p>
      ) : (
        <div className="pending-cats" role="group" aria-label="Categories">
          {ordered.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`pending-cat ${suggested.has(c.id) ? 'suggested' : ''}`}
              style={categoryVars(c)}
              disabled={busy}
              onClick={() => act(() => resolvePending(uid, item, c.id, remember))}
            >
              <CategoryIcon category={c} size={26} />
              <span>{c.name}</span>
              {suggested.has(c.id) && <small>Suggested</small>}
            </button>
          ))}
        </div>
      )}

      {item.merchant && (
        <label className="pending-remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>
            Always put <strong>{item.merchant}</strong> there
          </span>
        </label>
      )}

      {error && <p className="error">{error}</p>}

      <div className="pending-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => act(() => skipPending(uid, item.id))}>
          Don’t add it
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onLater}>
          Later
        </button>
      </div>
    </div>
  );
}
