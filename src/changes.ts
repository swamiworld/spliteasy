import type { Expense } from './balances';
import { fmt } from './money';
import { fmtWhen } from './dates';

export type Snap = Pick<Expense, 'description' | 'amount' | 'paidBy' | 'date' | 'splits'> & {
  billIds?: string[];
  // Kept so a deleted expense can be restored exactly. Entries before Dec 2026 lack these.
  type?: Expense['type']; createdBy?: string; createdAt?: number;
};

export const snap = (e: Snap): Snap => ({
  description: e.description, amount: e.amount, paidBy: e.paidBy, date: e.date, splits: { ...e.splits },
  billIds: [...(e.billIds ?? [])],
  ...(e.type ? { type: e.type } : {}), ...(e.createdBy ? { createdBy: e.createdBy } : {}),
  ...(e.createdAt ? { createdAt: e.createdAt } : {}),
});

/** Same amount, payer, description, date and split (bills and bookkeeping fields ignored). */
export const sameSnap = (a: Snap, b: Snap) =>
  a.amount === b.amount && a.paidBy === b.paidBy && a.description === b.description
  && a.date === b.date && splitKey(a.splits) === splitKey(b.splits);

export interface LogEntry {
  id: string;
  action: 'add' | 'edit' | 'delete' | 'restore';
  expenseId: string;
  by: string;
  byName: string;
  at: number;
  description: string;
  amount: number;
  before?: Snap;
  after?: Snap;
  /** What an edit changed, for filtering: 'amount' and/or 'split'. Older entries lack it. */
  kinds?: LogKind[];
  /** Set on an edit that put an expense back to how it was before an earlier edit (that entry's id). */
  revertOf?: string;
  /** Set on a restore: the delete entry it undid. */
  restoreOf?: string;
}

export type LogKind = 'amount' | 'split';

const splitKey = (s: Record<string, number>) =>
  JSON.stringify(Object.entries(s).sort(([a], [b]) => a.localeCompare(b)));

/** Which money-related things an edit changed. */
export function kindsOf(before: Snap, after: Snap): LogKind[] {
  const k: LogKind[] = [];
  if (before.amount !== after.amount) k.push('amount');
  if (splitKey(before.splits) !== splitKey(after.splits)) k.push('split');
  return k;
}

/** Per person: “Asha ₹150.00 → ₹200.00”, “Ravi added (₹100.00)”, “Meena removed”. */
function splitDiff(before: Record<string, number>, after: Record<string, number>, name: (uid: string) => string, cur?: string): string {
  const people = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const parts = people.flatMap((u) => {
    const b = before[u], a = after[u];
    if (b === a) return [];
    if (b === undefined) return [`${name(u)} added (${fmt(a, cur)})`];
    if (a === undefined) return [`${name(u)} removed`];
    return [`${name(u)} ${fmt(b, cur)} → ${fmt(a, cur)}`];
  });
  return `split: ${parts.join(', ')}`;
}

/** Human-readable list of what changed between two versions of an expense. */
export function diff(before: Snap, after: Snap, name: (uid: string) => string, cur?: string): string[] {
  const out: string[] = [];
  if (before.description !== after.description) out.push(`description “${before.description}” → “${after.description}”`);
  if (before.amount !== after.amount) out.push(`amount ${fmt(before.amount, cur)} → ${fmt(after.amount, cur)}`);
  if (before.paidBy !== after.paidBy) out.push(`paid by ${name(before.paidBy)} → ${name(after.paidBy)}`);
  if (before.date !== after.date) out.push(`date ${fmtWhen(before)} → ${fmtWhen(after)}`);
  if (splitKey(before.splits) !== splitKey(after.splits)) out.push(splitDiff(before.splits, after.splits, name, cur));
  const bills = (s: Snap) => s.billIds ?? [];
  if (bills(before).join() !== bills(after).join()) out.push(`bills ${bills(before).length} → ${bills(after).length}`);
  return out;
}

export function describe(l: LogEntry, name: (uid: string) => string, cur?: string): string {
  const who = l.byName || 'Someone';
  if (l.action === 'add') return `${who} added “${l.description}” ${fmt(l.amount, cur)}`;
  if (l.action === 'delete') return `${who} deleted “${l.description}” (${fmt(l.amount, cur)})`;
  if (l.action === 'restore') return `${who} restored “${l.description}” ${fmt(l.amount, cur)}`;
  const changes = l.before && l.after ? diff(l.before, l.after, name, cur) : [];
  return `${who} ${l.revertOf ? 'undid an edit to' : 'edited'} “${l.description}”${changes.length ? ': ' + changes.join('; ') : ''}`;
}
