import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { firebaseConfigured } from './config';
import './styles.css';

const App = lazy(() => import('./App'));

function SetupNotice() {
  return (
    <main className="center-page">
      <div className="card narrow">
        <h1 className="brand">Capped</h1>
        <p>Firebase isn't configured yet.</p>
        <p className="muted">
          Copy <code>.env.example</code> to <code>.env.local</code>, fill in your Firebase web app
          keys, and restart <code>npm run dev</code>.
        </p>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {firebaseConfigured ? (
      <Suspense fallback={<div className="loader" aria-label="Loading" />}>
        <App />
      </Suspense>
    ) : (
      <SetupNotice />
    )}
  </StrictMode>,
);
