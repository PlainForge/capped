import { RecaptchaVerifier } from 'firebase/auth';
import { auth, emulatorHost } from '../firebase';
import { firebaseConfig, useEmulators } from '../config';

// Emulators only: the code the Auth emulator "texted" to this number (it sends no real text).
export async function emulatorCode(phone) {
  if (!useEmulators) return null;
  const url = `http://${emulatorHost}:9099/emulator/v1/projects/${firebaseConfig.projectId}/verificationCodes`;
  for (let i = 0; i < 10; i += 1) {
    try {
      const { verificationCodes = [] } = await (await fetch(url)).json();
      const hit = verificationCodes.filter((v) => v.phoneNumber === phone).pop();
      if (hit) return hit.code;
    } catch {
      /* emulator not reachable yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

function isDark() {
  const forced = document.documentElement.dataset.theme;
  if (forced) return forced === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

// Renders a visible reCAPTCHA checkbox inside `container`. Returns a cleanup function.
export function mountRecaptcha(container, { onSolved, onExpired, onReady }) {
  const el = document.createElement('div');
  container.appendChild(el);
  const verifier = new RecaptchaVerifier(auth, el, {
    size: 'normal',
    theme: isDark() ? 'dark' : 'light',
    callback: onSolved,
    'expired-callback': onExpired,
  });
  let alive = true;
  verifier
    .render()
    .then(() => alive && onReady(verifier))
    .catch(() => {});
  return () => {
    alive = false;
    try {
      verifier.clear();
    } catch {
      /* already cleared */
    }
    el.remove();
  };
}

export function normalizePhone(countryCode, number) {
  const cc = String(countryCode).replace(/[^\d]/g, '');
  const n = String(number).replace(/[^\d]/g, '');
  if (String(number).trim().startsWith('+')) return `+${n}`;
  return `+${cc}${n}`;
}
