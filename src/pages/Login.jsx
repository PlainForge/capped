import { useRef } from 'react';
import { signInWithPhoneNumber } from 'firebase/auth';
import { auth } from '../firebase';
import { authTestMode } from '../config';
import PhoneForm from '../components/PhoneForm';

export default function Login() {
  const confirmation = useRef(null);
  return (
    <main className="center-page enter-fade">
      <div className="card narrow">
        <h1 className="brand">Capped</h1>
        <p className="lede">Shared spending limits for you and the people you budget with.</p>
        {authTestMode && (
          <p className="notice banner">
            Test mode: only the test phone numbers set in the Firebase console work, and no text is
            sent. Use the code you set there.
          </p>
        )}
        <PhoneForm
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
