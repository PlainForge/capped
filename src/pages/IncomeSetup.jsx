import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { setProfileIncome } from '../lib/data';
import { cleanAmount, currencySymbol, roundMoney } from '../lib/money';
import { INCOME_PERIODS } from '../lib/income';
import { friendlyError } from '../lib/util';
import { Field, MoneyInput } from '../components/Field';
import Select from '../components/Select';
import Icon from '../components/Icon';

// Income is required: shown (after the name step) until the profile has an income.
export default function IncomeSetup() {
  const { user } = useAuth();
  const groups = useGroups() || [];
  const [amount, setAmount] = useState('');
  const [per, setPer] = useState('month');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = roundMoney(amount);
  const currency = groups[0]?.currency || 'USD';

  async function submit(e) {
    e.preventDefault();
    if (!(value > 0)) return;
    setBusy(true);
    setError('');
    try {
      await setProfileIncome(user.uid, { amount: value, per }, groups);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <main className="center-page enter-fade">
      <form className="card narrow stack income-setup" onSubmit={submit}>
        <span className="section-icon big">
          <Icon name="wallet" size={26} />
        </span>
        <h1>What’s your income?</h1>
        <p className="muted">
          Capped needs it to work out your <strong>Flex</strong>: the money left after your category budgets.
          In a shared group, everyone’s income counts.
        </p>
        <div className="income-row">
          <Field label="Your income">
            <MoneyInput
              symbol={currencySymbol(currency)}
              value={amount}
              autoFocus
              onChange={(e) => setAmount(cleanAmount(e.target.value))}
            />
          </Field>
          <Field label="Paid" as="div">
            <Select label="Paid" value={per} options={INCOME_PERIODS} onChange={setPer} />
          </Field>
        </div>
        <p className="field-hint">
          Only you see the exact amount. Your groups use it converted to their budget period, and you can set a
          different amount for one group in its settings.
        </p>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy || !(value > 0)}>
          {busy ? 'Saving…' : 'Continue'}
        </button>
      </form>
    </main>
  );
}
