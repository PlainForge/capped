import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePane } from '../lib/pane';
import { useFitToScreen } from '../lib/fit';
import { PhoneAuthProvider, signOut, updatePhoneNumber } from 'firebase/auth';
import { auth } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { setProfileIncome, updateProfile } from '../lib/data';
import { useFinance } from '../lib/hooks';
import { cleanAmount, currencySymbol, formatMoney, roundMoney } from '../lib/money';
import { hasOwnIncome, INCOME_PERIODS } from '../lib/income';
import { friendlyError, resizeImage } from '../lib/util';
import { DATE_DISPLAY_OPTIONS } from '../lib/options';
import Select from '../components/Select';
import { Field, MoneyInput } from '../components/Field';
import Page from '../components/Page';
import Icon from '../components/Icon';
import Avatar from '../components/Avatar';
import Sheet from '../components/Sheet';
import PhoneForm from '../components/PhoneForm';
import { AutoSpendRow } from '../components/AutoSpend';

const THEMES = [
  ['system', 'Device', 'device'],
  ['light', 'Light', 'sun'],
  ['dark', 'Dark', 'moon'],
];

function SectionTitle({ icon, title, sub }) {
  return (
    <div className="section-title">
      <span className="section-icon">
        <Icon name={icon} size={20} />
      </span>
      <span>
        <h2>{title}</h2>
        {sub && <small>{sub}</small>}
      </span>
    </div>
  );
}

