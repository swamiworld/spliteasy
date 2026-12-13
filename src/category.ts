import type { IconName } from './Icon';

export interface Category { icon: IconName; color: string }

// Guessed from words in the description: the keyword that comes first wins ("Dinner at hotel" is food, "Hotel dinner" a stay).
const RULES: [RegExp, Category][] = [
  [/\b(petrol|diesel|fuel|cng|gas station|toll|fastag|parking)\b/, { icon: 'fuel', color: '#dc2626' }],
  [/\b(flight|plane|airport|airline|indigo|vistara|air india|visa)\b/, { icon: 'plane', color: '#2563eb' }],
  [/\b(cab|taxi|uber|ola|rapido|auto|car|bike|scooty|rental|bus|train|metro|irctc|ferry|ride)\b/, { icon: 'car', color: '#7c3aed' }],
  [/\b(hotel|stay|room|resort|hostel|airbnb|oyo|homestay|villa|lodge)\b/, { icon: 'bed', color: '#db2777' }],
  [/\b(rent|maintenance|deposit|society|house|flat|pg)\b/, { icon: 'home', color: '#0d9488' }],
  [/\b(electricity|power|wifi|internet|broadband|recharge|mobile|phone|water bill|water can|gas|cylinder|dth|ott|netflix|prime|subscription)\b/, { icon: 'bolt', color: '#ca8a04' }],
  [/\b(chai|tea|coffee|starbucks|ccd|juice|drinks?|beer|bar|pub|wine|lassi)\b/, { icon: 'coffee', color: '#b45309' }],
  [/\b(food|lunch|dinner|breakfast|brunch|snacks?|meal|restaurant|cafe|dhaba|biryani|pizza|burger|dosa|idli|thali|swiggy|zomato|zepto|treat|party|cake|ice ?cream|sweets?)\b/, { icon: 'food', color: '#ea580c' }],
  [/\b(grocer(y|ies)|vegetables?|veggies|fruits?|milk|dmart|bigbasket|blinkit|instamart|kirana|supermarket|shopping|clothes|amazon|flipkart|myntra|mall)\b/, { icon: 'cart', color: '#16a34a' }],
  [/\b(movie|movies|cinema|pvr|inox|show|concert|tickets?|game|games|bowling|park|entry|museum|trek|adventure|activity|activities|outing)\b/, { icon: 'ticket', color: '#9333ea' }],
  [/\b(gift|gifts|birthday|wedding|anniversary|donation|pooja|puja|temple)\b/, { icon: 'gift', color: '#e11d48' }],
];

// Anything else still gets a colour of its own, the same one every time for the same description.
const SPARE = ['#0891b2', '#4f46e5', '#c026d3', '#65a30d', '#d97706', '#0284c7', '#be123c'];

export const PAYMENT: Category = { icon: 'swap', color: '#15803d' };

export function categorize(description: string): Category {
  const d = description.toLowerCase();
  let best: Category | null = null, at = Infinity;
  for (const [re, c] of RULES) {
    const i = d.search(re);
    if (i >= 0 && i < at) { best = c; at = i; }
  }
  if (best) return best;
  let h = 0;
  for (const ch of d) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { icon: 'receipt', color: SPARE[h % SPARE.length] };
}
