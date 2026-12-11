import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { onSnapshot, orderBy, query, Timestamp, where, doc } from 'firebase/firestore';
import { db } from '../firebase';
import { categoriesCol, financeRef, transactionsCol } from './data';
import { periodStart } from './period';
import { historyIdsFor } from './flex';
import { periodsCol, saveFinishedCycles } from './records';

export function useCategories(gid) {
  const [categories, setCategories] = useState(undefined);
  useEffect(() => {
    if (!gid) return undefined;
    return onSnapshot(
      query(categoriesCol(gid), orderBy('order')),
      (snap) => setCategories(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setCategories([]),
    );
  }, [gid]);
  return categories;
}

// Transactions in the group's current budgeting period (pass the group).
export function usePeriodTransactions(group) {
  const [list, setList] = useState(undefined);
  const gid = group?.id;
  const startMs = group ? periodStart(group).getTime() : null;
  useEffect(() => {
    if (!gid || startMs == null) return undefined;
    const start = Timestamp.fromMillis(startMs);
    return onSnapshot(
      query(transactionsCol(gid), where('createdAt', '>=', start), orderBy('createdAt', 'desc')),
      (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setList([]),
    );
  }, [gid, startMs]);

  const spentBy = useMemo(() => {
    const map = {};
    (list || []).forEach((t) => {
      map[t.categoryId] = (map[t.categoryId] || 0) + (Number(t.amount) || 0);
    });
    return map;
  }, [list]);

  return { transactions: list, spentBy };
}

// Newest-first spending matching one field (filters on one field only and sorts here, so it needs
// no composite index). A failed refresh keeps what's shown.
function useSpendingWhere(gid, field, op, value, max) {
  const [list, setList] = useState(undefined);
  const key = Array.isArray(value) ? value.join('|') : value;
  useEffect(() => {
    if (!gid || !value) return undefined;
    setList(undefined);
    return onSnapshot(
      query(transactionsCol(gid), where(field, op, value)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
        setList(rows.slice(0, max));
      },
      () => setList((current) => current ?? []),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gid, field, op, key, max]);
  return list;
}

// Spending in one category, across all periods (Flex includes the old built-in ids).
export function useCategoryHistory(gid, categoryId, max = 200) {
  return useSpendingWhere(gid, 'categoryId', 'in', categoryId ? historyIdsFor(categoryId) : null, max);
}

// One member's spending in a group, across all periods.
export function useMemberSpending(gid, uid, max = 200) {
  return useSpendingWhere(gid, 'uid', '==', uid, max);
}

// The group's saved cycles (records), newest first.
export function usePeriods(gid) {
  const [list, setList] = useState(undefined);
  useEffect(() => {
    if (!gid) return undefined;
    return onSnapshot(
      query(periodsCol(gid), orderBy('start', 'desc')),
      (snap) => setList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setList((current) => current ?? []),
    );
  }, [gid]);
  return list;
}

// While a group is open, save any budget cycles that ended on schedule (see records.js).
export function useSaveFinishedCycles(group, uid) {
  const key = group ? `${group.id}:${group.timeframe}:${group.archivedUntil?.toMillis?.() ?? ''}:${group.resetAt?.toMillis?.() ?? ''}` : '';
  useEffect(() => {
    if (!group || !uid) return;
    saveFinishedCycles(group, uid).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, uid]);
}

// The signed-in user's private settings (profile income).
export function useFinance(uid) {
  const [data, setData] = useState(undefined);
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      financeRef(uid),
      (snap) => setData(snap.data() || {}),
      () => setData({}),
    );
  }, [uid]);
  return data;
}

export function useProfiles(uids = []) {
  const key = [...uids].sort().join(',');
  const [profiles, setProfiles] = useState({});
  useEffect(() => {
    if (!key) return undefined;
    const unsubs = key.split(',').map((uid) =>
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => setProfiles((p) => ({ ...p, [uid]: snap.exists() ? { id: uid, ...snap.data() } : { id: uid } })),
        () => {},
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [key]);
  return profiles;
}

// Fire on press, then repeat (faster over time) while held.
export function usePressRepeat(action) {
  const timer = useRef(null);
  const actionRef = useRef(action);
  actionRef.current = action;

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const start = useCallback(
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      stop();
      actionRef.current(1);
      let delay = 380;
      let count = 0;
      const tick = () => {
        count += 1;
        actionRef.current(count > 25 ? 10 : count > 10 ? 5 : 1);
        delay = Math.max(50, delay * 0.8);
        timer.current = setTimeout(tick, delay);
      };
      timer.current = setTimeout(tick, delay);
    },
    [stop],
  );

  useEffect(() => stop, [stop]);

  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e) => e.preventDefault(),
    // Keyboard activation (Enter/Space) arrives as a click with detail 0.
    onClick: (e) => {
      if (e.detail === 0) actionRef.current(1);
    },
  };
}

export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const show = useCallback((t, ms = 5000) => {
    clearTimeout(timer.current);
    setToast({ ...t, key: Date.now() });
    timer.current = setTimeout(() => setToast(null), ms);
  }, []);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setToast(null);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { toast, show, hide };
}
