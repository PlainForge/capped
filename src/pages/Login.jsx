import { useRef, useState } from 'react';
import { signInWithPhoneNumber } from 'firebase/auth';
import { auth, setDevAuthMode } from '../firebase';
import { devAuthMode, devAuthSwitch, useEmulators } from '../config';
import PhoneForm from '../components/PhoneForm';

const MODES = [
  ['test', 'Test numbers', 'Only the test numbers set in the Firebase console (Authentication → Sign-in method → Phone) work, with the code you set there. No text is sent.'],
  ['real', 'Real texts', 'Any number gets a real text, after the “I’m not a robot” check. Firebase sometimes refuses that check on localhost; if it does, use the deployed site.'],
];

export default function Login() {
  const confirmation = useRef(null);
  const [mode, setMode] = useState(devAuthMode);
  const info = MODES.find(([m]) => m === mode);

  return (
    <main className="center-page enter-fade">
      <div className="card narrow">
        <h1 className="brand">Capped</h1>
        <p className="lede">Shared spending limits for you and the people you budget with.</p>

        {/* Local development only: never shown in a production build. */}
        {useEmulators && import.meta.env.DEV && (
          <p className="notice banner">
            Emulators: any number works and no text is sent. The code appears on the next screen.
          </p>
        )}
        {devAuthSwitch && (
          <div className="dev-auth">
            <span className="dev-auth-label">Local sign-in</span>
            <div className="dev-auth-modes" role="radiogroup" aria-label="Local sign-in mode">
              {MODES.map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  className={mode === m ? 'on' : ''}
                  onClick={() => {
                    setDevAuthMode(m);
                    setMode(m);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <small>{info[2]}</small>
          </div>
        )}

        {/* A new mode needs a fresh reCAPTCHA, so the form starts over. */}
        <PhoneForm
          key={mode}
          sendLabel="Send code"
          verifyLabel="Sign in"
          send={async (phone, verifier) => {
            confirmation.current = await signInWithPhoneNumber(auth, phone, verifier);
          }}
          verify={(code) => confirmation.current.confirm(code)}
        />
      </div>
    </main>
  );
}
