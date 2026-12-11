import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatMoney, roundMoney } from '../lib/money';
import { timeframeInfo, toDate } from '../lib/period';
import { categoryFor } from '../lib/flex';
import { SpendingDays, useDeleteEntry } from './CategoryHistory';
import CategoryIcon from './CategoryIcon';
import Loader from './Loader';

// Everything spent in the group this period, newest first and grouped by day: who spent it and
// on what. You can delete your own entries; the host can delete anyone's.
export default function GroupActivity({ group, transactions, categories, people, onError }) {
  const { user } = useAuth();
  const remove = useDeleteEntry(group, onError);
  const tf = timeframeInfo(group.timeframe);
  const currency = group.currency || 'USD';
  const current = useMemo(
    () => (transactions || []).map((t) => ({ ...t, when: toDate(t.createdAt) || new Date() })),
    [transactions],
  );
  if (!transactions) return <Loader />;

  const spent = roundMoney(current.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const who = (t) => (t.uid === user.uid ? 'You' : people?.[t.uid]?.name || 'Member');

  return (
    <div className="history">
      <div className="history-summary">
        <div>
          <small>Spent {tf.current.toLowerCase()}</small>
          <strong>{formatMoney(spent, currency)}</strong>
        </div>
        <div>
          <small>Entries</small>
          <strong>{current.length}</strong>
        </div>
      </div>
      <SpendingDays
        group={group}
        current={current}
        earlier={[]}
        lead={(t) => <CategoryIcon category={categoryFor(t, categories)} size={36} />}
        rowTitle={(t) => categoryFor(t, categories)?.name || 'Deleted category'}
        note={who}
        onDelete={(t) => remove(t, categoryFor(t, categories)?.name)}
      />
    </div>
  );
}
