export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

// Dev only: skip the reCAPTCHA check so the Firebase console's test phone numbers work on localhost.
// Real numbers will NOT receive texts while this is on.
export const authTestMode = import.meta.env.DEV && import.meta.env.VITE_AUTH_TEST_MODE === 'true';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || (useEmulators ? 'demo-key' : undefined),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || (useEmulators ? 'demo-capped' : undefined),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
