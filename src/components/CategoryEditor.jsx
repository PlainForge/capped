import { useState } from 'react';
import { deleteCategory, saveCategory } from '../lib/data';
import { cleanAmount, currencySymbol, formatMoney, roundMoney } from '../lib/money';
import { categoryVars, DEFAULT_ICON, DEFAULT_ICON_COLOR, guessStyle } from '../lib/categoryStyle';
import { friendlyError } from '../lib/util';
import { Field, MoneyInput } from './Field';
import { useDialog } from './Dialog';
import CategoryIcon from './CategoryIcon';
import StylePicker from './StylePicker';

// Add a category (category = {}) or edit one: name, budget, description and its look.
export default function CategoryEditor({ group, category, periodLabel, onDone }) {
  const ask = useDialog();
  const [name, setName] = useState(category.name || '');
  const [budget, setBudget] = useState(category.budget ? String(category.budget) : '');
  const [description, setDescription] = useState(category.description || '');
  const [style, setStyle] = useState({
    icon: category.icon || DEFAULT_ICON,
    iconColor: category.iconColor || DEFAULT_ICON_COLOR,
    color: category.color || null,
  });
  const [styleTouched, setStyleTouched] = useState(Boolean(category.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currency = group.currency || 'USD';

  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      onDone();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  const preview = { ...style, name };

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveCategory(group.id, { id: category.id, name, budget: roundMoney(budget), description, ...style }));
      }}
    >
      <div className="cat-preview" style={categoryVars(preview)}>
        <CategoryIcon category={preview} size={48} />
        <span>
          <strong>{name.trim() || 'Category name'}</strong>
          <small>
            {formatMoney(roundMoney(budget), currency)} {periodLabel}
          </small>
        </span>
      </div>
      <Field label="Name">
        <input
          className="input"
          value={name}
          maxLength={30}
          placeholder="e.g. Groceries"
          onChange={(e) => {
            setName(e.target.value);
            if (!styleTouched) {
              const guess = guessStyle(e.target.value);
              setStyle((s) => ({ ...s, ...(guess || { icon: DEFAULT_ICON, iconColor: DEFAULT_ICON_COLOR }) }));
            }
          }}
          autoFocus={!category.id}
        />
      </Field>
      <Field label={`Budget ${periodLabel}`} hint="Shared by everyone in the group.">
        <MoneyInput symbol={currencySymbol(currency)} value={budget} onChange={(e) => setBudget(cleanAmount(e.target.value))} />
      </Field>
      <Field label="Description (optional)">
        <textarea className="input" rows={2} maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <StylePicker
        {...style}
        onChange={(patch) => {
          setStyleTouched(true);
          setStyle((s) => ({ ...s, ...patch }));
        }}
      />
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy || !name.trim()}>
        {category.id ? 'Save changes' : 'Add category'}
      </button>
      {category.id && (
        <button
          type="button"
          className="btn ghost danger"
          disabled={busy}
          onClick={async () => {
            const ok = await ask({
              title: `Delete ${category.name}?`,
              message: 'Its past spending stays in the activity list.',
              confirmLabel: 'Delete category',
              danger: true,
            });
            if (ok) run(() => deleteCategory(group.id, category.id));
          }}
        >
          Delete category
        </button>
      )}
    </form>
  );
}
