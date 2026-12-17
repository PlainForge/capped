import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { addCategoryItem, itemsTotal, newItem, removeCategoryItem } from '../lib/data';
import { cleanAmount, currencySymbol, formatMoney, roundMoney } from '../lib/money';
import { friendlyError } from '../lib/util';
import { MoneyInput } from './Field';
import { useDialog } from './Dialog';
import Icon from './Icon';

// A category's list (subscriptions, bills): each item has a name and a fixed price, and the
// category's budget is their total. Anyone in the group can add an item; whoever added one, or the
// host, can remove it. `paid` maps item id → date it was paid this period.
//
// For a category that exists, changes are saved at once. For one being created (`draft`), the list
// lives in the form until it's saved: pass `items` and `onChange`.
export default function CategoryItems({ group, category, paid = {}, draft, items: draftItems, onChange }) {
  const { user } = useAuth();
  const ask = useDialog();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currency = group.currency || 'USD';
  const items = draft ? draftItems || [] : category?.items || [];
  const isHost = group.ownerId === user.uid;

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    const amount = roundMoney(price);
    if (!name.trim() || !(amount > 0)) return;
    const item = newItem(user.uid, name, amount);
    const ok = draft ? (onChange([...items, item]), true) : await run(() => addCategoryItem(group.id, category.id, item));
    if (ok) {
      setName('');
      setPrice('');
    }
  };

  const remove = async (item) => {
    if (draft) {
      onChange(items.filter((i) => i.id !== item.id));
      return;
    }
    const sure = await ask({
      title: `Remove ${item.name}?`,
      message: `The budget drops by ${formatMoney(item.amount, currency)}. Past spending on it stays.`,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (sure) run(() => removeCategoryItem(group.id, category.id, item.id));
  };

  return (
    <div className="items">
      <div className="items-head">
        <h3>List</h3>
        <span>
          {items.length} {items.length === 1 ? 'item' : 'items'} · {formatMoney(itemsTotal(items), currency)}
        </span>
      </div>
      {items.length > 0 && (
        <ul className="items-list">
          {items.map((item) => {
            const when = paid[item.id];
            const canRemove = draft || item.addedBy === user.uid || isHost;
            return (
              <li key={item.id} className={when ? 'paid' : ''}>
                <span className="items-name">
                  <strong>{item.name}</strong>
                  {when && (
                    <small>
                      <Icon name="check" size={13} /> Paid {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </small>
                  )}
                </span>
                <span className="items-price">{formatMoney(item.amount, currency)}</span>
                {canRemove && (
                  <button type="button" className="icon-btn small" aria-label={`Remove ${item.name}`} disabled={busy} onClick={() => remove(item)}>
                    <Icon name="close" size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {/* A <div>, not a <form>: this can sit inside the category editor's form. */}
      <div className="items-add" role="group" aria-label="Add an item">
        <input
          className="input"
          value={name}
          maxLength={40}
          placeholder="Item, e.g. Netflix"
          aria-label="Item name"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add(e)}
        />
        <MoneyInput
          symbol={currencySymbol(currency)}
          value={price}
          aria-label="Price"
          placeholder="Price"
          onChange={(e) => setPrice(cleanAmount(e.target.value))}
          onKeyDown={(e) => e.key === 'Enter' && add(e)}
        />
        <button type="button" className="btn primary" disabled={busy || !name.trim() || !(roundMoney(price) > 0)} onClick={add}>
          <Icon name="plus" size={18} /> Add
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
