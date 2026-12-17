import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGroups } from '../context/GroupsContext';
import { addSpending, deleteTransaction } from '../lib/data';
import { useCategories, usePeriodTransactions, usePressRepeat, useProfiles, useSaveFinishedCycles, useToast } from '../lib/hooks';
import { cleanAmount, currencySymbol, formatMoney, roundMoney } from '../lib/money';
import { periodEnd, periodStart, timeframeInfo, toDate } from '../lib/period';
import { groupIncome } from '../lib/income';
import { categoryVars } from '../lib/categoryStyle';
import { categoryFor, spendingByCategory, totalSpent as sumSpent, withFlex } from '../lib/flex';
import { useFitToScreen } from '../lib/fit';
import { usePane } from '../lib/pane';
import { friendlyError } from '../lib/util';
import Page from '../components/Page';
import Icon from '../components/Icon';
import Avatar from '../components/Avatar';
import Sheet from '../components/Sheet';
import Toast from '../components/Toast';
import Loader from '../components/Loader';
import DatePicker from '../components/DatePicker';
import CategoryIcon from '../components/CategoryIcon';
import CategoryHistory, { usePaidItems } from '../components/CategoryHistory';
import { useDialog } from '../components/Dialog';
import MemberSpending from '../components/MemberSpending';
import CategoryEditor from '../components/CategoryEditor';
import CategoryPicker from '../components/CategoryPicker';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export default function Spend() {
  const params = useParams();
  const pane = usePane();
  const groupId = pane?.groupId || params.groupId;
  const { user, profile } = useAuth();
  const groups = useGroups();
  const navigate = useNavigate();
  const location = useLocation();
  const [addOpen, setAddOpen] = useState(false);
  const closeAdd = useCallback(() => setAddOpen(false), []);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const closeNewCat = useCallback(() => setNewCatOpen(false), []);
  const [memberUid, setMemberUid] = useState(null);
  const closeMember = useCallback(() => setMemberUid(null), []);
  const memberToast = useToast();
  const pageRef = useRef(null);
  const layerRef = useRef(null);
  const turn = useRef(null);

  const index = groups ? groups.findIndex((g) => g.id === groupId) : -1;
  const group = groups?.[index];
  const people = useProfiles(group?.members);
  useSaveFinishedCycles(group, user.uid);
  const [fit, fitRef] = useFitToScreen(3, group?.id);

  // Slide: snapshot the current page, switch groups, then slide the snapshot out as the new page slides in.
  // Going past either end comes round to the other side; `dir` says which way the page slides.
  function switchGroup(step) {
    const i = (((index + step) % groups.length) + groups.length) % groups.length;
    if (!groups[i] || i === index) return;
    if (pageRef.current && !reducedMotion()) {
      const r = pageRef.current.getBoundingClientRect();
      turn.current = { node: pageRef.current.cloneNode(true), dir: step > 0 ? 'next' : 'prev', height: r.height };
    }
    navigate(`/g/${groups[i].id}`, { replace: true, state: { dir: 'none' } });
  }

  useLayoutEffect(() => {
    const pending = turn.current;
    turn.current = null;
    const layer = layerRef.current;
    if (!pending || !layer) return undefined;
    const leaf = document.createElement('div');
    leaf.className = `slide-out slide-out-${pending.dir}`;
    leaf.style.height = `${pending.height}px`;
    leaf.inert = true;
    leaf.appendChild(pending.node);
    layer.replaceChildren(leaf);
    const page = pageRef.current;
    const enter = `slide-in-${pending.dir}`;
    page?.classList.add(enter);
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      leaf.remove();
      page?.classList.remove(enter);
    };
    leaf.addEventListener('animationend', (e) => e.target === leaf && done());
    const timer = setTimeout(done, 800);
    return () => {
      clearTimeout(timer);
      done();
    };
  }, [group?.id]);

  if (groups === undefined) return <Loader />;

  if (!group) {
    return (
      <Page className="center-page">
        <div className="card narrow stack">
          <h1>Group not available</h1>
          <p className="muted">It may have been deleted, or you’re no longer a member.</p>
          <Link className="btn primary" to="/">
            Go to my groups
          </Link>
        </div>
      </Page>
    );
  }

  return (
    <Page className="spend" ref={fitRef} data-fit={fit}>
      <header className="topbar spend-topbar">
        {pane ? (
          <span />
        ) : (
          <Link className="nav-pill" to="/me" state={{ dir: 'left', from: location.pathname }} aria-label="Your profile and app settings">
            <Icon name="left" size={20} />
            <Avatar profile={profile} size={30} />
            <span className="label-long">Profile</span>
          </Link>
        )}
        <button className="add-btn" aria-label="Add a category or a budget group" onClick={() => setAddOpen(true)}>
          <Icon name="plus" size={22} />
        </button>
        {pane ? (
          <span />
        ) : (
          <Link className="nav-pill" to={`/g/${group.id}/settings`} state={{ dir: 'right' }} aria-label="Group settings">
            <span>
              <span className="label-long">Group settings</span>
              <span className="label-short">Group</span>
            </span>
            <Icon name="right" size={20} />
          </Link>
        )}
      </header>

      {/* The header stays put; only the page below it slides. */}
      <GroupHeader groups={groups} index={index} people={people} onSelect={switchGroup} onMember={setMemberUid} fit={fit} />

      <div className="book">
        <div className="book-page" ref={pageRef} key={group.id}>
          <SpendBody group={group} people={people} dateDisplay={profile.dateDisplay || 'both'} onAddCategory={() => setNewCatOpen(true)} />
        </div>
        <div className="leaf-layer" ref={layerRef} aria-hidden="true" />
      </div>

      <Sheet open={Boolean(memberUid)} onClose={closeMember} title="Spending">
        {memberUid && (
          <MemberSpending group={group} uid={memberUid} people={people} onError={(text) => memberToast.show({ text })} />
        )}
      </Sheet>
      <Toast toast={memberToast.toast} />

      <Sheet open={addOpen} onClose={closeAdd} label="Add">
        <div className="stack">
          <button
            type="button"
            className="option-row"
            onClick={() => {
              setAddOpen(false);
              setNewCatOpen(true);
            }}
          >
            <span className="option-icon">
              <Icon name="tag" />
            </span>
            <span>
              <strong>Add a category</strong>
              <small>To {group.name}</small>
            </span>
            <Icon name="right" />
          </button>
          <Link className="option-row" to="/new" state={{ dir: 'up', from: location.pathname }}>
            <span className="option-icon">
              <Icon name="plus" />
            </span>
            <span>
              <strong>Create a new group</strong>
              <small>Set categories and invite someone</small>
            </span>
            <Icon name="right" />
          </Link>
          <Link className="option-row" to="/join" state={{ dir: 'up', from: location.pathname }}>
            <span className="option-icon">
              <Icon name="users" />
            </span>
            <span>
              <strong>Join with a code</strong>
              <small>Use a code from the group’s host</small>
            </span>
            <Icon name="right" />
          </Link>
        </div>
      </Sheet>

      <Sheet open={newCatOpen} onClose={closeNewCat} title="New category">
        {newCatOpen && (
          <CategoryEditor group={group} category={{}} periodLabel={timeframeInfo(group.timeframe).per} onDone={closeNewCat} />
        )}
      </Sheet>
    </Page>
  );
}

