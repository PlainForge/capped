import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Timestamp } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import {
  deleteCategory,
  deleteGroup,
  deleteTransaction,
  removeMember,
  renameGroup,
  saveCategory,
  setGroupPassword,
  setIncome,
  updateGroup,
  updateProfile,
} from '../lib/data';
import { useCategories, usePeriods, usePeriodTransactions, useProfiles, useSaveFinishedCycles } from '../lib/hooks';
import { chooseResetDate, saveAndReset } from '../lib/records';
import { cleanAmount, currencySymbol, formatMoney, roundMoney } from '../lib/money';
import { defaultResetDate, isCustomPeriod, periodEnd, periodStart, startOfDay, timeframeInfo, toDate } from '../lib/period';
import { groupIncome, hasOwnIncome, INCOME_PERIODS, scaleIncome } from '../lib/income';
import { categoryVars, DEFAULT_ICON, DEFAULT_ICON_COLOR, guessStyle } from '../lib/categoryStyle';
import { categoryFor, FLEX_ID, flexCategory, spendingByCategory, totalSpent as sumSpent } from '../lib/flex';
import { CURRENCY_OPTIONS, TIMEFRAME_OPTIONS } from '../lib/options';
import { friendlyError } from '../lib/util';
import { Field, MoneyInput } from '../components/Field';
import Select from '../components/Select';
import Page from '../components/Page';
import Icon from '../components/Icon';
import Avatar from '../components/Avatar';
import Sheet from '../components/Sheet';
import Loader from '../components/Loader';
import DatePicker from '../components/DatePicker';
import Menu, { MenuItem } from '../components/Menu';
import { useDialog } from '../components/Dialog';
import CategoryIcon from '../components/CategoryIcon';
import CategoryHistory from '../components/CategoryHistory';
import StylePicker from '../components/StylePicker';
import ResetDateCard from '../components/ResetDateCard';

