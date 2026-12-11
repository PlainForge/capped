import { useEffect, useRef, useState } from 'react';
import { mountRecaptcha, normalizePhone } from '../lib/phone';
import { friendlyError } from '../lib/util';

// Two-step phone verification UI. `send(phone, verifier)` must resolve once the SMS is sent,
// `verify(code)` once the code is accepted.
export default function PhoneForm({ send, verify, sendLabel = 'Send code', verifyLabel = 'Verify' }) {
  const [cc, setCc] = useState('1');
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const captchaBox = useRef(null);
  const [verifier, setVerifier] = useState(null);
  const [solved, setSolved] = useState(false);
  const [captchaKey, setCaptchaKey] = useState(0); // bump to get a fresh reCAPTCHA

  useEffect(() => {
    if (sentTo || !captchaBox.current) return undefined;
    setVerifier(null);
    setSolved(false);
    return mountRecaptcha(captchaBox.current, {
      onReady: setVerifier,
      onSolved: () => setSolved(true),
      onExpired: () => setSolved(false),
    });
  }, [sentTo, captchaKey]);

  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  function onSend(e) {
    e.preventDefault();
    const phone = normalizePhone(cc, number);
    run(async () => {
      try {
        await send(phone, verifier);
        setSentTo(phone);
      } catch (err) {
        setCaptchaKey((k) => k + 1); // a reCAPTCHA token can only be used once
        throw err;
      }
    });
  }

  function onVerify(e) {
    e.preventDefault();
    run(() => verify(code));
  }

  if (sentTo) {
    return (
      <form className="stack" onSubmit={onVerify}>
        <p className="muted">
          We texted a 6-digit code to <strong>{sentTo}</strong>.
        </p>
        <label className="field">
          <span className="field-label">Code</span>
          <input
            className="input code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            autoFocus
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || code.length < 6}>
          {busy ? 'Checking…' : verifyLabel}
        </button>
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            setSentTo(null);
            setCode('');
            setError('');
          }}
        >
          Use a different number
        </button>
      </form>
    );
  }

  return (
    <form className="stack" onSubmit={onSend}>
      <div className="field">
        <span className="field-label" id="phone-label">
          Phone number
        </span>
        <div className="phone-row">
          <span className="cc">
            +
            <input
              aria-label="Country code"
              inputMode="numeric"
              value={cc}
              maxLength={4}
              onChange={(e) => setCc(e.target.value.replace(/\D/g, ''))}
            />
          </span>
          <input
            className="input"
            aria-labelledby="phone-label"
            type="tel"
            autoComplete="tel-national"
            placeholder="555 123 4567"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            autoFocus
          />
        </div>
      </div>
      <div className="captcha" ref={captchaBox} />
      {error && <p className="error">{error}</p>}
      <button
        className="btn primary"
        disabled={busy || !verifier || !solved || number.replace(/\D/g, '').length < 4}
      >
        {busy ? 'Sending…' : sendLabel}
      </button>
    </form>
  );
}
