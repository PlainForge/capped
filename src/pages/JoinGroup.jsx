import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { joinGroup, lookupCode, updateProfile } from '../lib/data';
import { cleanCode, friendlyError } from '../lib/util';
import { Field } from '../components/Field';
import Page from '../components/Page';
import Icon from '../components/Icon';

export default function JoinGroup() {
  const { user, profile } = useAuth();
  const groups = useGroups();
  const navigate = useNavigate();
  const { state } = useLocation();
  const params = useParams();
  const backTo = state?.from || '/';

  const [code, setCode] = useState(cleanCode(params.code || ''));
  const [found, setFound] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function find(c) {
    setBusy(true);
    setError('');
    try {
      const result = await lookupCode(c);
      if (!result) setError('No group uses that code. Check it and try again.');
      setFound(result);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (params.code && cleanCode(params.code).length === 6) find(cleanCode(params.code));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function join(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const id = await joinGroup(user.uid, found, password);
      if (!profile.defaultGroupId) await updateProfile(user.uid, { defaultGroupId: id });
      navigate(`/g/${id}`, { replace: true, state: { dir: 'up' } });
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <Page className="form-page">
      <header className="topbar">
        <Link className="nav-pill" to={groups?.length ? backTo : '/new'} state={{ dir: 'down' }}>
          <Icon name="left" />
          <span>Back</span>
        </Link>
      </header>

      {!found ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            find(code);
          }}
        >
          <div>
            <h1>Join a budget group</h1>
            <p className="muted">Ask the group’s host for its 6-character code.</p>
          </div>
          <Field label="Group code">
            <input
              className="input code-input"
              value={code}
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="ABC123"
              onChange={(e) => setCode(cleanCode(e.target.value))}
              autoFocus
            />
          </Field>
          {error && <p className="error">{error}</p>}
          <button className="btn primary" disabled={busy || code.length !== 6}>
            {busy ? 'Looking…' : 'Find group'}
          </button>
        </form>
      ) : (
        <form className="stack" onSubmit={join}>
          <div>
            <p className="muted">You’re joining</p>
            <h1>{found.name}</h1>
          </div>
          {found.hasPassword && (
            <Field label="Group password">
              <input
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
              />
            </Field>
          )}
          {error && <p className="error">{error}</p>}
          <button className="btn primary" disabled={busy || (found.hasPassword && !password)}>
            {busy ? 'Joining…' : 'Join group'}
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              setFound(null);
              setError('');
            }}
          >
            Use a different code
          </button>
        </form>
      )}
    </Page>
  );
}
