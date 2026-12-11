export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

// Local development only (never in a production build): how phone sign-in works.
//   'test' - only the test phone numbers set in the Firebase console work; no text is sent and the
//            reCAPTCHA is skipped (Firebase often rejects it on localhost).
//   'real' - real numbers get a real text, after the reCAPTCHA. Firebase may refuse it on localhost.
// Starts from VITE_AUTH_TEST_MODE; the switch on the sign-in page changes it and remembers it.
// With the emulators (VITE_USE_EMULATORS=true) any number works and the code is shown on screen.
export const devAuthSwitch = import.meta.env.DEV && !useEmulators;
const AUTH_MODE_KEY = 'capped-dev-auth-mode';

export function devAuthMode() {
  if (!devAuthSwitch) return 'real';
  const saved = localStorage.getItem(AUTH_MODE_KEY);
  if (saved === 'test' || saved === 'real') return saved;
  return import.meta.env.VITE_AUTH_TEST_MODE === 'true' ? 'test' : 'real';
}

export function saveDevAuthMode(mode) {
  localStorage.setItem(AUTH_MODE_KEY, mode);
}

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || (useEmulators ? 'demo-key' : undefined),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || (useEmulators ? 'demo-capped' : undefined),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
