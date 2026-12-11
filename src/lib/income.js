import { roundMoney } from './money';
import { periodEnd, periodStart } from './period';

// The income a person sets on their profile, as { amount, per }. Each group stores a copy under
// profileIncomes[uid]; a number under incomes[uid] is that person's own amount for that group
// and wins over the profile income.

export const INCOME_PERIODS = [
  { value: 'week', label: 'per week' },
  { value: 'month', label: 'per month' },
  { value: 'year', label: 'per year' },
];

const PER_YEAR = { day: 365, week: 52, month: 12, year: 1 };

// Profile income converted to one budget period of this group.
export function scaleIncome(base, group) {
  const amount = Number(base?.amount) || 0;
  if (!amount) return 0;
  const yearly = amount * (PER_YEAR[base.per] || 12);
  const unit = group?.timeframe;
  if (PER_YEAR[unit]) return roundMoney(yearly / PER_YEAR[unit]);
  if (unit === 'date') {
    const end = periodEnd(group);
    if (end) {
      const days = Math.max(1, Math.round((end - periodStart(group)) / 86400000));
      return roundMoney((yearly / 365) * days);
    }
  }
  return roundMoney(yearly / 12); // "Never" resets: count it as a month
}

export const hasOwnIncome = (group, uid) => typeof group?.incomes?.[uid] === 'number';

export function memberIncome(group, uid) {
  if (hasOwnIncome(group, uid)) return group.incomes[uid];
  return scaleIncome(group?.profileIncomes?.[uid], group);
}

export function groupIncome(group) {
  return roundMoney((group?.members || []).reduce((sum, uid) => sum + memberIncome(group, uid), 0));
}
