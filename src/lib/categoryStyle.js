// Icons and colors a category can use. Colors are stored by key and resolve per theme with
// light-dark(), which follows the color-scheme set on <html>.

export const CATEGORY_ICONS = [
  ['tag', 'Tag'],
  ['cart', 'Groceries'],
  ['food', 'Eating out'],
  ['coffee', 'Coffee'],
  ['drink', 'Drinks'],
  ['home', 'Home'],
  ['bolt', 'Utilities'],
  ['receipt', 'Bills'],
  ['wifi', 'Internet'],
  ['phone', 'Phone'],
  ['car', 'Car'],
  ['fuel', 'Fuel'],
  ['bus', 'Transport'],
  ['plane', 'Travel'],
  ['health', 'Health'],
  ['dumbbell', 'Fitness'],
  ['shirt', 'Clothes'],
  ['gift', 'Gifts'],
  ['heart', 'Personal'],
  ['paw', 'Pets'],
  ['book', 'Books'],
  ['school', 'Education'],
  ['game', 'Games'],
  ['music', 'Music'],
  ['film', 'Movies'],
  ['leaf', 'Garden'],
  ['wallet', 'Other'],
];

// [key, name, strong (light), strong (dark), soft (light), soft (dark)]
const PALETTE = [
  ['blue', 'Blue', '#1a66e0', '#7fb0ff', '#e7effd', '#16284a'],
  ['sky', 'Sky', '#0284c7', '#67c6f5', '#e3f4fc', '#0f2c3d'],
  ['teal', 'Teal', '#0f8a7e', '#5fd4c4', '#e0f5f2', '#0f312e'],
  ['green', 'Green', '#2f8a3a', '#7fd68a', '#e6f5e8', '#173320'],
  ['amber', 'Amber', '#b7791f', '#f3c26b', '#fbf1dd', '#3a2c12'],
  ['orange', 'Orange', '#d4561e', '#ff9e6b', '#fdeadf', '#3d2014'],
  ['red', 'Red', '#c93a3a', '#ff8a8a', '#fbe5e5', '#3d1a1c'],
  ['pink', 'Pink', '#c2357a', '#f58cc0', '#fbe4ef', '#3b1a2c'],
  ['purple', 'Purple', '#7442c8', '#b99bff', '#efe7fb', '#2a1f45'],
  ['slate', 'Slate', '#52607a', '#a8b3c7', '#eceff4', '#232a36'],
];

export const COLORS = PALETTE.map(([key, name, strong, strongDark, soft, softDark]) => ({
  key,
  name,
  strong: `light-dark(${strong}, ${strongDark})`,
  soft: `light-dark(${soft}, ${softDark})`,
}));

const byKey = Object.fromEntries(COLORS.map((c) => [c.key, c]));
export const colorOf = (key) => byKey[key] || null;

export const DEFAULT_ICON = 'tag';
export const DEFAULT_ICON_COLOR = 'blue';

// CSS custom properties for a category: --cat (icon color), --cat-soft (icon tile),
// --card (the card's background, or the plain surface when no color is chosen).
export function categoryVars(cat) {
  const icon = colorOf(cat?.iconColor) || byKey[DEFAULT_ICON_COLOR];
  const card = colorOf(cat?.color);
  return {
    '--cat': icon.strong,
    '--cat-soft': icon.soft,
    '--card': card ? card.soft : 'var(--surface)',
    '--card-line': card ? `color-mix(in srgb, ${card.strong} 22%, transparent)` : 'var(--line)',
  };
}

// A starting icon guessed from the name, so new categories don't all look the same.
const GUESSES = [
  [/grocer|food shop|supermarket|market/i, 'cart', 'green'],
  [/eat|restaurant|dining|takeout|take-out|lunch|dinner/i, 'food', 'orange'],
  [/coffee|cafe|café/i, 'coffee', 'amber'],
  [/drink|bar|beer|wine/i, 'drink', 'purple'],
  [/rent|home|house|mortgage/i, 'home', 'blue'],
  [/electric|water|utilit|power|gas bill/i, 'bolt', 'amber'],
  [/bill|subscri/i, 'receipt', 'slate'],
  [/internet|wifi/i, 'wifi', 'sky'],
  [/phone|mobile/i, 'phone', 'sky'],
  [/car|parking/i, 'car', 'slate'],
  [/fuel|gas|petrol/i, 'fuel', 'red'],
  [/transport|bus|train|commute|taxi|uber/i, 'bus', 'teal'],
  [/travel|trip|holiday|vacation|flight/i, 'plane', 'sky'],
  [/health|doctor|medic|pharm/i, 'health', 'red'],
  [/gym|fitness|sport/i, 'dumbbell', 'teal'],
  [/cloth|shop/i, 'shirt', 'pink'],
  [/gift|present/i, 'gift', 'pink'],
  [/pet|dog|cat\b/i, 'paw', 'amber'],
  [/book/i, 'book', 'purple'],
  [/school|tuition|educat|course/i, 'school', 'blue'],
  [/game/i, 'game', 'purple'],
  [/music|concert/i, 'music', 'pink'],
  [/movie|film|cinema|stream/i, 'film', 'red'],
  [/garden|plant/i, 'leaf', 'green'],
];

export function guessStyle(name) {
  const hit = GUESSES.find(([re]) => re.test(name || ''));
  return hit ? { icon: hit[1], iconColor: hit[2] } : null;
}