const KICKERS = { date: 'Resets on a date you pick', manual: 'Never resets on its own' };

function GroupHeader({ groups, index, people, onSelect, onMember, fit }) {
  const group = groups[index];
  const touch = useRef(null);
  const many = groups.length > 1;
  const tf = timeframeInfo(group.timeframe);
  const kicker = KICKERS[group.timeframe] || `${tf.label} budget`;
  const names = useRef(null);
  const offsets = groups.map((g, i) => ringOffset(i, index, groups.length));
  const jumps = useJumps(groups, offsets);

  // Place the blurred neighbours right beside the selected name, using each name's real width.
  useLayoutEffect(() => {
    const box = names.current;
    if (!box) return undefined;
    const place = () => {
      const items = [...box.children];
      const width = (el) => el.offsetWidth;
      const center = items.find((el) => el.dataset.d === '0');
      if (!center) return;
      const gap = 14;
      const side = 0.6; // neighbours' scale
      for (const dir of [-1, 1]) {
        let edge = width(center) / 2;
        items
          .filter((el) => Math.sign(+el.dataset.d) === dir)
          .sort((a, b) => Math.abs(a.dataset.d) - Math.abs(b.dataset.d))
          .forEach((el) => {
            const w = width(el) * side;
            el.style.setProperty('--x', `${dir * (edge + gap + w / 2)}px`);
            edge += gap + w;
          });
      }
      center.style.setProperty('--x', '0px');
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [index, groups, fit]);

  return (
    <div
      className="group-head"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t || !many) return;
        const dx = e.changedTouches[0].clientX - t.x;
        const dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) onSelect(dx < 0 ? 1 : -1);
      }}
    >
      <button className="page-btn" aria-label="Previous group" disabled={!many} onClick={() => onSelect(-1)}>
        <Icon name="left" />
      </button>
      <div className="group-title">
        <span key={`k${group.id}`} className="group-kicker fade-swap">{kicker}</span>
        {/* Every group name is laid out side by side; the neighbours sit blurred at the edges. */}
        <div className="group-names" ref={names}>
          {groups.map((g, i) => {
            const d = offsets[i];
            if (Math.abs(d) > 2) return null;
            return d === 0 ? (
              <h1 key={g.id} className={`group-name on ${jumps[g.id] ? 'jump' : ''}`} data-d={0}>
                {g.name}
              </h1>
            ) : (
              <button
                key={g.id}
                className={`group-name side ${jumps[g.id] ? 'jump' : ''}`}
                data-d={d}
                tabIndex={-1}
                aria-hidden="true"
                onClick={() => onSelect(d)}
              >
                {g.name}
              </button>
            );
          })}
        </div>
        <span key={`m${group.id}`} className="group-meta fade-swap">
          {/* Each photo opens that person's spending in this group. */}
          <span className="avatar-stack" role="group" aria-label="Members’ spending">
            {group.members.slice(0, 6).map((uid) => (
              <button
                key={uid}
                type="button"
                className="avatar-btn"
                aria-label={`${people[uid]?.name || 'Member'}’s spending`}
                onClick={() => onMember(uid)}
              >
                <Avatar profile={people[uid]} size={28} />
              </button>
            ))}
          </span>
        </span>
      </div>
      <button
        className="page-btn"
        aria-label="Next group"
        disabled={!many}
        onClick={() => onSelect(1)}
      >
        <Icon name="right" />
      </button>
    </div>
  );
}

