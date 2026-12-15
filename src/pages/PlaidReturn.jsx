import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { resumeLink } from '../lib/bank';
import Page from '../components/Page';
import Loader from '../components/Loader';

// Banks that sign in on their own website (OAuth) send people back here. Plaid Link opens again
// to finish, then it's back to Profile.
export default function PlaidReturn() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    resumeLink()
      .then(() => navigate('/me', { replace: true }))
      .catch((e) => setError(e.message || 'Linking the bank didn’t finish.'));
  }, [navigate]);

  return (
    <Page className="settings-page">
      {error ? (
        <>
          <p className="error">{error}</p>
          <button className="btn primary full" onClick={() => navigate('/me', { replace: true })}>
            Back to Profile
          </button>
        </>
      ) : (
        <Loader />
      )}
    </Page>
  );
}
