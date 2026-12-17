import { useState } from 'react';
import { categoryVars } from '../lib/categoryStyle';
import { formatMoney, roundMoney } from '../lib/money';
import CategoryIcon from './CategoryIcon';
import Icon from './Icon';
import Sheet from './Sheet';

// Every category of the group in one list, to jump straight to one instead of swiping through.
// With many categories a search box filters them by name.
export default function CategoryPicker({ open, onClose, categories, index, spentBy, currency, onPick }) {
  const [filter, setFilter] = useState('');
  const close = () => {
    setFilter('');
    onClose();
  };
  const term = filter.trim().toLowerCase();
  const shown = categories
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !term || c.name.toLowerCase().includes(term) || (c.description || '').toLowerCase().includes(term));

  return (
    <Sheet open={open} onClose={close} title="Categories">
      {categories.length > 8 && (
        <label className="field picker-search">
          <span className="sr-only">Find a category</span>
          <input
            className="input"
            type="search"
            placeholder="Find a category"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            enterKeyHint="search"
          />
        </label>
      )}
      <ul className="picker-list">
        {shown.map(({ c, i }) => {
          const spent = spentBy[c.id] || 0;
          const left = roundMoney((Number(c.budget) || 0) - spent);
          const pct = c.budget > 0 ? Math.min(100, (spent / c.budget) * 100) : spent > 0 ? 100 : 0;
          const on = i === index;
          return (
            <li key={c.id}>
              <button
                type="button"
                className={`picker-row ${on ? 'on' : ''}`}
                style={categoryVars(c)}
                aria-current={on ? 'true' : undefined}
                onClick={() => {
                  onPick(i);
                  close();
                }}
              >
                <CategoryIcon category={c} size={36} />
                <span className="picker-text">
                  <strong>{c.name}</strong>
                  <span className={`bar ${left < 0 ? 'over' : pct > 80 ? 'warn' : ''}`} aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </span>
                </span>
                <span className={`picker-left ${left < 0 ? 'over' : ''}`}>
                  {left < 0 ? `${formatMoney(-left, currency)} over` : `${formatMoney(left, currency)} left`}
                </span>
                {on && <Icon name="check" size={18} />}
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="muted small-text">No category matches “{filter}”.</li>}
      </ul>
    </Sheet>
  );
}