function nextReset(group) {
  if (group.timeframe === 'manual') return { title: 'Never', sub: 'Reset it in settings' };
  const end = periodEnd(group);
  if (!end) return { title: 'Not set', sub: 'Pick a date in settings' };
  const ms = end - Date.now();
  const days = Math.ceil(ms / 86400000);
  const title =
    group.timeframe === 'day'
      ? 'Tonight'
      : end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const sub = ms < 86400000 ? `in ${Math.max(1, Math.ceil(ms / 3600000))} hours` : `in ${days} ${days === 1 ? 'day' : 'days'}`;
  return { title, sub };
}

function SpendBody({ group, people, dateDisplay, onAddCategory }) {
  const { user } = useAuth();
  const ownCategories = useCategories(group.id);
  const { transactions } = usePeriodTransactions(group);
  const spentBy = useMemo(() => spendingByCategory(transactions), [transactions]);
  const paidItems = usePaidItems(transactions);
  const categories = useMemo(() => withFlex(ownCategories, group), [ownCategories, group]);
  const ask = useDialog();
  const bodyRef = useRef(null);
  const storeKey = `capped-cat-${group.id}`;

  const [catId, setCatId] = useState(() => localStorage.getItem(storeKey));
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [spendDate, setSpendDate] = useState(null); // null = today
  const [pickerOpen, setPickerOpen] = useState(false);
  const [historyId, setHistoryId] = useState(null);
  const [pickerAllOpen, setPickerAllOpen] = useState(false);
  const closePickerAll = useCallback(() => setPickerAllOpen(false), []);
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const closeHistory = useCallback(() => setHistoryId(null), []);
  const { toast, show, hide } = useToast();

  const currency = group.currency || 'USD';
  const symbol = currencySymbol(currency);
  const value = roundMoney(amount);
  const amountRef = useRef(null);
  useFitAmount(amountRef, amount, symbol);
  const tf = timeframeInfo(group.timeframe);

  const bump = (sign) => (step) =>
    setAmount((a) => {
      const next = Math.max(0, roundMoney((Number(a) || 0) + sign * step));
      return next ? String(next) : '';
    });
  const minus = usePressRepeat(bump(-1));
  const plus = usePressRepeat(bump(1));

  const dateBar = (
    <DateBar
      display={dateDisplay}
      date={spendDate}
      timeframe={group.timeframe}
      onOpen={() => setPickerOpen(true)}
      onReset={() => setSpendDate(null)}
    />
  );
  const today = new Date();
  const picker = (
    <Sheet open={pickerOpen} onClose={closePicker} title="Spending date">
      <p className="muted small-text">
        Pick the day this was spent. You can go back as far as the start of this budget period.
      </p>
      <DatePicker
        value={spendDate || today}
        min={periodStart(group)}
        max={today}
        onChange={(d) => {
          setSpendDate(d.toDateString() === today.toDateString() ? null : d);
          setPickerOpen(false);
        }}
      />
    </Sheet>
  );

  if (categories === undefined) return <Loader />;

  if (!categories.length) {
    return (
      <section className="spend-body enter-fade">
        <div className="spend-main">
          {dateBar}
          <div className="card empty stack">
            <h2>Add your first category</h2>
            <p className="muted">
              Categories are what you spend on, like Groceries or Eating out. Each has its own
              limit {tf.per} that everyone in this group shares.
            </p>
            <button className="btn primary" onClick={onAddCategory}>
              <Icon name="plus" />
              Add a category
            </button>
          </div>
        </div>
        {picker}
      </section>
    );
  }

  let ci = categories.findIndex((c) => c.id === catId);
  if (ci === -1) ci = 0;
  const cat = categories[ci];
  const remaining = roundMoney((Number(cat.budget) || 0) - (spentBy[cat.id] || 0));
  const after = roundMoney(remaining - value);
  const historyCat = categories.find((c) => c.id === historyId);

  function selectCat(i) {
    const n = categories.length;
    const next = categories[((i % n) + n) % n];
    setCatId(next.id);
    localStorage.setItem(storeKey, next.id);
  }

  async function spend() {
    if (!value || busy) return;
    const typed = amount;
    setAmount('');
    if (!(await record(value))) setAmount(typed);
  }

  // A category with a list: tap an item, confirm, and its set price is spent.
  async function spendItem(item, chip) {
    if (busy) return;
    const price = roundMoney(item.amount);
    const was = paidItems[item.id];
    const left = roundMoney(remaining - price);
    const sure = await ask({
      title: `Spend on ${item.name}?`,
      icon: 'receipt',
      message: [
        `${formatMoney(price, currency)} from ${cat.name}.`,
        was ? `Already paid on ${was.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} (${tf.current.toLowerCase()}).` : '',
        left < 0 ? `This puts ${cat.name} ${formatMoney(-left, currency)} over.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: `Spend ${formatMoney(price, currency)}`,
    });
    if (sure) record(price, item, chip);
  }

  async function record(val, item, fromEl) {
    setBusy(true);
    flyToCard(bodyRef.current, `−${formatMoney(val, currency)}`, fromEl);
    try {
      let when;
      if (spendDate) {
        // Keep the current time of day so entries on the same day stay in order.
        const now = new Date();
        when = new Date(spendDate);
        when.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
      }
      const ref = await addSpending(group.id, user.uid, cat.id, val, when, item ? { itemId: item.id, itemName: item.name } : {});
      navigator.vibrate?.(12);
      show({
        text: `${formatMoney(val, currency)} spent on ${item ? item.name : cat.name}${
          when ? ` (${when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})` : ''
        }`,
        actionLabel: 'Undo',
        undo: () => deleteTransaction(group.id, ref.id),
      });
      return true;
    } catch (err) {
      show({ text: friendlyError(err) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Footer numbers
  // Every card’s money, Flex included, so "left in total" matches the cards added up.
  const totalBudget = roundMoney(categories.reduce((s, c) => s + (Number(c.budget) || 0), 0));
  const totalSpent = sumSpent(transactions);
  const totalLeft = roundMoney(totalBudget - totalSpent);
  const income = groupIncome(group);
  const reset = nextReset(group);
  const entries = transactions?.length || 0;
  const afterText = value
    ? after < 0
      ? `This puts ${cat.name} ${formatMoney(-after, currency)} over`
      : `${formatMoney(after, currency)} left in ${cat.name} after this`
    : '';

  return (
    <section className="spend-body" ref={bodyRef}>
      <div className="spend-main">
        {dateBar}
        {cat.itemized ? (
          <ItemChooser category={cat} paid={paidItems} currency={currency} busy={busy} onPick={spendItem} onAdd={() => setHistoryId(cat.id)} />
        ) : (
          <>
        <div className="amount-area">
          <button className="round-btn big" aria-label="Decrease amount" {...minus}>
            <Icon name="minus" size={28} />
          </button>
          <label className="amount" ref={amountRef}>
            <span className="sr-only">Amount spent in {currency}</span>
            <span className="amount-symbol">{symbol}</span>
            <input
              inputMode="decimal"
              enterKeyHint="done"
              value={amount}
              placeholder="0"
              style={{ width: `${Math.max(1, (amount || '0').length) + 0.2}ch` }}
              onChange={(e) => setAmount(cleanAmount(e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && spend()}
            />
          </label>
          <button className="round-btn big" aria-label="Increase amount" {...plus}>
            <Icon name="plus" size={28} />
          </button>
        </div>
        <p className="amount-caption">{currency}</p>
          </>
        )}

        <CategoryCarousel
          categories={categories}
          index={ci}
          spentBy={spentBy}
          currency={currency}
          onSelect={selectCat}
          onOpen={(c) => setHistoryId(c.id)}
          onAll={() => setPickerAllOpen(true)}
        />
        <CategoryPicker
          open={pickerAllOpen}
          onClose={closePickerAll}
          categories={categories}
          index={ci}
          spentBy={spentBy}
          currency={currency}
          onPick={selectCat}
        />

        <div className="spend-action">
          {cat.itemized ? (
            <>
              <p className="after">{(cat.items || []).length ? 'Tap an item to spend its price' : ''}</p>
              <button className="btn spend-btn list-btn" onClick={() => setHistoryId(cat.id)}>
                <span>
                  <Icon name="plus" size={20} /> Add to the list
                </span>
              </button>
            </>
          ) : (
            <>
              <p className={`after ${value && after < 0 ? 'over' : ''}`}>{afterText}</p>
              <button className="btn primary spend-btn" disabled={!value || busy} onClick={spend}>
                <span>{value ? `Spend ${formatMoney(value, currency)}` : 'Enter an amount'}</span>
                {/* On tight screens the line above is hidden and shown inside the button instead. */}
                {afterText && <small className="spend-btn-after" aria-hidden="true">{afterText}</small>}
              </button>
            </>
          )}
        </div>
      </div>

      <TodayFeed
        transactions={transactions}
        categories={categories}
        people={people}
        uid={user.uid}
        currency={currency}
        onOpen={(c) => setHistoryId(c.id)}
      />

      <footer className="spend-footer">
        <div className="stat">
          <small>Left in total</small>
          <strong className={totalLeft < 0 ? 'over' : ''}>{formatMoney(Math.abs(totalLeft), currency)}{totalLeft < 0 ? ' over' : ''}</strong>
          <span>of {formatMoney(totalBudget, currency)}</span>
        </div>
        <div className="stat">
          <small>Spent</small>
          <strong>{formatMoney(totalSpent, currency)}</strong>
          <span>
            {entries} {entries === 1 ? 'entry' : 'entries'} · {tf.current.toLowerCase()}
          </span>
        </div>
        <div className="stat">
          <small>Next reset</small>
          <strong>{reset.title}</strong>
          <span>{reset.sub}</span>
        </div>
        {income > 0 && (
          <div className="stat">
            <small>Income</small>
            <strong>{formatMoney(income, currency)}</strong>
            <span className={income - totalSpent < 0 ? 'over' : ''}>
              {formatMoney(Math.abs(income - totalSpent), currency)} {income - totalSpent < 0 ? 'over' : 'not spent'}
            </span>
          </div>
        )}
      </footer>

      {picker}
      <Sheet open={Boolean(historyCat)} onClose={closeHistory} title="Spending history">
        {historyCat && (
          <CategoryHistory
            group={group}
            category={historyCat}
            people={people}
            onError={(text) => show({ text })}
          />
        )}
      </Sheet>
      <Toast
        toast={toast}
        onAction={() => {
          toast?.undo?.().catch((err) => show({ text: friendlyError(err) }));
          hide();
        }}
      />
    </section>
  );
}

// Long amounts shrink to fit between the − and + buttons instead of being cut off, so a big number
// still shows in full on a small phone. The line keeps its usual height so nothing below jumps.
function useFitAmount(ref, amount, symbol) {
  useLayoutEffect(() => {
    const label = ref.current;
    const input = label?.querySelector('input');
    const sign = label?.querySelector('.amount-symbol');
    if (!input || !sign) return undefined;
    const run = () => {
      input.style.fontSize = '';
      input.style.height = '';
      sign.style.fontSize = '';
      const room = label.clientWidth;
      // Its full width: unsqueezed by the row, and wide enough for every digit.
      input.style.maxWidth = 'none';
      input.style.flex = 'none';
      const need = Math.max(input.offsetWidth, input.scrollWidth) + sign.offsetWidth + 4;
      input.style.maxWidth = '';
      input.style.flex = '';
      if (!room || need <= room) return;
      const scale = Math.max(0.4, (room - 4) / need);
      const base = parseFloat(getComputedStyle(input).fontSize);
      const height = input.offsetHeight;
      input.style.fontSize = `${base * scale}px`;
      input.style.height = `${height}px`;
      sign.style.fontSize = `${parseFloat(getComputedStyle(sign).fontSize) * scale}px`;
    };
    run();
    // Again when the space changes: rotating, resizing, or the screen-fit level changing the size.
    let last = label.clientWidth;
    const sized = new ResizeObserver(() => {
      if (label.clientWidth === last) return;
      last = label.clientWidth;
      run();
    });
    sized.observe(label);
    const page = label.closest('[data-fit]');
    const fitted = new MutationObserver(run);
    if (page) fitted.observe(page, { attributes: true, attributeFilter: ['data-fit'] });
    return () => {
      sized.disconnect();
      fitted.disconnect();
    };
  }, [ref, amount, symbol]);
}

// After spending: the amount pops out of the number and arcs down onto the selected card, bounces
// once, and the card gives a little bounce as it lands.
function flyToCard(root, text, fromEl) {
  const from = fromEl || root?.querySelector('.amount');
  const card = root?.querySelector('.cat-card.on');
  if (!from || !card) return;
  const bump = () => {
    card.classList.remove('bump');
    void card.offsetWidth; // restart the animation if it's still running
    card.classList.add('bump');
    card.addEventListener('animationend', () => card.classList.remove('bump'), { once: true });
  };
  if (reducedMotion()) {
    bump();
    return;
  }
  const a = from.getBoundingClientRect();
  const b = card.getBoundingClientRect();
  const x0 = a.left + a.width / 2;
  const y0 = a.top + a.height / 2;
  const dx = b.left + b.width / 2 - x0;
  const dy = b.top + b.height * 0.45 - y0;
  const fly = document.createElement('div');
  fly.className = 'fly-amount';
  fly.textContent = text;
  fly.setAttribute('aria-hidden', 'true');
  fly.style.left = `${x0}px`;
  fly.style.top = `${y0}px`;
  fly.style.fontSize = getComputedStyle(from.querySelector('input') || from).fontSize;
  fly.style.color = getComputedStyle(card).getPropertyValue('--cat') || '';
  document.body.appendChild(fly);
  const at = (x, y, s) => `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${s})`;
  const duration = 860;
  const flight = fly.animate(
    [
      { offset: 0, transform: at(0, 0, 0.9), opacity: 0 },
      { offset: 0.16, transform: at(0, -30, 1.08), opacity: 1, easing: 'cubic-bezier(.3, 0, .7, 1)' },
      { offset: 0.5, transform: at(dx * 0.55, dy * 0.4 - 40, 0.72), easing: 'cubic-bezier(.45, 0, 1, 1)' },
      { offset: 0.76, transform: at(dx, dy, 0.44), easing: 'cubic-bezier(0, 0, .4, 1)' },
      { offset: 0.88, transform: at(dx, dy - 20, 0.48), easing: 'cubic-bezier(.6, 0, 1, 1)' },
      { offset: 0.96, transform: at(dx, dy, 0.42), opacity: 1 },
      { offset: 1, transform: at(dx, dy, 0.3), opacity: 0 },
    ],
    { duration, fill: 'forwards' },
  );
  const landed = setTimeout(bump, duration * 0.76);
  const cleanup = () => {
    clearTimeout(landed);
    fly.remove();
  };
  flight.onfinish = () => fly.remove();
  flight.oncancel = cleanup;
  setTimeout(() => fly.remove(), duration + 400);
}

// Distance from the selected item to item i when the list goes round in a ring (negative = left).
function ringOffset(i, index, n) {
  let d = i - index;
  if (d > n / 2) d -= n;
  else if (d < -n / 2) d += n;
  return d;
}

// Items whose position jumps more than one place (from one end of the ring to the other) skip the
// slide, so they don't sweep across the screen.
function useJumps(items, offsets) {
  const last = useRef({});
  const jumps = {};
  items.forEach((item, i) => {
    const before = last.current[item.id];
    jumps[item.id] = before !== undefined && Math.abs(before - offsets[i]) > 1;
  });
  useEffect(() => {
    const next = {};
    items.forEach((item, i) => (next[item.id] = offsets[i]));
    last.current = next;
  });
  return jumps;
}

// Category cards side by side: the chosen one is full size, its neighbours shrink at the edges.
// The list goes round: after the last card comes the first again.
// A list category's items, in place of the amount: tap one to spend its set price.
function ItemChooser({ category, paid, currency, busy, onPick, onAdd }) {
  const items = category.items || [];
  if (!items.length) {
    return (
      <div className="item-strip empty">
        <p className="muted">Nothing in {category.name}’s list yet.</p>
        <button type="button" className="pill-btn" onClick={onAdd}>
          <Icon name="plus" size={16} /> Add an item
        </button>
      </div>
    );
  }
  return (
    <div className="item-strip" role="group" aria-label={`${category.name}: tap an item to spend`} style={categoryVars(category)}>
      {items.map((item) => {
        const when = paid[item.id];
        return (
          <button
            key={item.id}
            type="button"
            className={`item-chip ${when ? 'paid' : ''}`}
            disabled={busy}
            onClick={(e) => onPick(item, e.currentTarget)}
          >
            <span className="item-chip-name">{item.name}</span>
            <span className="item-chip-price">{formatMoney(item.amount, currency)}</span>
            <small>
              {when ? (
                <>
                  <Icon name="check" size={12} /> Paid {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </>
              ) : (
                'Not paid yet'
              )}
            </small>
          </button>
        );
      })}
    </div>
  );
}

function CategoryCarousel({ categories, index, spentBy, currency, onSelect, onOpen, onAll }) {
  const [drag, setDrag] = useState(0);
  const start = useRef(null);
  const moved = useRef(false);
  const stage = useRef(null);
  const n = categories.length;
  const offsets = categories.map((c, i) => ringOffset(i, index, n));
  const jumps = useJumps(categories, offsets);

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false };
    moved.current = false;
  }
  function onPointerMove(e) {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.dragging) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      s.dragging = true;
      moved.current = true;
      stage.current?.setPointerCapture?.(e.pointerId);
    }
    setDrag(n > 1 ? dx : dx / 3);
  }
  function onPointerEnd(e) {
    const s = start.current;
    start.current = null;
    if (!s?.dragging) return;
    setTimeout(() => (moved.current = false), 0); // after the click that ends a drag
    const dx = e.clientX - s.x;
    const width = stage.current?.clientWidth || 300;
    const steps = Math.abs(dx) > width * 0.15 ? Math.max(1, Math.round(Math.abs(dx) / (width * 0.6))) : 0;
    setDrag(0);
    if (steps) onSelect(index + (dx < 0 ? steps : -steps));
  }

  return (
    <div className="carousel">
      <div
        ref={stage}
        className={`cat-stage ${drag ? 'dragging' : ''}`}
        style={{ '--drag': `${drag}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') onSelect(index - 1);
          if (e.key === 'ArrowRight') onSelect(index + 1);
        }}
      >
        {categories.map((c, i) => {
          const d = offsets[i];
          const far = Math.abs(d) > 2;
          const spent = spentBy[c.id] || 0;
          const left = roundMoney((Number(c.budget) || 0) - spent);
          const pct = c.budget > 0 ? Math.min(100, (spent / c.budget) * 100) : spent > 0 ? 100 : 0;
          return (
            <button
              key={c.id}
              type="button"
              className={`cat-card ${d === 0 ? 'on' : ''} ${jumps[c.id] ? 'jump' : ''}`}
              style={{ ...categoryVars(c), '--d': d, visibility: far ? 'hidden' : undefined }}
              tabIndex={d === 0 ? 0 : -1}
              aria-hidden={d !== 0}
              aria-label={d === 0 ? `${c.name}: ${formatMoney(left, currency)} left. Show spending history` : undefined}
              onClick={() => {
                if (moved.current) return;
                if (d === 0) onOpen(c);
                else onSelect(i);
              }}
            >
              <span className="cat-card-top">
                <CategoryIcon category={c} size={46} />
                <span className="cat-card-history" aria-hidden="true">
                  <Icon name="clock" size={16} />
                </span>
              </span>
              <span className="cat-card-name">{c.name}</span>
              <span className={`cat-card-left ${left < 0 ? 'over' : ''}`}>
                {left < 0 ? `${formatMoney(-left, currency)} over` : `${formatMoney(left, currency)} left`}
              </span>
              <span className="cat-card-of">
                {c.builtIn
                  ? `of ${formatMoney(c.budget, currency)} · from income`
                  : `of ${formatMoney(c.budget, currency)} · ${Math.round(pct)}% used`}
              </span>
              <span className={`bar cat-bar ${left < 0 ? 'over' : pct > 80 ? 'warn' : ''}`} aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </span>
              {c.description && <span className="cat-card-desc">{c.description}</span>}
            </button>
          );
        })}
      </div>
      {n > 1 && (
        <div className="carousel-nav">
          <button className="icon-btn" aria-label="Previous category" onClick={() => onSelect(index - 1)}>
            <Icon name="left" />
          </button>
          {/* Opens the full list: quicker than swiping when there are many categories. */}
          <button type="button" className="cat-all" aria-label={`All categories (${index + 1} of ${n})`} onClick={onAll}>
            {n <= 7 ? (
              <span className="dots" aria-hidden="true">
                {categories.map((c, i) => (
                  <span key={c.id} className={i === index ? 'on' : ''} />
                ))}
              </span>
            ) : (
              <span className="cat-all-count" aria-hidden="true">
                {index + 1} of {n}
              </span>
            )}
            <Icon name="grid" size={16} />
          </button>
          <button className="icon-btn" aria-label="Next category" onClick={() => onSelect(index + 1)}>
            <Icon name="right" />
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {categories[index]?.name}
      </p>
    </div>
  );
}

function DateBar({ display, date, timeframe, onOpen, onReset }) {
  if (display === 'off') return null;
  const d = date || new Date();
  const day = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const month = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const text = display === 'today' ? day : display === 'month' ? month : `${day} · ${month}`;
  // A daily budget only ever covers today, so there's nothing to pick.
  const pickable = timeframe !== 'day';
  return (
    <div className="date-bar">
      {pickable ? (
        <button
          className={`date-chip ${date ? 'changed' : ''}`}
          onClick={onOpen}
          aria-label={`${date ? 'Spending date' : 'Today'}: ${day}. Change date`}
        >
          <Icon name="calendar" size={18} />
          <span>{date ? `Spending on ${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : text}</span>
        </button>
      ) : (
        <span className="date-chip static">
          <Icon name="calendar" size={18} />
          <span>{text}</span>
        </span>
      )}
      {date && (
        <button className="date-reset" onClick={onReset}>
          Back to today
        </button>
      )}
    </div>
  );
}

// Today's spending, one entry at a time, moving to the next every 5 seconds.
function TodayFeed({ transactions, categories, people, uid, currency, onOpen }) {
  const today = new Date().toDateString();
  const items = (transactions || []).filter((t) => toDate(t.createdAt)?.toDateString() === today);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = items.length;
  const newest = items[0]?.id;

  useEffect(() => setIndex(0), [newest]); // a new entry shows first
  useEffect(() => {
    if (count < 2 || paused) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), 5000);
    return () => clearInterval(timer);
  }, [count, paused]);

  const total = roundMoney(items.reduce((s, t) => s + (Number(t.amount) || 0), 0));

  if (!count) {
    return (
      <section className="today-feed empty" aria-label="Today’s spending">
        <span className="today-title">Today</span>
        <span className="muted">Nothing spent yet today</span>
      </section>
    );
  }

  const t = items[Math.min(index, count - 1)];
  const c = categoryFor(t, categories);
  const p = people[t.uid];
  const when = toDate(t.createdAt);

  return (
    <section
      className="today-feed"
      aria-label="Today’s spending"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="today-head">
        <span className="today-title">Today</span>
        <span className="today-total">
          {formatMoney(total, currency)} · {count} {count === 1 ? 'entry' : 'entries'}
        </span>
      </div>
      <button key={t.id} className="today-item" onClick={() => c && onOpen(c)} aria-live="polite">
        <span className="today-who">
          <Avatar profile={p} size={40} />
          {c && (
            <span className="today-cat">
              <CategoryIcon category={c} size={22} />
            </span>
          )}
        </span>
        <span className="today-main">
          <span>
            {t.uid === uid ? 'You' : p?.name || 'Member'} <span className="muted">spent on</span> {c?.name || 'a deleted category'}
          </span>
          <small>
            {when?.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            {t.itemName ? ` · ${t.itemName}` : ''}
            {t.merchant && t.merchant !== t.itemName ? ` · ${t.merchant}` : ''}
          </small>
        </span>
        <span className="today-amount">−{formatMoney(t.amount, currency)}</span>
      </button>
      {count > 1 && (
        <div className="dots today-dots" aria-hidden="true">
          {items.slice(0, 10).map((x, i) => (
            <span key={x.id} className={i === index ? 'on' : ''} />
          ))}
        </div>
      )}
    </section>
  );
}
