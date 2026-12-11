import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCategories, useMemberSpending } from '../lib/hooks';
import { formatMoney } from '../lib/money';
import { timeframeInfo } from '../lib/period';
import { categoryFor, withFlex } from '../lib/flex';
import { SpendingDays, useDeleteEntry, usePeriodSplit } from './CategoryHistory';
import Avatar from './Avatar';
import CategoryIcon from './CategoryIcon';
import Loader from './Loader';

// One member's spending in a group and the category each entry was in. You can delete your own
// entries; the host can delete anyone's.
export default function MemberSpending({ group, uid, people, onError }) {
  const { user } = useAuth();
  const list = useMemberSpending(group.id, uid);
  const own = useCategories(group.id);
  const categories = useMemo(() => withFlex(own, group) || [], [own, group]);
  const { current, earlier, spent } = usePeriodSplit(list, group);
  const remove = useDeleteEntry(group, onError);
  const currency = group.currency || 'USD';
  const tf = timeframeInfo(group.timeframe);
  const person = people?.[uid];
  const name = uid === user.uid ? 'You' : person?.name || 'Member';

  // This period's spending per category, biggest first.
  const byCategory = useMemo(() => {
    const map = new Map();
    current.forEach((t) => {
      const c = categoryFor(t, categories);
      const key = c?.id || 'deleted';
      const row = map.get(key) || { c, total: 0 };
      row.total += Number(t.amount) || 0;
      map.set(key, row);
    });
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [current, categories]);

  return (
    <div className="member-spending">
      <div className="member-spending-head">
        <Avatar profile={person} size={56} />
        <div className="history-title">
          <strong>
            {uid === user.uid ? 'Your spending' : `${person?.name || 'Member'}’s spending`}
            {uid === group.ownerId && <span className="chip host">Host</span>}
          </strong>
          <small>
            {formatMoney(spent, currency)} {tf.current.toLowerCase()} · {current.length}{' '}
            {current.length === 1 ? 'entry' : 'entries'}
          </small>
        </div>
      </div>

      {byCategory.length > 0 && (
        <div className="member-cats">
          {byCategory.map(({ c, total }) => (
            <span key={c?.id || 'deleted'} className="member-cat">
              <CategoryIcon category={c} size={24} />
              <span>{c?.name || 'Deleted category'}</span>
              <strong>{formatMoney(total, currency)}</strong>
            </span>
          ))}
        </div>
      )}

      {list === undefined || own === undefined ? (
        <Loader />
      ) : !current.length && !earlier.length ? (
        <p className="muted history-empty">{name === 'You' ? 'You haven’t' : `${name} hasn’t`} spent anything in this group yet.</p>
      ) : (
        <SpendingDays
          group={group}
          current={current}
          earlier={earlier}
          lead={(t) => <CategoryIcon category={categoryFor(t, categories)} size={36} />}
          rowTitle={(t) => categoryFor(t, categories)?.name || 'Deleted category'}
          onDelete={(t) => remove(t, categoryFor(t, categories)?.name)}
        />
      )}
    </div>
  );
}
