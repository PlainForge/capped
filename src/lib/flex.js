import { roundMoney } from './money';
import { groupIncome } from './income';

// Every group has a built-in Flex category at the end of its list. It isn't stored: its budget
// is the group's income (every member's, converted to the budget period) minus what the
// categories have budgeted. Spending on Flex (categoryId 'flex') comes out of that money.
// 'excess', 'total' and 'leeway' are ids earlier versions used for their built-in category;
// spending under them counts as Flex.
export const FLEX_ID = 'flex';
const FLEX_IDS = [FLEX_ID, 'excess', 'total', 'leeway'];

export const isFlex = (t) => FLEX_IDS.includes(t?.categoryId);

// The category ids whose spending belongs to a category (Flex includes the old ids).
export const historyIdsFor = (categoryId) => (categoryId === FLEX_ID ? FLEX_IDS : [categoryId]);

export const budgetedTotal = (categories) =>
  roundMoney((categories || []).reduce((s, c) => s + (Number(c.budget) || 0), 0));

export function flexCategory(categories, group) {
  const income = groupIncome(group);
  const budgeted = budgetedTotal(categories);
  const several = (group?.members?.length || 0) > 1;
  return {
    id: FLEX_ID,
    builtIn: true,
    name: 'Flex',
    budget: Math.max(0, roundMoney(income - budgeted)),
    short: income < budgeted ? roundMoney(budgeted - income) : 0,
    description: several
      ? 'Everyone’s income minus what the categories budget'
      : 'Your income minus what the categories budget',
    icon: 'coins',
    iconColor: 'teal',
    color: 'teal',
    order: Infinity,
  };
}

// The group's categories with Flex added at the end (only once there is a real category).
export function withFlex(categories, group) {
  if (!categories?.length) return categories;
  return [...categories, flexCategory(categories, group)];
}

// Spent per category id; spending under the old built-in ids is counted as Flex.
export function spendingByCategory(transactions) {
  const map = {};
  (transactions || []).forEach((t) => {
    const id = isFlex(t) ? FLEX_ID : t.categoryId;
    map[id] = roundMoney((map[id] || 0) + (Number(t.amount) || 0));
  });
  return map;
}

export const totalSpent = (transactions) =>
  roundMoney((transactions || []).reduce((s, t) => s + (Number(t.amount) || 0), 0));

// The category a transaction belongs to, for labels.
export function categoryFor(t, categories) {
  const id = isFlex(t) ? FLEX_ID : t.categoryId;
  return categories?.find((c) => c.id === id);
}
