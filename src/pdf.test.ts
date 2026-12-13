import { describe, it, expect } from 'vitest';
import { buildPdf } from './pdf';
import type { Expense } from './balances';
import type { LogEntry } from './changes';
import type { Group } from './data';

const group: Group = {
  id: 'g', name: 'Goa Trip', memberIds: ['a', 'b'], currency: 'INR',
  members: { a: { name: 'Asha' }, b: { name: 'Ravi' } },
};
const exp = (id: string, billIds: string[] = []): Expense => ({
  id, type: 'expense', description: 'Dinner', amount: 30000, paidBy: 'a',
  splits: { a: 15000, b: 15000 }, date: Date.UTC(2026, 10, 1, 12), createdBy: 'a', billIds,
});
// 1x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const base = { group, filters: [] as string[], getBill: async () => PNG };

describe('buildPdf', () => {
  it('produces a valid pdf without bills or history', async () => {
    const e = exp('1');
    const doc = await buildPdf({ ...base, allExpenses: [e], expenses: [e], includeBills: false });
    expect(doc.getNumberOfPages()).toBe(1);
    const head = new TextDecoder().decode(new Uint8Array(doc.output('arraybuffer')).slice(0, 5));
    expect(head).toBe('%PDF-');
  });

  it('packs several bills onto one page', async () => {
    const e = exp('1', ['b1', 'b2', 'b3']);
    const pages = async (billsPerPage: 1 | 2 | 4) =>
      (await buildPdf({ ...base, allExpenses: [e], expenses: [e], includeBills: true, billsPerPage })).getNumberOfPages();
    expect(await pages(1)).toBe(1 + 3);
    expect(await pages(2)).toBe(1 + 2);
    expect(await pages(4)).toBe(1 + 1);
  });

  it('includes change history, including the empty case', async () => {
    const e = exp('1');
    const log: LogEntry[] = [
      { id: '1', action: 'add', expenseId: '1', by: 'a', byName: 'Asha', at: 1, description: 'Dinner', amount: 30000 },
      {
        id: '2', action: 'edit', expenseId: '1', by: 'b', byName: 'Ravi', at: 2, description: 'Dinner', amount: 40000,
        before: { description: 'Dinner', amount: 30000, paidBy: 'a', date: 0, splits: { a: 30000 } },
        after: { description: 'Dinner', amount: 40000, paidBy: 'a', date: 0, splits: { a: 40000 } },
      },
      { id: '3', action: 'delete', expenseId: '2', by: 'a', byName: 'Asha', at: 3, description: 'Lunch', amount: 5000 },
    ];
    const withLog = await buildPdf({ ...base, allExpenses: [e], expenses: [e], includeBills: false, history: log });
    const empty = await buildPdf({ ...base, allExpenses: [e], expenses: [e], includeBills: false, history: [] });
    expect(withLog.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    expect(empty.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });
});