export default function GroupSettings() {
  const { groupId } = useParams();
  const { user, profile } = useAuth();
  const groups = useGroups();
  const navigate = useNavigate();
  const ask = useDialog();
  const { state } = useLocation();
  const group = groups?.find((g) => g.id === groupId);

  const categories = useCategories(group?.id);
  const { transactions } = usePeriodTransactions(group);
  const spentBy = useMemo(() => spendingByCategory(transactions), [transactions]);
  const people = useProfiles(group?.members);
  const records = usePeriods(group?.id);
  useSaveFinishedCycles(group, user.uid);

  const [editing, setEditing] = useState(null); // category being edited, or {} for new
  const [viewing, setViewing] = useState(null); // category id whose history is open
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const closePassword = useCallback(() => setPasswordOpen(false), []);
  const [resetPickerOpen, setResetPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const closeResetPicker = useCallback(() => setResetPickerOpen(false), []);
  const closeEditor = useCallback(() => setEditing(null), []);
  const closeViewer = useCallback(() => setViewing(null), []);
  const closePeople = useCallback(() => setPeopleOpen(false), []);

  useEffect(() => {
    if (state?.focus === 'categories' && categories) {
      document.getElementById('categories')?.scrollIntoView({ block: 'start' });
    }
  }, [state?.focus, categories]);

  if (groups === undefined) return <Loader />;
  if (!group) return <RedirectHome />;

  const isOwner = group.ownerId === user.uid;
  const currency = group.currency || 'USD';
  const tf = timeframeInfo(group.timeframe);
  const isDefault = profile.defaultGroupId === group.id;
  const back = () => navigate(`/g/${group.id}`, { state: { dir: 'left' } });

  async function act(fn) {
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  function changeTimeframe(value) {
    const patch = { timeframe: value };
    if (isCustomPeriod(value)) {
      // Carry on from where the current period started, so nothing already spent disappears.
      patch.periodStartAt = Timestamp.fromDate(periodStart(group));
      if (value === 'date' && !(toDate(group.resetAt) > new Date())) {
        patch.resetAt = Timestamp.fromDate(defaultResetDate());
      }
    }
    act(() => updateGroup(group.id, patch));
  }

  async function rename() {
    const name = await ask({
      title: 'Rename group',
      icon: 'pencil',
      input: { label: 'Group name', initial: group.name, maxLength: 40 },
      confirmLabel: 'Save',
    });
    if (name && name !== group.name) act(() => renameGroup(group, name));
  }

  async function resetNow() {
    const ok = await ask({
      title: 'Reset the budget now?',
      icon: 'reset',
      message: 'This period is saved to Records first. Then a new one starts today and every category goes back to its full budget.',
      confirmLabel: 'Reset now',
    });
    if (!ok) return;
    const nextReset = periodEnd(group);
    act(async () => {
      await saveAndReset(group, user.uid);
      if (group.timeframe === 'date' && !nextReset) setResetPickerOpen(true);
    });
  }

  async function removeGroup() {
    const typed = await ask({
      title: `Delete ${group.name}?`,
      danger: true,
      message: 'This deletes the group, its categories and all spending history for everyone. It can’t be undone.',
      input: { label: `Type “${group.name}” to confirm`, match: group.name },
      confirmLabel: 'Delete group',
    });
    if (!typed) return;
    act(async () => {
      await deleteGroup(group);
      if (isDefault) await updateProfile(user.uid, { defaultGroupId: null });
      navigate('/', { replace: true });
    });
  }

  async function leave() {
    const ok = await ask({
      title: `Leave ${group.name}?`,
      icon: 'logout',
      danger: true,
      message: 'You’ll need the group code again to rejoin.',
      confirmLabel: 'Leave group',
    });
    if (!ok) return;
    act(async () => {
      await removeMember(group.id, user.uid);
      if (isDefault) await updateProfile(user.uid, { defaultGroupId: null });
      navigate('/', { replace: true });
    });
  }

  const nextReset = periodEnd(group);
  const tomorrow = startOfDay(new Date(Date.now() + 86400000));
  const totalBudget = (categories || []).reduce((s, c) => s + (Number(c.budget) || 0), 0);
  const totalIncome = groupIncome(group);
  const totalSpent = sumSpent(transactions);
  const flex = categories?.length ? flexCategory(categories, group) : null;
  const viewingCat = viewing === FLEX_ID ? flex : categories?.find((c) => c.id === viewing);

  return (
    <Page className="settings-page">
      <header className="topbar sticky">
        <button className="nav-pill" onClick={back}>
          <Icon name="left" size={20} />
          <span>Spending</span>
        </button>
        <span className="topbar-title">
          <small>Group settings</small>
          <span>{group.name}</span>
        </span>
        <div className="topbar-end">
          <Menu label="Group options" buttonLabel="Group">
            {(close) => (
              <>
                <div className="menu-head">
                  <strong>{group.name}</strong>
                  <small>
                    {isOwner ? 'You’re the host' : 'Member'} · {group.members.length} of {group.maxMembers} people
                  </small>
                </div>
                <MenuItem
                  icon="pencil"
                  label="Group name"
                  detail={group.name}
                  onClick={() => {
                    close();
                    rename();
                  }}
                />
                <MenuItem
                  icon="star"
                  label="Default"
                  detail="Open this group when you start Capped"
                  right={<span className={`switch-visual ${isDefault ? 'on' : ''}`} aria-hidden="true" />}
                  onClick={() => act(() => updateProfile(user.uid, { defaultGroupId: isDefault ? null : group.id }))}
                />
                <MenuItem
                  icon="users"
                  label="Members"
                  detail={`${group.members.length} of ${group.maxMembers} · Invite and manage`}
                  onClick={() => {
                    close();
                    setPeopleOpen(true);
                  }}
                />
                {isOwner && (
                  <MenuItem
                    icon="key"
                    label="Password"
                    detail={group.hasPassword ? 'On · change or remove it' : 'Off · anyone with the code can join'}
                    onClick={() => {
                      close();
                      setPasswordOpen(true);
                    }}
                  />
                )}
                <div className="menu-sep" />
                {isOwner ? (
                  <MenuItem
                    icon="trash"
                    label="Delete group"
                    detail="For everyone, can’t be undone"
                    danger
                    onClick={() => {
                      close();
                      removeGroup();
                    }}
                  />
                ) : (
                  <MenuItem
                    icon="logout"
                    label="Leave group"
                    danger
                    onClick={() => {
                      close();
                      leave();
                    }}
                  />
                )}
              </>
            )}
          </Menu>
        </div>
      </header>

      {error && <p className="error banner">{error}</p>}

      <section className="section summary">
        <div>
          <small>Income</small>
          <strong>{formatMoney(totalIncome, currency)}</strong>
        </div>
        <div>
          <small>Budgeted</small>
          <strong>{formatMoney(totalBudget, currency)}</strong>
        </div>
        <div>
          <small>Spent {tf.current.toLowerCase()}</small>
          <strong>{formatMoney(totalSpent, currency)}</strong>
        </div>
        {totalIncome > 0 && (
          <p className={`summary-note ${totalIncome - totalBudget < 0 ? 'over' : ''}`}>
            {totalIncome - totalBudget >= 0
              ? `${formatMoney(totalIncome - totalBudget, currency)} of income isn’t budgeted, so it goes to Flex`
              : `Budgets are ${formatMoney(totalBudget - totalIncome, currency)} more than income`}
          </p>
        )}
      </section>

      <Link className="records-link" to={`/g/${group.id}/records`} state={{ dir: 'right' }}>
        <span className="section-icon">
          <Icon name="chart" size={20} />
        </span>
        <span className="records-link-text">
          <strong>Records & stats</strong>
          <small>
            {records?.length
              ? `This period and ${records.length} saved ${records.length === 1 ? 'cycle' : 'cycles'} · charts and tables`
              : 'This period so far · past cycles are saved at each reset'}
          </small>
        </span>
        <Icon name="right" size={20} />
      </Link>

      <section className="section" id="categories">
        <div className="section-head">
          <div>
            <h2>Categories</h2>
            <p className="section-sub">Tap one to see its spending history</p>
          </div>
          <button className="btn small primary" onClick={() => setEditing({})}>
            <Icon name="plus" size={18} /> Add
          </button>
        </div>
        {categories === undefined ? (
          <Loader />
        ) : categories.length === 0 ? (
          <p className="muted">No categories yet. Add one to start tracking spending.</p>
        ) : (
          <ul className="cat-list">
            {[...categories, flex].map((c) => {
              const spent = spentBy[c.id] || 0;
              const left = roundMoney((Number(c.budget) || 0) - spent);
              const pct = c.budget > 0 ? Math.min(100, (spent / c.budget) * 100) : spent > 0 ? 100 : 0;
              return (
                <li key={c.id}>
                  <button className="cat-row" style={categoryVars(c)} onClick={() => setViewing(c.id)}>
                    <CategoryIcon category={c} size={46} />
                    <span className="cat-row-body">
                      <span className="cat-row-line">
                        <span className="cat-row-name">
                          {c.name}
                          {c.builtIn && <span className="chip">Automatic</span>}
                        </span>
                        <span className="cat-row-budget">{formatMoney(c.budget, currency)}</span>
                      </span>
                      {c.description && <span className="cat-row-desc">{c.description}</span>}
                      <span className={`bar cat-bar ${left < 0 ? 'over' : pct > 80 ? 'warn' : ''}`} aria-hidden="true">
                        <span style={{ width: `${pct}%` }} />
                      </span>
                      <span className="cat-row-line small">
                        <span>{formatMoney(spent, currency)} spent</span>
                        <span className={left < 0 ? 'over' : 'cat-row-left'}>
                          {left < 0 ? `${formatMoney(-left, currency)} over` : `${formatMoney(left, currency)} left`}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="section">
        <h2>Budget</h2>
        <div className="two-col">
          <Field label="Currency" as="div">
            <Select
              label="Currency"
              value={currency}
              options={CURRENCY_OPTIONS}
              onChange={(v) => act(() => updateGroup(group.id, { currency: v }))}
            />
          </Field>
          <Field label="Budget resets" as="div">
            <Select label="Budget resets" value={group.timeframe} options={TIMEFRAME_OPTIONS} onChange={changeTimeframe} />
          </Field>
        </div>
        {group.timeframe === 'date' && (
          <ResetDateCard date={nextReset} start={periodStart(group)} onChange={() => setResetPickerOpen(true)} />
        )}
        {group.timeframe === 'manual' && (
          <div className="reset-card">
            <span className="reset-tile blank" aria-hidden="true">
              <Icon name="reset" size={26} />
            </span>
            <span className="reset-text">
              <small>Never resets on its own</small>
              <strong>
                Running since{' '}
                {periodStart(group).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
              </strong>
              <span className="reset-until">Reset it whenever you start over</span>
            </span>
          </div>
        )}
        {isCustomPeriod(group.timeframe) && (
          <button className="btn small reset-now" onClick={resetNow}>
            <Icon name="reset" size={18} /> Reset now
          </button>
        )}
      </section>

      <IncomeEditor group={group} uid={user.uid} onError={setError} />

      <section className="section">
        <h2>Activity {tf.current.toLowerCase()}</h2>
        {!transactions?.length ? (
          <p className="muted">Nothing spent yet {tf.current.toLowerCase()}.</p>
        ) : (
          <ul className="list">
            {transactions.slice(0, 50).map((t) => {
              const c = categoryFor(t, flex ? [...categories, flex] : categories);
              const canDelete = t.uid === user.uid || isOwner;
              return (
                <li key={t.id} className="list-row static">
                  <CategoryIcon category={c} size={36} />
                  <span className="list-main">
                    <strong>{c?.name || 'Deleted category'}</strong>
                    <small>
                      {t.uid === user.uid ? 'You' : people[t.uid]?.name || 'Member'} ·{' '}
                      {toDate(t.createdAt)?.toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </small>
                  </span>
                  <span className="list-side">
                    <strong>−{formatMoney(t.amount, currency)}</strong>
                  </span>
                  {canDelete && (
                    <button
                      className="icon-btn small"
                      aria-label="Delete this entry"
                      onClick={async () => {
                        const ok = await ask({
                          title: 'Delete this entry?',
                          message: `${formatMoney(t.amount, currency)} goes back to ${c?.name || 'its category'}.`,
                          confirmLabel: 'Delete',
                          danger: true,
                        });
                        if (ok) act(() => deleteTransaction(group.id, t.id));
                      }}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Sheet open={resetPickerOpen} onClose={closeResetPicker} title="Reset the budget on">
        <p className="muted small-text">On this day every category goes back to its full budget.</p>
        <DatePicker
          value={nextReset || defaultResetDate()}
          min={tomorrow}
          onChange={(d) => {
            setResetPickerOpen(false);
            act(() => chooseResetDate(group, user.uid, startOfDay(d)));
          }}
        />
      </Sheet>

      <Sheet open={Boolean(viewingCat)} onClose={closeViewer} title="Spending history">
        {viewingCat && (
          <CategoryHistory
            group={group}
            category={viewingCat}
            people={people}
            onError={setError}
            onEdit={
              viewingCat.builtIn
                ? undefined
                : () => {
                    setViewing(null);
                    setEditing(viewingCat);
                  }
            }
          />
        )}
      </Sheet>

      <Sheet open={Boolean(editing)} onClose={closeEditor} title={editing?.id ? 'Edit category' : 'New category'}>
        {editing && (
          <CategoryEditor key={editing.id || 'new'} group={group} category={editing} periodLabel={tf.per} onDone={closeEditor} />
        )}
      </Sheet>

      <Sheet open={peopleOpen} onClose={closePeople} title="Members">
        <PeopleEditor group={group} people={people} isOwner={isOwner} act={act} />
      </Sheet>

      <Sheet open={passwordOpen} onClose={closePassword} title="Group password">
        <PasswordEditor group={group} onDone={closePassword} onError={setError} />
      </Sheet>
    </Page>
  );
}

function RedirectHome() {
  const navigate = useNavigate();
  useEffect(() => {
    navigate('/', { replace: true });
  }, [navigate]);
  return <Loader />;
}

function PeopleEditor({ group, people, isOwner, act }) {
  const { user } = useAuth();
  const ask = useDialog();
  const [copied, setCopied] = useState(false);
  const currency = group.currency || 'USD';
  const tf = timeframeInfo(group.timeframe);
  const open = Math.max(0, group.maxMembers - group.members.length);
  // Host first, then you, then everyone else.
  const members = [...group.members].sort(
    (a, b) => (b === group.ownerId) - (a === group.ownerId) || (b === user.uid) - (a === user.uid),
  );

  async function share() {
    const link = `${window.location.origin}/join/${group.code}`;
    const text = `Join "${group.name}" on Capped with code ${group.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Capped', text, url: link });
      else {
        await navigator.clipboard.writeText(`${text}: ${link}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* share cancelled */
    }
  }

  return (
    <div className="people">
      <div className="seats-card">
        <div className="seats" aria-hidden="true">
          {members.map((uid) => (
            <Avatar key={uid} profile={people[uid]} size={44} />
          ))}
          {Array.from({ length: Math.min(open, 8) }, (_, i) => (
            <span key={i} className="seat-open">
              <Icon name="plus" size={18} />
            </span>
          ))}
        </div>
        <div className="seats-text">
          <strong>
            {group.members.length} of {group.maxMembers} spots filled
          </strong>
          <small>{open ? `${open} open ${open === 1 ? 'spot' : 'spots'}` : 'The group is full'}</small>
        </div>
        {isOwner && (
          <div className="seats-stepper" role="group" aria-label="Spots in this group">
            <button
              className="round-btn"
              aria-label="Fewer spots"
              disabled={group.maxMembers <= Math.max(1, group.members.length)}
              onClick={() => act(() => updateGroup(group.id, { maxMembers: group.maxMembers - 1 }))}
            >
              <Icon name="minus" size={18} />
            </button>
            <span className="stepper-value">{group.maxMembers}</span>
            <button
              className="round-btn"
              aria-label="More spots"
              disabled={group.maxMembers >= 20}
              onClick={() => act(() => updateGroup(group.id, { maxMembers: group.maxMembers + 1 }))}
            >
              <Icon name="plus" size={18} />
            </button>
          </div>
        )}
      </div>

      <ul className="member-list">
        {members.map((uid) => {
          const p = people[uid];
          const shown = hasOwnIncome(group, uid) ? group.incomes[uid] : scaleIncome(group.profileIncomes?.[uid], group);
          return (
            <li key={uid} className="member">
              <Avatar profile={p} size={48} />
              <span className="member-main">
                <span className="member-name">
                  {p?.name || 'Member'}
                  {uid === user.uid && <span className="chip">You</span>}
                </span>
                <span className="member-detail">
                  {uid === group.ownerId ? <span className="chip host">Host</span> : 'Member'}
                  {shown ? ` · Income ${formatMoney(shown, currency)} ${tf.per}` : ''}
                </span>
              </span>
              {isOwner && uid !== user.uid && (
                <button
                  className="remove-btn"
                  aria-label={`Remove ${p?.name || 'this person'}`}
                  onClick={async () => {
                    const ok = await ask({
                      title: `Remove ${p?.name || 'this person'}?`,
                      message: `They’ll lose access to ${group.name}. Their past spending stays.`,
                      confirmLabel: 'Remove',
                      danger: true,
                      icon: 'users',
                    });
                    if (ok) act(() => removeMember(group.id, uid));
                  }}
                >
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className={`invite-strip ${open ? '' : 'full'}`}>
        <span>
          <small>Invite with code</small>
          <strong className="invite-code" aria-label={`Group code ${group.code.split('').join(' ')}`}>
            {group.code}
          </strong>
        </span>
        <button className="btn small primary" onClick={share} disabled={!open}>
          <Icon name={copied ? 'check' : navigator.share ? 'share' : 'copy'} size={18} />
          {copied ? 'Copied' : 'Share'}
        </button>
      </div>
      <p className="muted small-text center-text">
        {open
          ? `Anyone with the code can join${group.hasPassword ? ' if they know the password' : ''}.`
          : 'The group is full. Add a spot to invite someone.'}
      </p>
      {!isOwner && <p className="muted small-text center-text">Only the host can remove people or change the number of spots.</p>}
    </div>
  );
}

function IncomeEditor({ group, uid, onError }) {
  const own = hasOwnIncome(group, uid);
  const base = group.profileIncomes?.[uid];
  const fromProfile = scaleIncome(base, group);
  const saved = own ? String(group.incomes[uid]) : '';
  const [value, setValue] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(saved), [saved]);
  const tf = timeframeInfo(group.timeframe);
  const currency = group.currency || 'USD';
  const basePer = INCOME_PERIODS.find((p) => p.value === base?.per)?.label || 'per month';
  // Only spell out the profile amount when it's for a different period than the group's.
  const baseText =
    base && roundMoney(base.amount) !== roundMoney(fromProfile) ? ` · ${formatMoney(base.amount, currency)} ${basePer}` : '';

  const save = (amount) => {
    setBusy(true);
    return setIncome(group.id, uid, amount)
      .then(() => setEditing(false))
      .catch((err) => onError(friendlyError(err)))
      .finally(() => setBusy(false));
  };
  const amount = own ? Number(group.incomes[uid]) : fromProfile;
  const open = editing || (!own && !base);

  return (
    <section className="section income-section">
      <div className="section-head">
        <h2>Your income</h2>
        {!open && (
          <button className="pill-btn" onClick={() => setEditing(true)}>
            <Icon name="pencil" size={16} /> Change
          </button>
        )}
      </div>

      {open ? (
        <form
          className="income-edit"
          onSubmit={(e) => {
            e.preventDefault();
            const v = roundMoney(value);
            if (v > 0) save(v);
          }}
        >
          <label className="field-label" htmlFor="group-income">
            Only in this group, {tf.per}
          </label>
          <div className="income-edit-row">
            <MoneyInput
              id="group-income"
              symbol={currencySymbol(currency)}
              value={value}
              autoFocus={editing}
              placeholder={fromProfile ? String(roundMoney(fromProfile)) : '0'}
              onChange={(e) => setValue(cleanAmount(e.target.value))}
            />
            <button className="btn primary" disabled={busy || !(roundMoney(value) > 0)}>
              Save
            </button>
          </div>
          <div className="income-edit-foot">
            {base ? (
              <span className="field-hint">Profile: {formatMoney(fromProfile, currency)} {tf.per}</span>
            ) : (
              <span className="field-hint">Set it in Profile to use it in every group.</span>
            )}
            {base && (
              <button type="button" className="pill-btn quiet" disabled={busy} onClick={() => (own ? save(null) : setEditing(false))}>
                {own ? 'Use profile' : 'Cancel'}
              </button>
            )}
            {!base && own && editing && (
              <button type="button" className="pill-btn quiet" onClick={() => { setValue(saved); setEditing(false); }}>
                Cancel
              </button>
            )}
          </div>
        </form>
      ) : (
        <div className="income-card">
          <strong>
            {formatMoney(amount, currency)} <span>{tf.per}</span>
          </strong>
          <small>
            {own ? (
              <>
                <span className="income-tag">This group only</span>
                {base && (
                  <button className="link-btn" disabled={busy} onClick={() => save(null)}>
                    Use profile ({formatMoney(fromProfile, currency)})
                  </button>
                )}
              </>
            ) : (
              <>From your profile{baseText}</>
            )}
          </small>
        </div>
      )}
    </section>
  );
}

// The host sets, changes or removes the password people need (with the code) to join.
function PasswordEditor({ group, onDone, onError }) {
  const ask = useDialog();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(value) {
    setBusy(true);
    try {
      await setGroupPassword(group, value);
      setPw('');
      onDone();
    } catch (err) {
      onError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await ask({
      title: 'Remove the password?',
      message: 'Anyone with the group code will be able to join.',
      confirmLabel: 'Remove',
      danger: true,
      icon: 'key',
    });
    if (ok) save('');
  }

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (pw) save(pw);
      }}
    >
      <div className={`password-state ${group.hasPassword ? 'on' : ''}`}>
        <span className="section-icon">
          <Icon name="key" size={20} />
        </span>
        <span>
          <strong>{group.hasPassword ? 'Password is on' : 'No password'}</strong>
          <small>
            {group.hasPassword
              ? 'People need the code and the password to join.'
              : 'Anyone with the group code can join.'}
          </small>
        </span>
      </div>
      <Field label={group.hasPassword ? 'New password' : 'Password'}>
        <input
          className="input"
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
      </Field>
      <button className="btn primary" disabled={busy || !pw}>
        {group.hasPassword ? 'Change password' : 'Add password'}
      </button>
      {group.hasPassword && (
        <button type="button" className="btn ghost danger" disabled={busy} onClick={remove}>
          Remove password
        </button>
      )}
    </form>
  );
}

function CategoryEditor({ group, category, periodLabel, onDone }) {
  const ask = useDialog();
  const [name, setName] = useState(category.name || '');
  const [budget, setBudget] = useState(category.budget ? String(category.budget) : '');
  const [description, setDescription] = useState(category.description || '');
  const [style, setStyle] = useState({
    icon: category.icon || DEFAULT_ICON,
    iconColor: category.iconColor || DEFAULT_ICON_COLOR,
    color: category.color || null,
  });
  const [styleTouched, setStyleTouched] = useState(Boolean(category.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currency = group.currency || 'USD';

  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      onDone();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  const preview = { ...style, name };

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveCategory(group.id, { id: category.id, name, budget: roundMoney(budget), description, ...style }));
      }}
    >
      <div className="cat-preview" style={categoryVars(preview)}>
        <CategoryIcon category={preview} size={48} />
        <span>
          <strong>{name.trim() || 'Category name'}</strong>
          <small>
            {formatMoney(roundMoney(budget), currency)} {periodLabel}
          </small>
        </span>
      </div>
      <Field label="Name">
        <input
          className="input"
          value={name}
          maxLength={30}
          placeholder="e.g. Groceries"
          onChange={(e) => {
            setName(e.target.value);
            if (!styleTouched) {
              const guess = guessStyle(e.target.value);
              setStyle((s) => ({ ...s, ...(guess || { icon: DEFAULT_ICON, iconColor: DEFAULT_ICON_COLOR }) }));
            }
          }}
          autoFocus={!category.id}
        />
      </Field>
      <Field label={`Budget ${periodLabel}`} hint="Shared by everyone in the group.">
        <MoneyInput symbol={currencySymbol(currency)} value={budget} onChange={(e) => setBudget(cleanAmount(e.target.value))} />
      </Field>
      <Field label="Description (optional)">
        <textarea className="input" rows={2} maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <StylePicker
        {...style}
        onChange={(patch) => {
          setStyleTouched(true);
          setStyle((s) => ({ ...s, ...patch }));
        }}
      />
      {error && <p className="error">{error}</p>}
      <button className="btn primary" disabled={busy || !name.trim()}>
        {category.id ? 'Save changes' : 'Add category'}
      </button>
      {category.id && (
        <button
          type="button"
          className="btn ghost danger"
          disabled={busy}
          onClick={async () => {
            const ok = await ask({
              title: `Delete ${category.name}?`,
              message: 'Its past spending stays in the activity list.',
              confirmLabel: 'Delete category',
              danger: true,
            });
            if (ok) run(() => deleteCategory(group.id, category.id));
          }}
        >
          Delete category
        </button>
      )}
    </form>
  );
}
