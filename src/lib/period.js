export const TIMEFRAMES = [
  { value: 'day', label: 'Daily', current: 'Today', per: 'per day' },
  { value: 'week', label: 'Weekly', current: 'This week', per: 'per week' },
  { value: 'month', label: 'Monthly', current: 'This month', per: 'per month' },
  { value: 'year', label: 'Yearly', current: 'This year', per: 'per year' },
  { value: 'date', label: 'Choose a date', current: 'This period', per: 'this period' },
  { value: 'manual', label: 'Never', current: 'Since last reset', per: 'this period' },
];

export function timeframeInfo(unit) {
  return TIMEFRAMES.find((t) => t.value === unit) || TIMEFRAMES[2];
}

export const isCustomPeriod = (unit) => unit === 'manual' || unit === 'date';

export function toDate(t) {
  if (!t) return null;
  if (typeof t.toDate === 'function') return t.toDate();
  return t instanceof Date ? t : new Date(t);
}

export function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// A sensible first reset date: the same day next month.
export function defaultResetDate(now = new Date()) {
  const d = startOfDay(now);
  d.setMonth(d.getMonth() + 1);
  return d;
}

const unitOf = (budget) => (typeof budget === 'string' ? budget : budget?.timeframe);

// `budget` is a group (timeframe, periodStartAt, resetAt, createdAt) or just a timeframe string.
export function periodStart(budget, now = new Date()) {
  const unit = unitOf(budget);
  if (isCustomPeriod(unit)) {
    const reset = toDate(budget.resetAt);
    if (unit === 'date' && reset && now >= reset) return reset; // reset day reached: start fresh
    return toDate(budget.periodStartAt) || toDate(budget.createdAt) || new Date(0);
  }
  const d = startOfDay(now);
  if (unit === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  if (unit === 'month') d.setDate(1);
  if (unit === 'year') d.setMonth(0, 1);
  return d;
}

// null when the period has no scheduled end.
export function periodEnd(budget, now = new Date()) {
  const unit = unitOf(budget);
  if (unit === 'manual') return null;
  if (unit === 'date') {
    const reset = toDate(budget.resetAt);
    return reset && reset > now ? reset : null;
  }
  const d = periodStart(unit, now);
  if (unit === 'day') d.setDate(d.getDate() + 1);
  else if (unit === 'week') d.setDate(d.getDate() + 7);
  else if (unit === 'year') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d;
}

export function resetsIn(budget, now = new Date()) {
  const unit = unitOf(budget);
  if (unit === 'manual') return 'Reset it in group settings';
  const end = periodEnd(budget, now);
  if (!end) return 'Pick the next reset date in group settings';
  const ms = end - now;
  const hours = Math.ceil(ms / 3600000);
  if (hours <= 24) return hours <= 1 ? 'Resets within the hour' : `Resets in ${hours} hours`;
  const days = Math.ceil(ms / 86400000);
  if (unit === 'date') {
    return `Resets ${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · in ${days} days`;
  }
  return `Resets in ${days} days`;
}
