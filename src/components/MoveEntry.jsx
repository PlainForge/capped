import { useState } from 'react';
import { setDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { moveTransaction } from '../lib/data';
import { useCategories } from '../lib/hooks';
import { flexCategory } from '../lib/flex';
import { categoryVars } from '../lib/categoryStyle';
import { merchantsRef } from '../lib/pending';
import { friendlyError } from '../lib/util';
import { merchantKey } from '../../functions/match.js';
import CategoryIcon from './CategoryIcon';

// Moves one of your entries to another category, or to an item of a list category. For automatic
// entries (a bank or Apple Pay) it can also remember the shop, so its next payments go there too.
export default function MoveEntry({ group, entry, onDone }) {
  const { user } = useAuth();
  const own = useCategories(group.id);
  const [remember, setRemember] = useState(Boolean(entry.merchant));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const options = own
    ? [
        ...own.flatMap((c) => [{ c }, ...(c.itemized ? (c.items || []).map((it) => ({ c, it })) : [])]),
        { c: flexCategory(own, group) },
      ].filter(({ c, it }) => !(c.id === entry.categoryId && (it?.id || null) === (entry.itemId || null)))
    : [];

  const move = async (c, it) => {
    setBusy(true);
    setError('');
    try {
      await moveTransaction(group.id, entry.id, c.id, it);
      const key = merchantKey(entry.merchant);
      if (remember && key) {
        await setDoc(merchantsRef(user.uid), { byGroup: { [group.id]: { [key]: it ? { c: c.id, i: it.id } : c.id } } }, { merge: true });
      }
      onDone();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <div className="move-entry">
      <p className="small-text muted">Move to</p>
      <div className="move-chips">
        {options.map(({ c, it }) => (
          <button
            key={`${c.id}/${it?.id || ''}`}
            type="button"
            className="move-chip"
            style={categoryVars(c)}
            disabled={busy}
            onClick={() => move(c, it)}
          >
            <CategoryIcon category={c} size={22} />
            <span>{it ? `${c.name} · ${it.name}` : c.name}</span>
          </button>
        ))}
      </div>
      {entry.merchant && (
        <label className="pending-remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>
            Always put <strong>{entry.merchant}</strong> there
          </span>
        </label>
      )}
      {error && <p className="error">{error}</p>}
      <button type="button" className="pill-btn quiet" onClick={onDone}>
        Cancel
      </button>
    </div>
  );
}
