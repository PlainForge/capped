export const CURRENCIES = [
  ['USD', 'US Dollar'],
  ['EUR', 'Euro'],
  ['GBP', 'British Pound'],
  ['CAD', 'Canadian Dollar'],
  ['AUD', 'Australian Dollar'],
  ['NZD', 'New Zealand Dollar'],
  ['PHP', 'Philippine Peso'],
  ['JPY', 'Japanese Yen'],
  ['KRW', 'South Korean Won'],
  ['CNY', 'Chinese Yuan'],
  ['HKD', 'Hong Kong Dollar'],
  ['SGD', 'Singapore Dollar'],
  ['INR', 'Indian Rupee'],
  ['IDR', 'Indonesian Rupiah'],
  ['MYR', 'Malaysian Ringgit'],
  ['THB', 'Thai Baht'],
  ['VND', 'Vietnamese Dong'],
  ['MXN', 'Mexican Peso'],
  ['BRL', 'Brazilian Real'],
  ['CHF', 'Swiss Franc'],
  ['SEK', 'Swedish Krona'],
  ['NOK', 'Norwegian Krone'],
  ['DKK', 'Danish Krone'],
  ['PLN', 'Polish Złoty'],
  ['ZAR', 'South African Rand'],
  ['AED', 'UAE Dirham'],
];

const cache = new Map();
function formatter(currency, compact) {
  const key = `${currency}|${compact}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: currency || 'USD',
        ...(compact ? { maximumFractionDigits: 0 } : {}),
      }),
    );
  }
  return cache.get(key);
}

export function formatMoney(value, currency = 'USD', { compact = false } = {}) {
  return formatter(currency, compact).format(Number(value) || 0);
}

export function currencySymbol(currency = 'USD') {
  const part = formatter(currency, false)
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part ? part.value : currency;
}

export function currencyDecimals(currency = 'USD') {
  return formatter(currency, false).resolvedOptions().maximumFractionDigits;
}

export function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// Keep only digits and one decimal point, at most 2 decimals.
export function cleanAmount(text) {
  let s = String(text).replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  if (s.length > 1 && s[0] === '0' && s[1] !== '.') s = s.replace(/^0+/, '') || '0';
  return s.slice(0, 12);
}
