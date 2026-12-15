// Picks a category for a payment from a bank (Plaid) or Apple Pay. Shared by the app and the
// Cloud Functions, so it has no imports.
//
// A payment is filed on its own only when the answer is clear:
//   1. the person chose a category for this shop before ("Always use this"), or
//   2. exactly one category fits best: its name is in the shop's name ("Coffee" ↔ "Corner Coffee"),
//      or it matches the bank's own category for the payment (Plaid's "FOOD_AND_DRINK_GROCERIES"
//      fits a "Groceries" category better than a "Food" one).
// Otherwise the app asks, and the best guesses come first.

const STOP = new Set(['and', 'the', 'other', 'for', 'of', 'to', 'in', 'on', 'at', 'with', 'non']);

// Extra words for Plaid's detailed categories whose own names don't say it the way people do.
const SYNONYMS = {
  FOOD_AND_DRINK_GROCERIES: ['grocery', 'groceries', 'supermarket'],
  FOOD_AND_DRINK_COFFEE: ['coffee', 'cafe'],
  FOOD_AND_DRINK_RESTAURANT: ['restaurant', 'restaurants', 'dining', 'eating', 'takeout', 'meals'],
  FOOD_AND_DRINK_FAST_FOOD: ['restaurant', 'restaurants', 'dining', 'eating', 'takeout', 'meals'],
  FOOD_AND_DRINK_BEER_WINE_AND_LIQUOR: ['drinks', 'alcohol', 'bar', 'bars'],
  TRANSPORTATION_GAS: ['gas', 'fuel', 'petrol', 'car'],
  TRANSPORTATION_PUBLIC_TRANSIT: ['transit', 'bus', 'train', 'commute', 'transport'],
  TRANSPORTATION_TAXIS_AND_RIDE_SHARES: ['taxi', 'rides', 'uber', 'transport'],
  TRANSPORTATION_PARKING: ['parking', 'car'],
  RENT_AND_UTILITIES_RENT: ['rent', 'housing', 'home'],
  RENT_AND_UTILITIES_GAS_AND_ELECTRICITY: ['utilities', 'bills', 'electric', 'electricity', 'power'],
  RENT_AND_UTILITIES_INTERNET_AND_CABLE: ['utilities', 'bills', 'internet', 'wifi'],
  RENT_AND_UTILITIES_TELEPHONE: ['utilities', 'bills', 'phone', 'mobile'],
  RENT_AND_UTILITIES_WATER: ['utilities', 'bills', 'water'],
  GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES: ['clothes', 'clothing', 'shopping'],
  GENERAL_MERCHANDISE_ONLINE_MARKETPLACES: ['shopping', 'online'],
  GENERAL_MERCHANDISE_PET_SUPPLIES: ['pet', 'pets'],
  ENTERTAINMENT_TV_AND_MOVIES: ['movies', 'streaming', 'subscriptions', 'fun'],
  ENTERTAINMENT_MUSIC_AND_AUDIO: ['music', 'subscriptions', 'fun'],
  ENTERTAINMENT_VIDEO_GAMES: ['games', 'gaming', 'fun'],
  MEDICAL_PHARMACIES_AND_SUPPLEMENTS: ['pharmacy', 'health', 'medicine'],
  PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS: ['gym', 'fitness', 'sport'],
  PERSONAL_CARE_HAIR_AND_BEAUTY: ['beauty', 'hair'],
  TRAVEL_FLIGHTS: ['travel', 'flights', 'trips'],
  TRAVEL_LODGING: ['travel', 'hotel', 'hotels', 'trips'],
};

// "Café Nero #12" → "cafe nero 12"
export function merchantKey(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 60);
}

const words = (text) => merchantKey(text).split(' ').filter((w) => w.length > 2 && !STOP.has(w));

// "groceries" ~ "grocery", "restaurants" ~ "restaurant"; short words must match exactly.
function alike(a, b) {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 4) return false;
  const k = Math.min(n, 5);
  return a.slice(0, k) === b.slice(0, k) && Math.abs(a.length - b.length) <= 3;
}

// Plaid's category as words: the specific part counts more than the broad one.
export function categoryHints(pfc) {
  if (!pfc?.detailed) return { strong: [], weak: [] };
  const primary = String(pfc.primary || '');
  const detailed = String(pfc.detailed);
  const specific = detailed.startsWith(primary + '_') ? detailed.slice(primary.length + 1) : detailed;
  return {
    strong: [...words(specific.replace(/_/g, ' ')), ...(SYNONYMS[detailed] || [])],
    weak: words(primary.replace(/_/g, ' ')),
  };
}

// categories: [{ id, name, description? }] (Flex included as { id: 'flex', name: 'Flex' } if wanted)
// memory: { [merchantKey]: categoryId } for this group
// → { categoryId } when clear, or { categoryId: null, suggestions: [ids, best first] }
export function matchCategory({ merchant, pfc, categories, memory = {} }) {
  const key = merchantKey(merchant);
  const known = key && memory[key];
  if (known && categories.some((c) => c.id === known)) return { categoryId: known, suggestions: [] };

  const hints = categoryHints(pfc);
  const shop = words(merchant);
  const scored = [];
  for (const c of categories) {
    if (c.id === 'flex') continue;
    const name = merchantKey(c.name);
    if (!name) continue;
    const nameWords = words(c.name);
    const descWords = words(c.description);
    let score = 0;
    // The category's name is in the shop's name, or the other way round.
    if (key && name.length > 2 && (` ${key} `.includes(` ${name} `) || (key.length > 3 && ` ${name} `.includes(` ${key} `)))) score += 6;
    else if (nameWords.some((w) => shop.some((s) => alike(w, s)))) score += 4;
    if (nameWords.some((w) => hints.strong.some((h) => alike(w, h)))) score += 3;
    else if (descWords.some((w) => hints.strong.some((h) => alike(w, h)))) score += 2;
    if (nameWords.some((w) => hints.weak.some((h) => alike(w, h)))) score += 1;
    if (score) scored.push({ id: c.id, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  if (best && (!next || best.score > next.score) && best.score >= 3) return { categoryId: best.id, suggestions: [] };
  return { categoryId: null, suggestions: scored.slice(0, 3).map((s) => s.id) };
}
