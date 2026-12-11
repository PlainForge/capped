import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { createGroup, updateProfile } from '../lib/data';
import { cleanAmount, currencySymbol, formatMoney, roundMoney } from '../lib/money';
import { scaleIncome } from '../lib/income';
import { useFinance } from '../lib/hooks';
import ResetDateCard from '../components/ResetDateCard';
import { defaultResetDate, startOfDay, timeframeInfo } from '../lib/period';
import { CURRENCY_OPTIONS, TIMEFRAME_OPTIONS } from '../lib/options';
import Select from '../components/Select';
import Sheet from '../components/Sheet';
import DatePicker from '../components/DatePicker';
import { friendlyError } from '../lib/util';
import { Field, MoneyInput } from '../components/Field';
import Page from '../components/Page';
import Icon from '../components/Icon';

export default function CreateGroup() {
  const { user, profile } = useAuth();
  const groups = useGroups();
  const navigate = useNavigate();
  const { state } = useLocation();
  const hasGroups = groups?.length > 0;
  const backTo = state?.from || '/';

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(groups?.[0]?.currency || 'USD');
  const [timeframe, setTimeframe] = useState('month');
  const [maxMembers, setMaxMembers] = useState(2);
  const [income, setIncome] = useState('');
  const [resetAt, setResetAt] = useState(defaultResetDate);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const finance = useFinance(user.uid);
  const profileIncome = finance?.income?.amount > 0 ? finance.income : null;
  const draft = { timeframe, resetAt, periodStartAt: new Date() };
  const fromProfile = scaleIncome(profileIncome, draft);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const id = await createGroup(user.uid, {
        name,
        currency,
        timeframe,
        maxMembers,
        income: income === '' ? null : roundMoney(income),
        profileIncome,
        resetAt,
      });
      if (!profile.defaultGroupId || !hasGroups) await updateProfile(user.uid, { defaultGroupId: id });
      navigate(`/g/${id}`, { replace: true, state: { dir: 'up' } });
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <Page className="form-page">
      <header className="topbar">
        {hasGroups ? (
          <Link className="nav-pill" to={backTo} state={{ dir: 'down' }}>
            <Icon name="left" />
            <span>Back</span>
          </Link>
        ) : (
          <span />
        )}
      </header>
      <form className="stack" onSubmit={submit}>
        <div>
          <h1>{hasGroups ? 'New budget group' : 'Create your first budget group'}</h1>
          <p className="muted">
            A group holds the categories and limits you share. You can invite someone once it’s
            made.
          </p>
        </div>

        <Field label="Group name">
          <input
            className="input"
            value={name}
            maxLength={40}
            placeholder="e.g. Home, Trip to Japan"
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </Field>

        <div className="two-col">
          <Field label="Currency" as="div">
            <Select label="Currency" value={currency} onChange={setCurrency} options={CURRENCY_OPTIONS} />
          </Field>
          <Field label="Budget resets" as="div">
            <Select label="Budget resets" value={timeframe} onChange={setTimeframe} options={TIMEFRAME_OPTIONS} />
          </Field>
        </div>

        {timeframe === 'date' && <ResetDateCard date={resetAt} onChange={() => setPickerOpen(true)} />}
        {timeframe === 'manual' && (
          <div className="reset-card">
            <span className="reset-tile blank" aria-hidden="true">
              <Icon name="reset" size={26} />
            </span>
            <span className="reset-text">
              <small>Never resets on its own</small>
              <strong>Starts today</strong>
              <span className="reset-until">Tap Reset now in group settings to start over</span>
            </span>
          </div>
        )}

        <Field
          label={`Your income ${timeframeInfo(timeframe).per} (optional)`}
          hint={
            profileIncome
              ? `Leave it empty to use your profile income (${formatMoney(fromProfile, currency)} ${timeframeInfo(timeframe).per}), or type an amount just for this group.`
              : 'Everyone’s income is added together for the group. You can also set it once in Profile.'
          }
        >
          <MoneyInput
            symbol={currencySymbol(currency)}
            value={income}
            placeholder={profileIncome ? String(fromProfile) : '0'}
            onChange={(e) => setIncome(cleanAmount(e.target.value))}
          />
        </Field>

        <div className="field">
          <span className="field-label">People who can join</span>
          <div className="stepper">
            <button type="button" className="round-btn" aria-label="Fewer people" onClick={() => setMaxMembers((n) => Math.max(1, n - 1))}>
              <Icon name="minus" />
            </button>
            <span className="stepper-value">{maxMembers}</span>
            <button type="button" className="round-btn" aria-label="More people" onClick={() => setMaxMembers((n) => Math.min(20, n + 1))}>
              <Icon name="plus" />
            </button>
          </div>
          <span className="field-hint">Including you. You can change this later.</span>
        </div>

        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || !name.trim()}>
          {busy ? 'Creating…' : 'Create group'}
        </button>
        <Link className="btn ghost" to="/join" state={{ dir: 'fade', from: backTo }}>
          Have a code? Join a group instead
        </Link>
      </form>
      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Reset the budget on">
        <DatePicker
          value={resetAt}
          min={startOfDay(new Date(Date.now() + 86400000))}
          onChange={(d) => {
            setResetAt(startOfDay(d));
            setPickerOpen(false);
          }}
        />
      </Sheet>
    </Page>
  );
}
