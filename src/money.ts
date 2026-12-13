/** Currencies a group can use: all have 2 decimal places, so amounts stay in hundredths. */
export const CURRENCIES = {
  INR: { sym: '₹', name: 'Indian rupee' },
  USD: { sym: '$', name: 'US dollar' },
  EUR: { sym: '€', name: 'Euro' },
  GBP: { sym: '£', name: 'British pound' },
  AED: { sym: 'AED ', name: 'UAE dirham' },
  SAR: { sym: 'SAR ', name: 'Saudi riyal' },
  QAR: { sym: 'QAR ', name: 'Qatari riyal' },
  SGD: { sym: 'S$', name: 'Singapore dollar' },
  MYR: { sym: 'RM', name: 'Malaysian ringgit' },
  THB: { sym: '฿', name: 'Thai baht' },
  AUD: { sym: 'A$', name: 'Australian dollar' },
  NZD: { sym: 'NZ$', name: 'New Zealand dollar' },
  CAD: { sym: 'C$', name: 'Canadian dollar' },
  HKD: { sym: 'HK$', name: 'Hong Kong dollar' },
  CHF: { sym: 'CHF ', name: 'Swiss franc' },
  ZAR: { sym: 'R', name: 'South African rand' },
  LKR: { sym: 'Rs ', name: 'Sri Lankan rupee' },
  NPR: { sym: 'Rs ', name: 'Nepalese rupee' },
  BDT: { sym: '৳', name: 'Bangladeshi taka' },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const DEFAULT_CURRENCY: Currency = 'INR';
export const isCurrency = (c: unknown): c is Currency => typeof c === 'string' && c in CURRENCIES;
export const curOf = (c: unknown): Currency => (isCurrency(c) ? c : DEFAULT_CURRENCY);
export const symbolOf = (c?: string) => CURRENCIES[curOf(c)].sym;

/** "12.5" -> 1250 (integer minor units). Returns null if invalid. */
export function parseMoney(s: string): number | null {
  const t = s.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

/** 123456 -> "₹1,234.56" (Indian digit grouping for rupees, 1,234,567.00 for others). */
export function fmt(minor: number, cur?: string): string {
  const c = curOf(cur);
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100).toLocaleString(c === 'INR' ? 'en-IN' : 'en-US');
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${CURRENCIES[c].sym}${whole}.${frac}`;
}

/** Same as fmt, with the currency code instead of the symbol ("INR 1,234.56"), for PDFs and plain text. */
export const fmtCode = (minor: number, cur?: string) =>
  fmt(minor, cur).replace(CURRENCIES[curOf(cur)].sym, `${curOf(cur)} `);

/** Split `amount` equally among uids; leftover minor units go to the first people. */
export function equalSplit(amount: number, uids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (uids.length === 0) return out;
  const base = Math.floor(amount / uids.length);
  let rem = amount - base * uids.length;
  for (const u of uids) {
    out[u] = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
  }
  return out;
}
