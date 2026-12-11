import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { useCategories, usePeriods, usePeriodTransactions, useProfiles, useSaveFinishedCycles } from '../lib/hooks';
import { formatMoney, roundMoney } from '../lib/money';
import { periodStart, timeframeInfo, toDate } from '../lib/period';
import { buildRecord, cycleLabel } from '../lib/records';
import { FLEX_ID, flexCategory } from '../lib/flex';
import Page from '../components/Page';
import Icon from '../components/Icon';
import Avatar from '../components/Avatar';
import Loader from '../components/Loader';
import CategoryIcon from '../components/CategoryIcon';
import { BarList, CycleChart, MeterList } from '../components/Charts';

const DAY = 86400000;

function shortLabel(timeframe, start) {
  if (timeframe === 'month') return start.toLocaleDateString(undefined, { month: 'short' });
  if (timeframe === 'year') return String(start.getFullYear());
  if (timeframe === 'day') return String(start.getDate());
  return start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// One cycle, saved or current, in the shape the page uses.
function toCycle(record, { key, current, now }) {
  const start = toDate(record.start);
  const end = current ? null : toDate(record.end);
  const flex = record.flex || { budget: 0, spent: 0 };
  const budget = roundMoney((record.budgeted || 0) + (flex.budget || 0));
  const days = Math.max(1, Math.ceil(((end || now) - start) / DAY));
  return {
    key,
    current,
    start,
    end,
    label: cycleLabel(record.timeframe, start, end),
    short: shortLabel(record.timeframe, start),
    categories: record.categories || [],
    flex,
    other: record.other || 0,
    spent: record.spent || 0,
    budget,
    left: roundMoney(budget - (record.spent || 0)),
    entries: record.entries || 0,
    members: record.members || {},
    days,
    perDay: roundMoney((record.spent || 0) / days),
    reason: record.reason,
    savedAt: toDate(record.savedAt),
  };
}

const pctChange = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

export default function Records() {
  const { groupId } = useParams();
  const { user } = useAuth();
  const groups = useGroups();
  const navigate = useNavigate();
  const { state } = useLocation();
  const group = groups?.find((g) => g.id === groupId);
  const categories = useCategories(group?.id);
  const { transactions } = usePeriodTransactions(group);
  const records = usePeriods(group?.id);
  const [selectedKey, setSelectedKey] = useState('current');
  useSaveFinishedCycles(group, user.uid);

  const now = useMemo(() => new Date(), []);
  const cycles = useMemo(() => {
    if (!group || !categories || !transactions || !records) return null;
    const live = buildRecord(group, categories, transactions, periodStart(group, now), now);
    return [
      toCycle({ ...live, timeframe: group.timeframe }, { key: 'current', current: true, now }),
      ...records.map((r) => toCycle(r, { key: r.id, current: false, now })),
    ];
  }, [group, categories, transactions, records, now]);

  const uids = useMemo(() => {
    const all = new Set(group?.members || []);
    (cycles || []).forEach((c) => Object.keys(c.members).forEach((u) => all.add(u)));
    return [...all];
  }, [group, cycles]);
  const people = useProfiles(uids);

  const back = () => navigate(`/g/${groupId}/settings`, { state: { dir: 'left' } });

  if (groups === undefined) return <Loader />;
  if (!group) {
    navigate('/', { replace: true });
    return null;
  }

  const currency = group.currency || 'USD';
  const tf = timeframeInfo(group.timeframe);
  const index = cycles ? Math.max(0, cycles.findIndex((c) => c.key === selectedKey)) : 0;
  const sel = cycles?.[index];
  const prev = cycles?.[index + 1];

  return (
    <Page className="settings-page records-page">
      <header className="topbar sticky">
        <button className="nav-pill" onClick={back}>
          <Icon name="left" size={20} />
          <span>Settings</span>
        </button>
        <span className="topbar-title">
          <small>Records & stats</small>
          <span>{group.name}</span>
        </span>
        <span />
      </header>

      {!cycles ? (
        <Loader />
      ) : (
        <>
          {/* The cycle picker scopes everything below it. */}
          <div className="cycle-picker" role="tablist" aria-label="Budget cycle">
            {cycles.map((c) => (
              <button
                key={c.key}
                role="tab"
                aria-selected={c.key === sel.key}
                className={c.key === sel.key ? 'on' : ''}
                onClick={() => setSelectedKey(c.key)}
              >
                {c.current ? tf.current : c.label}
                {c.current && <small>now</small>}
              </button>
            ))}
          </div>

          <Insight sel={sel} prev={prev} currency={currency} tf={tf} />
          <CycleDetails sel={sel} prev={prev} group={group} people={people} currency={currency} tf={tf} />
          <EveryCycle cycles={cycles} sel={sel} currency={currency} tf={tf} onSelect={setSelectedKey} />
        </>
      )}
    </Page>
  );
}

// The headline comparison: this cycle against the one before.
function Insight({ sel, prev, currency, tf }) {
  if (!prev) {
    return (
      <section className="insight neutral">
        <span className="insight-icon">
          <Icon name="chart" size={22} />
        </span>
        <span>
          <strong>{sel.current ? 'Your first cycle' : 'The first saved cycle'}</strong>
          <small>
            {sel.current
              ? `When this budget resets, ${tf.current.toLowerCase()} is saved here so you can compare.`
              : 'There’s no earlier cycle to compare it with.'}
          </small>
        </span>
      </section>
    );
  }
  // A cycle in progress is compared per day, so a half-finished month isn't unfairly "less".
  const change = sel.current ? pctChange(sel.perDay, prev.perDay) : pctChange(sel.spent, prev.spent);
  if (change === null) return null;
  const less = change < 0;
  const same = change === 0;
  const amount = Math.abs(change);
  const headline = same
    ? `About the same as ${prev.label}`
    : sel.current
      ? `You’re spending ${amount}% ${less ? 'less' : 'more'} per day than in ${prev.label}`
      : `You spent ${amount}% ${less ? 'less' : 'more'} than in ${prev.label}`;
  const detail = sel.current
    ? `${formatMoney(sel.perDay, currency)} a day so far, against ${formatMoney(prev.perDay, currency)} a day then.`
    : `${formatMoney(sel.spent, currency)} against ${formatMoney(prev.spent, currency)}.`;
  return (
    <section className={`insight ${same ? 'neutral' : less ? 'good' : 'bad'}`}>
      <span className="insight-icon">
        <Icon name={same ? 'chart' : less ? 'trendDown' : 'trendUp'} size={22} />
      </span>
      <span>
        <strong>{headline}</strong>
        <small>{detail}</small>
      </span>
    </section>
  );
}

function CycleDetails({ sel, prev, group, people, currency, tf }) {
  const { user } = useAuth();
  const used = sel.budget > 0 ? Math.round((sel.spent / sel.budget) * 100) : 0;
  const change = prev ? pctChange(sel.spent, prev.spent) : null;

  // Categories as they were in that cycle, plus Flex and any deleted categories.
  const flex = { ...flexCategory([], group), id: FLEX_ID, budget: sel.flex.budget, spent: sel.flex.spent };
  const rows = [...sel.categories, ...(sel.flex.budget > 0 || sel.flex.spent > 0 ? [flex] : [])];
  if (sel.other > 0) rows.push({ id: 'other', name: 'Deleted categories', icon: 'tag', iconColor: 'slate', budget: 0, spent: sel.other });
  const top = [...rows].sort((a, b) => b.spent - a.spent)[0];

  const memberRows = Object.entries(sel.members)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([uid, value]) => ({
      key: uid,
      label: uid === user.uid ? 'You' : people[uid]?.name || 'Former member',
      lead: <Avatar profile={people[uid]} size={28} />,
      value,
    }));

  return (
    <>
      <div className="stat-tiles">
        <div className="stat-tile">
          <small>Spent</small>
          <strong>{formatMoney(sel.spent, currency)}</strong>
          {change !== null && !sel.current ? (
            <span className={`delta ${change < 0 ? 'good' : change > 0 ? 'bad' : ''}`}>
              {change < 0 ? '▼' : change > 0 ? '▲' : '='} {Math.abs(change)}% vs {prev.short}
            </span>
          ) : (
            <span className="delta">{sel.entries} {sel.entries === 1 ? 'entry' : 'entries'}</span>
          )}
        </div>
        <div className="stat-tile">
          <small>{sel.left < 0 ? 'Over budget' : 'Left'}</small>
          <strong className={sel.left < 0 ? 'over' : ''}>{formatMoney(Math.abs(sel.left), currency)}</strong>
          <span className={`tile-meter ${used > 100 ? 'over' : used > 80 ? 'warn' : ''}`} aria-hidden="true">
            <span style={{ width: `${Math.min(100, used)}%` }} />
          </span>
          <span className="delta">{used}% of {formatMoney(sel.budget, currency)}</span>
        </div>
        <div className="stat-tile">
          <small>Per day</small>
          <strong>{formatMoney(sel.perDay, currency)}</strong>
          <span className="delta">over {sel.days} {sel.days === 1 ? 'day' : 'days'}</span>
        </div>
        <div className="stat-tile">
          <small>Top category</small>
          <strong className="tile-name">{top && top.spent > 0 ? top.name : '—'}</strong>
          <span className="delta">{top && top.spent > 0 ? formatMoney(top.spent, currency) : 'Nothing spent yet'}</span>
        </div>
      </div>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>Spending by category</h2>
            <p className="section-sub">
              {sel.current ? `${tf.current} so far` : sel.label}
              {!sel.current && sel.savedAt
                ? ` · saved ${sel.reason === 'reset' ? 'at a reset' : 'automatically'} on ${sel.savedAt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                : ''}
            </p>
          </div>
        </div>
        {rows.length ? (
          <MeterList
            currency={currency}
            rows={rows.map((c) => ({
              key: c.id,
              label: c.name,
              lead: <CategoryIcon category={c} size={28} />,
              spent: c.spent,
              budget: c.budget,
            }))}
          />
        ) : (
          <p className="muted">No categories in this cycle.</p>
        )}
        <div className="meter-legend" aria-hidden="true">
          <span><i className="ok" /> Within budget</span>
          <span><i className="warn" /> Over 80%</span>
          <span><i className="over" /> Over budget</span>
        </div>

        {rows.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <caption className="sr-only">Spending by category, {sel.label}</caption>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">Budget</th>
                  <th scope="col">Spent</th>
                  <th scope="col">Left</th>
                  <th scope="col" className="hide-sm">Used</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const left = roundMoney(c.budget - c.spent);
                  const pct = c.budget > 0 ? Math.round((c.spent / c.budget) * 100) : null;
                  return (
                    <tr key={c.id}>
                      <th scope="row">{c.name}</th>
                      <td>{formatMoney(c.budget, currency)}</td>
                      <td>{formatMoney(c.spent, currency)}</td>
                      <td className={left < 0 ? 'over' : ''}>{left < 0 ? `−${formatMoney(-left, currency)}` : formatMoney(left, currency)}</td>
                      <td className="hide-sm">{pct === null ? '—' : `${pct}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td>{formatMoney(sel.budget, currency)}</td>
                  <td>{formatMoney(sel.spent, currency)}</td>
                  <td className={sel.left < 0 ? 'over' : ''}>{sel.left < 0 ? `−${formatMoney(-sel.left, currency)}` : formatMoney(sel.left, currency)}</td>
                  <td className="hide-sm">{sel.budget > 0 ? `${used}%` : '—'}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {memberRows.length > 1 && (
        <section className="section">
          <div>
            <h2>Who spent</h2>
            <p className="section-sub">{sel.current ? `${tf.current} so far` : sel.label}</p>
          </div>
          <BarList rows={memberRows} currency={currency} />
        </section>
      )}
    </>
  );
}

// Every cycle side by side: a column per cycle (the chosen one highlighted) and a table.
function EveryCycle({ cycles, sel, currency, tf, onSelect }) {
  const shown = cycles.slice(0, 12).reverse(); // oldest on the left
  const saved = cycles.filter((c) => !c.current);
  const avg = saved.length ? roundMoney(saved.reduce((s, c) => s + c.spent, 0) / saved.length) : null;
  const best = saved.filter((c) => c.budget > 0).sort((a, b) => b.left - a.left)[0];
  return (
    <section className="section">
      <div>
        <h2>Every cycle</h2>
        <p className="section-sub">
          {saved.length
            ? `${saved.length} saved · average ${formatMoney(avg, currency)} spent${best ? ` · most left: ${best.label}` : ''}`
            : 'Past cycles appear here after each reset'}
        </p>
      </div>
      <CycleChart
        title={`Spending per cycle, last ${shown.length}`}
        currency={currency}
        onSelect={onSelect}
        items={shown.map((c) => ({
          key: c.key,
          label: c.current ? `${c.label} (so far)` : c.label,
          short: c.current ? 'Now' : c.short,
          value: c.spent,
          budget: c.budget,
          selected: c.key === sel.key,
        }))}
      />
      <div className="table-wrap">
        <table className="data-table selectable">
          <caption className="sr-only">Every cycle</caption>
          <thead>
            <tr>
              <th scope="col">Cycle</th>
              <th scope="col" className="hide-sm">Budget</th>
              <th scope="col">Spent</th>
              <th scope="col">Left</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {cycles.map((c, i) => {
              const before = cycles[i + 1];
              const change = before && !c.current ? pctChange(c.spent, before.spent) : null;
              return (
                <tr key={c.key} className={c.key === sel.key ? 'on' : ''} onClick={() => onSelect(c.key)}>
                  <th scope="row">
                    <button className="row-link" onClick={() => onSelect(c.key)}>
                      {c.current ? `${tf.current} (so far)` : c.label}
                    </button>
                  </th>
                  <td className="hide-sm">{formatMoney(c.budget, currency)}</td>
                  <td>{formatMoney(c.spent, currency)}</td>
                  <td className={c.left < 0 ? 'over' : ''}>{c.left < 0 ? `−${formatMoney(-c.left, currency)}` : formatMoney(c.left, currency)}</td>
                  <td className={change === null ? '' : change < 0 ? 'good' : change > 0 ? 'over' : ''}>
                    {change === null ? '—' : `${change < 0 ? '▼' : change > 0 ? '▲' : ''} ${Math.abs(change)}%`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
