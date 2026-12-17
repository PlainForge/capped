// Picks a category for a payment from a bank (Plaid) or Apple Pay. Shared by the app and the
// Cloud Functions, so it has no imports.
//
// A payment goes to a category only when the answer is clear:
//   1. the person moved this shop's payments there before ("Always put … there"), or
//   2. an item in a list category (subscriptions, bills) is named in the shop's name
//      ("Netflix" ↔ "NETFLIX.COM"); if two items fit, the one at this exact price wins, or
//   3. exactly one category fits best: its name is in the shop's name ("Coffee" ↔ "Corner Coffee"),
//      or it matches the bank's own category for the payment (Plaid's "FOOD_AND_DRINK_GROCERIES"
//      fits a "Groceries" category better than a "Food" one).
// Otherwise categoryId is null and the payment goes to Flex (the callers decide that).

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

// The item of a list category named in the shop's name, if exactly one fits.
function matchItem(key, amount, categories) {
  if (!key) return null;
  const flat = key.replace(/ /g, '');
  const hits = [];
  for (const c of categories) {
    if (!c.itemized) continue;
    for (const item of c.items || []) {
      const name = merchantKey(item.name);
      if (name.length < 3) continue;
      const named =
        ` ${key} `.includes(` ${name} `) ||
        (name.length > 4 && flat.includes(name.replace(/ /g, ''))) ||
        (key.length > 3 && ` ${name} `.includes(` ${key} `));
      if (named) hits.push({ c, item, exact: amount != null && Math.abs(Number(item.amount) - Number(amount)) < 0.005 });
    }
  }
  const exact = hits.filter((h) => h.exact);
  const pick = exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : null;
  if (pick) return { categoryId: pick.c.id, itemId: pick.item.id, itemName: pick.item.name };
  // Several items, all in one category: that category, without an item.
  if (hits.length && hits.every((h) => h.c.id === hits[0].c.id)) return { categoryId: hits[0].c.id };
  return null;
}

// categories: [{ id, name, description?, itemized?, items? }]
// memory: { [merchantKey]: categoryId or { c: categoryId, i: itemId } } for this group
// → { categoryId, itemId?, itemName?, suggestions } — categoryId null when it isn't clear
export function matchCategory({ merchant, pfc, categories, memory = {}, amount }) {
  const key = merchantKey(merchant);
  const known = key && memory[key];
  if (known) {
    const cid = typeof known === 'string' ? known : known.c;
    const cat = categories.find((c) => c.id === cid) || (cid === 'flex' ? { id: 'flex' } : null);
    if (cat) {
      const item = typeof known === 'object' && known.i ? (cat.items || []).find((it) => it.id === known.i) : null;
      return { categoryId: cat.id, ...(item ? { itemId: item.id, itemName: item.name } : {}), suggestions: [] };
    }
  }

  const item = matchItem(key, amount, categories);
  if (item) return { ...item, suggestions: [] };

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
