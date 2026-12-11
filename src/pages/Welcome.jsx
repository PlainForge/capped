import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { updateProfile } from '../lib/data';
import { friendlyError } from '../lib/util';

export default function Welcome() {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateProfile(user.uid, { name: name.trim() });
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <main className="center-page enter-fade">
      <form className="card narrow stack" onSubmit={submit}>
        <h1>Welcome to Capped</h1>
        <p className="muted">What should the people in your budget groups call you?</p>
        <label className="field">
          <span className="field-label">Your name</span>
          <input
            className="input"
            value={name}
            maxLength={40}
            autoComplete="given-name"
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || !name.trim()}>
          Continue
        </button>
      </form>
    </main>
  );
}