export default function UserSettings() {
  const { user, profile } = useAuth();
  const groups = useGroups();
  const navigate = useNavigate();
  const { state } = useLocation();
  const pane = usePane();
  // As a column on a big screen, the page tightens step by step until it fits without scrolling.
  const [fit, fitRef] = useFitToScreen(3, pane ? 'pane' : 'page');
  const fileRef = useRef(null);
  const [name, setName] = useState(profile.name);
  const [editingName, setEditingName] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => setName(profile.name), [profile.name]);

  const back = () => navigate(state?.from || '/', { state: { dir: 'right' } });

  async function act(fn, done) {
    setError('');
    setNotice('');
    try {
      await fn();
      if (done) setNotice(done);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    act(async () => {
      const photoURL = await resizeImage(file);
      await updateProfile(user.uid, { photoURL });
    }, 'Photo updated');
  }

  const nameDirty = name.trim() && name.trim() !== profile.name;
  const themeIndex = Math.max(0, THEMES.findIndex(([value]) => value === (profile.theme || 'system')));

  function saveName(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setEditingName(false);
    if (nameDirty) act(() => updateProfile(user.uid, { name: name.trim() }), 'Name saved');
  }
  function cancelName() {
    setName(profile.name);
    setEditingName(false);
  }

  return (
    <Page className="settings-page profile-page" {...(pane ? { ref: fitRef, 'data-fit': fit } : {})}>
      <header className="topbar sticky">
        <button className="pill-btn quiet signout-pill" onClick={() => signOut(auth)}>
          <Icon name="logout" size={16} /> Sign out
        </button>
        <span className="topbar-title">
          <small>Your account</small>
          <span>Profile & app</span>
        </span>
        <div className="topbar-end">
          {!pane && (
            <button className="nav-pill" onClick={back}>
              <span>Spending</span>
              <Icon name="right" size={20} />
            </button>
          )}
        </div>
      </header>

      {error && <p className="error banner">{error}</p>}
      {notice && (
        <p className="notice banner" role="status">
          {notice}
        </p>
      )}

      {/* You: photo, name and phone number, each editable right here. */}
      <section className="profile-hero">
        <button className="avatar-edit" onClick={() => fileRef.current.click()} aria-label="Change photo">
          <Avatar profile={profile} size={92} />
          <span className="avatar-badge">
            <Icon name="camera" size={16} />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPhoto} />
        <div className="profile-hero-actions">
          <button className="pill-btn" onClick={() => fileRef.current.click()}>
            <Icon name="camera" size={16} /> {profile.photoURL ? 'Change photo' : 'Add photo'}
          </button>
          {profile.photoURL && (
            <button
              className="pill-btn quiet"
              onClick={() => act(() => updateProfile(user.uid, { photoURL: '' }), 'Photo removed')}
            >
              Remove
            </button>
          )}
        </div>

        <div className="profile-fields">
          {editingName ? (
            <form className="setting-row editing" onSubmit={saveName}>
              <span className="setting-row-icon">
                <Icon name="user" size={18} />
              </span>
              <label className="setting-row-text">
                <small>Name</small>
                <input
                  className="inline-input"
                  value={name}
                  maxLength={40}
                  autoFocus
                  autoComplete="given-name"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && cancelName()}
                />
              </label>
              <button type="button" className="pill-btn quiet" onClick={cancelName}>
                Cancel
              </button>
              <button className="pill-btn solid" disabled={!name.trim()}>
                Save
              </button>
            </form>
          ) : (
            <div className="setting-row">
              <span className="setting-row-icon">
                <Icon name="user" size={18} />
              </span>
              <span className="setting-row-text">
                <small>Name</small>
                <span>{profile.name}</span>
              </span>
              <button className="pill-btn" onClick={() => setEditingName(true)} aria-label="Edit name">
                <Icon name="pencil" size={15} /> Edit
              </button>
            </div>
          )}
          <div className="setting-row">
            <span className="setting-row-icon">
              <Icon name="phone" size={18} />
            </span>
            <span className="setting-row-text">
              <small>Phone number</small>
              <span>{user.phoneNumber}</span>
            </span>
            <button className="pill-btn" onClick={() => setPhoneOpen(true)} aria-label="Change phone number">
              Change
            </button>
          </div>
          <p className="profile-fields-hint">Your name is what your groups see. Your phone number is how you sign in.</p>
        </div>
      </section>

      <section className="section">
        <SectionTitle icon="wallet" title="Income" sub="Required · private to you" />
        <ProfileIncome uid={user.uid} groups={groups || []} onError={setError} onSaved={setNotice} />
      </section>

      <section className="section">
        <SectionTitle icon="sliders" title="App settings" sub="Saved to your account on every device" />
        <div className="field">
          <span className="field-label theme-picker-label">Appearance</span>
          {/* One track; the highlight slides under whichever option is chosen. */}
          <div
            className="theme-picker"
            role="radiogroup"
            aria-label="Appearance"
            style={{ '--i': themeIndex, '--n': THEMES.length }}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = THEMES[(themeIndex + step + THEMES.length) % THEMES.length][0];
              act(() => updateProfile(user.uid, { theme: next }));
              e.currentTarget.querySelectorAll('button')[(themeIndex + step + THEMES.length) % THEMES.length]?.focus();
            }}
          >
            <span className="theme-thumb" aria-hidden="true" />
            {THEMES.map(([value, label, icon]) => {
              const on = (profile.theme || 'system') === value;
              return (
                <button
                  key={value}
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  className={on ? 'on' : ''}
                  onClick={() => act(() => updateProfile(user.uid, { theme: value }))}
                >
                  <Icon name={icon} size={22} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <Field label="Date on the spending page" as="div" hint="Tap the date there to log spending on an earlier day.">
          <Select
            label="Date on the spending page"
            value={profile.dateDisplay || 'both'}
            options={DATE_DISPLAY_OPTIONS}
            onChange={(v) => act(() => updateProfile(user.uid, { dateDisplay: v }))}
          />
        </Field>
        {groups?.length > 0 && (
          <Field label="Default group" as="div" hint="The group Capped opens first.">
            <Select
              label="Default group"
              value={profile.defaultGroupId || ''}
              options={[
                { value: '', label: 'First group in my list' },
                ...groups.map((g) => ({ value: g.id, label: g.name })),
              ]}
              onChange={(v) => act(() => updateProfile(user.uid, { defaultGroupId: v || null }), 'Default group saved')}
            />
          </Field>
        )}
        <AutoSpendRow uid={user.uid} groups={groups || []} />
      </section>

      <p className="app-foot">Capped · spend less than you planned</p>

      <Sheet open={phoneOpen} onClose={() => setPhoneOpen(false)} title="Change phone number">
        <ChangePhone
          onDone={(phone) => {
            setPhoneOpen(false);
            act(() => updateProfile(user.uid, { phone }), 'Phone number updated');
          }}
        />
      </Sheet>
    </Page>
  );
}

function ChangePhone({ onDone }) {
  const pending = useRef(null);
  return (
    <PhoneForm
      sendLabel="Send code to new number"
      verifyLabel="Update number"
      send={async (phone, verifier) => {
        const provider = new PhoneAuthProvider(auth);
        const verificationId = await provider.verifyPhoneNumber(phone, verifier);
        pending.current = { verificationId, phone };
      }}
      verify={async (code) => {
        const cred = PhoneAuthProvider.credential(pending.current.verificationId, code);
        await updatePhoneNumber(auth.currentUser, cred);
        onDone(pending.current.phone);
      }}
    />
  );
}

function ProfileIncome({ uid, groups, onError, onSaved }) {
  const finance = useFinance(uid);
  const saved = finance?.income || null;
  const [amount, setAmount] = useState('');
  const [per, setPer] = useState('month');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (finance === undefined) return;
    setAmount(saved?.amount ? String(saved.amount) : '');
    setPer(saved?.per || 'month');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finance]);

  const currency = groups[0]?.currency || 'USD';
  const dirty = roundMoney(amount) !== roundMoney(saved?.amount) || (saved && per !== (saved.per || 'month'));

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const value = roundMoney(amount);
      if (!(value > 0)) return; // income is required
      await setProfileIncome(uid, { amount: value, per }, groups);
      onSaved(`Income saved: ${formatMoney(value, currency)} ${INCOME_PERIODS.find((p) => p.value === per).label}`);
    } catch (err) {
      onError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  if (finance === undefined) return null;
  return (
    <form className="inline-form" onSubmit={save}>
      <div className="income-row">
        <Field label="Your income">
          <MoneyInput symbol={currencySymbol(currency)} value={amount} onChange={(e) => setAmount(cleanAmount(e.target.value))} />
        </Field>
        <Field label="Paid" as="div">
          <Select label="Paid" value={per} options={INCOME_PERIODS} onChange={setPer} />
        </Field>
      </div>
      <p className="field-hint">
        Your groups use it automatically, converted to each group’s budget period. You can set a different
        amount for one group in its settings.
      </p>
      {groups.length > 0 && (
        <div className="income-uses">
          {groups.map((g) => (
            <span key={g.id} className={`income-use ${hasOwnIncome(g, uid) ? 'own' : ''}`}>
              {g.name}
              <small>{hasOwnIncome(g, uid) ? 'own amount' : saved?.amount ? 'uses this' : 'none yet'}</small>
            </span>
          ))}
        </div>
      )}
      {dirty && !(roundMoney(amount) > 0) && <p className="error small-text">Income is required. Flex is worked out from it.</p>}
      {dirty && roundMoney(amount) > 0 && (
        <button className="btn primary small" disabled={busy}>
          {busy ? 'Saving…' : 'Save income'}
        </button>
      )}
    </form>
  );
}
