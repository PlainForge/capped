import { CURRENCIES } from './money';
import { TIMEFRAMES } from './period';

export const CURRENCY_OPTIONS = CURRENCIES.map(([code, name]) => ({ value: code, label: `${code} · ${name}` }));

const TIMEFRAME_HINTS = {
  date: 'Pick the day it resets',
  manual: 'Reset it yourself when you’re ready',
};

export const TIMEFRAME_OPTIONS = TIMEFRAMES.map((t) => ({ value: t.value, label: t.label, hint: TIMEFRAME_HINTS[t.value] }));

const now = new Date();
const day = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const month = now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

export const DATE_DISPLAY_OPTIONS = [
  { value: 'both', label: 'Today’s date and month', hint: `${day} · ${month}` },
  { value: 'today', label: 'Today’s date only', hint: day },
  { value: 'month', label: 'Month only', hint: month },
  { value: 'off', label: 'Don’t show the date' },
];
