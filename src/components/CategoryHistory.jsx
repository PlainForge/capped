import { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { deleteTransaction } from '../lib/data';
import { useCategoryHistory } from '../lib/hooks';
import { formatMoney, roundMoney } from '../lib/money';
import { periodStart, timeframeInfo, toDate } from '../lib/period';
import { categoryVars } from '../lib/categoryStyle';
import { friendlyError } from '../lib/util';
import { FLEX_ID } from '../lib/flex';
import { useDialog } from './Dialog';
import Avatar from './Avatar';
import CategoryIcon from './CategoryIcon';
import Icon from './Icon';
import Loader from './Loader';
import CategoryItems from './CategoryItems';
import MoveEntry from './MoveEntry';

const dayLabel = (d) => {
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
};

// Splits newest-first spending into this budget period and earlier, with the period's total.
export function usePeriodSplit(list, group) {
  const start = periodStart(group);
  return useMemo(() => {
    const current = [];
    const earlier = [];
    (list || []).forEach((t) => {
      const when = toDate(t.createdAt) || new Date();
      (when >= start ? current : earlier).push({ ...t, when });
    });
    return { current, earlier, spent: roundMoney(current.reduce((s, t) => s + (Number(t.amount) || 0), 0)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, start.getTime()]);
}

// Item id → when it was last paid, from this period's entries.
export function usePaidItems(entries) {
  return useMemo(() => {
    const paid = {};
    (entries || []).forEach((t) => {
      if (!t.itemId) return;
      const when = t.when || toDate(t.createdAt) || new Date();
      if (!paid[t.itemId] || when > paid[t.itemId]) paid[t.itemId] = when;
    });
    return paid;
  }, [entries]);
}

// Asks, then deletes a spending entry. Your own entries, or anyone's if you're the host.
export function useDeleteEntry(group, onError) {
  const ask = useDialog();
  const currency = group.currency || 'USD';
  return async (t, where) => {
    const ok = await ask({
      title: 'Delete this entry?',
      message: `${formatMoney(t.amount, currency)} goes back to ${where || 'its category'}.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) deleteTransaction(group.id, t.id).catch((err) => onError?.(friendlyError(err)));
  };
}

// This period's entries and earlier ones, grouped by day. `lead` draws the start of each row,
// `rowTitle` its first line and `note` (optional) goes after the time on its second line.
// Your own entries can be moved to another category (automatic ones that landed in Flex say so).
export function SpendingDays({ group, current, earlier, lead, rowTitle, note, onDelete }) {
  const { user } = useAuth();
  const [moving, setMoving] = useState(null);
  const tf = timeframeInfo(group.timeframe);
  const isOwner = group.ownerId === user.uid;
  const props = {
    currency: group.currency || 'USD',
    lead,
    rowTitle,
    note,
    onDelete,
    canDelete: (t) => t.uid === user.uid || isOwner,
    canMove: (t) => t.uid === user.uid,
    moving,
    setMoving,
    group,
  };
  return (
    <>
      <DayList title={tf.current} items={current} empty={`Nothing spent ${tf.current.toLowerCase()}.`} {...props} />
      {earlier.length > 0 && <DayList title="Earlier" items={earlier} faded {...props} />}
    </>
  );
}

function DayList({ title, items, empty, faded, currency, lead, rowTitle, note, onDelete, canDelete, canMove, moving, setMoving, group }) {
  const days = [];
  items.forEach((t) => {
    const label = dayLabel(t.when);
    const last = days[days.length - 1];
    const amount = Number(t.amount) || 0;
    if (last?.label === label) {
      last.items.push(t);
      last.total += amount;
    } else days.push({ label, items: [t], total: amount });
  });

  return (
    <section className={`history-group ${faded ? 'faded' : ''}`}>
      <h3 className="history-group-title">{title}</h3>
      {!items.length && <p className="muted small-text">{empty}</p>}
      {days.map((day) => (
        <div key={day.label} className="history-day">
          <div className="history-day-head">
            <span>{day.label}</span>
            <span>{formatMoney(day.total, currency)}</span>
          </div>
          <ul className="list">
            {day.items.map((t) => (
              <li key={t.id} className={`list-row static ${moving === t.id ? 'moving' : ''}`}>
                {lead(t)}
                <span className="list-main">
                  <strong>{rowTitle(t)}</strong>
                  <small>
                    {t.when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                    {note?.(t) ? ` · ${note(t)}` : ''}
                    {t.itemName ? ` · ${t.itemName}` : ''}
                    {t.merchant && t.merchant !== t.itemName ? ` · ${t.merchant}` : ''}
                  </small>
                  {t.autoFlex && canMove(t) && <small className="auto-flex-note">Landed in Flex: no category matched</small>}
                </span>
                <span className="list-side">
                  <strong>−{formatMoney(t.amount, currency)}</strong>
                </span>
                {canMove(t) && (
                  <button
                    className={`icon-btn small ${t.autoFlex ? 'attention' : ''}`}
                    aria-label="Move to another category"
                    aria-expanded={moving === t.id}
                    onClick={() => setMoving(moving === t.id ? null : t.id)}
                  >
                    <Icon name="tag" size={18} />
                  </button>
                )}
                {canDelete(t) && (
                  <button className="icon-btn small" aria-label="Delete this entry" onClick={() => onDelete(t)}>
                    <Icon name="trash" size={18} />
                  </button>
                )}
                {moving === t.id && <MoveEntry group={group} entry={t} onDone={() => setMoving(null)} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

// Spending history for one category: this period first, then earlier entries, by day.
export default function CategoryHistory({ group, category, people, onEdit, onError }) {
  const { user } = useAuth();
  const list = useCategoryHistory(group.id, category.id);
  const currency = group.currency || 'USD';
  const tf = timeframeInfo(group.timeframe);
  const { current, earlier, spent } = usePeriodSplit(list, group);
  const remove = useDeleteEntry(group, onError);

  const budget = Number(category.budget) || 0;
  const left = roundMoney(budget - spent);
  const pct = budget > 0 ? Math.min(100, (spent / budget) * 100) : spent > 0 ? 100 : 0;
  const isFlex = category.id === FLEX_ID;
  const paid = usePaidItems(current);

  return (
    <div className="history" style={categoryVars(category)}>
      <div className="history-head">
        <CategoryIcon category={category} size={52} />
        <div className="history-title">
          <strong>{category.name}</strong>
          {category.description && <small>{category.description}</small>}
        </div>
        {onEdit && (
          <button className="btn small" onClick={onEdit}>
            <Icon name="pencil" size={16} /> Edit
          </button>
        )}
      </div>

      <div className="history-summary">
        <div>
          <small>Spent {tf.current.toLowerCase()}</small>
          <strong>{formatMoney(spent, currency)}</strong>
        </div>
        <div>
          <small>{left < 0 ? 'Over budget' : 'Left'}</small>
          <strong className={left < 0 ? 'over' : ''}>{formatMoney(Math.abs(left), currency)}</strong>
        </div>
        <div>
          <small>{isFlex ? 'From income' : 'Budget'}</small>
          <strong>{formatMoney(budget, currency)}</strong>
        </div>
        <div className={`bar cat-bar ${left < 0 ? 'over' : pct > 80 ? 'warn' : ''}`} aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </div>
      </div>
      {isFlex && category.short > 0 && (
        <p className="history-warn">
          The categories budget {formatMoney(category.short, currency)} more than the group’s income, so Flex is empty.
        </p>
      )}

      {category.itemized && <CategoryItems group={group} category={category} paid={paid} />}

      {list === undefined ? (
        <Loader />
      ) : !current.length && !earlier.length ? (
        <p className="muted history-empty">Nothing spent on {category.name} yet.</p>
      ) : (
        <SpendingDays
          group={group}
          current={current}
          earlier={earlier}
          lead={(t) => <Avatar profile={people?.[t.uid]} size={32} />}
          rowTitle={(t) => (t.uid === user.uid ? 'You' : people?.[t.uid]?.name || 'Member')}
          onDelete={(t) => remove(t, category.name)}
        />
      )}
    </div>
  );
}
