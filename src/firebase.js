import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { devAuthMode, devAuthSwitch, firebaseConfig, saveDevAuthMode, useEmulators } from './config';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.useDeviceLanguage();

// Local development: 'test' skips the reCAPTCHA so the console's test numbers sign in (see config.js).
export function setDevAuthMode(mode) {
  if (!devAuthSwitch) return;
  saveDevAuthMode(mode);
  auth.settings.appVerificationDisabledForTesting = mode === 'test';
}
if (devAuthSwitch) setDevAuthMode(devAuthMode());

export const db = initializeFirestore(app, {
  localCache: useEmulators
    ? memoryLocalCache()
    : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// The emulators run on the computer serving the app. Using the page's own host (not 127.0.0.1)
// lets a phone on the same Wi-Fi open http://<computer's IP>:5173 and still reach them.
export const emulatorHost = useEmulators ? window.location.hostname : null;
if (useEmulators) {
  connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, emulatorHost, 8080);
}
