import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CURRENCIES, equalSplit, fmt, parseMoney } from './money';
import { fromDateTime, fmtWhen, hasTime, toTimeStr } from './dates';
import { netBalances, simplify, memberStats, totalSpent, Expense } from './balances';

describe('money', () => {
  it('parses', () => {
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney('100')).toBe(10000);
    expect(parseMoney('1.234')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });
  it('splits equally with remainder', () => {
    const s = equalSplit(100, ['a', 'b', 'c']);
    expect(Object.values(s).reduce((x, y) => x + y, 0)).toBe(100);
    expect(s).toEqual({ a: 34, b: 33, c: 33 });
  });
});

describe('balances', () => {
  const e = (paidBy: string, amount: number, splits: Record<string, number>, type: Expense['type'] = 'expense'): Expense =>
    ({ id: Math.random() + '', type, description: '', amount, paidBy, splits, date: 0, createdBy: paidBy });

  it('nets to zero and simplifies chain', () => {
    // A paid 300 for A,B,C ; B paid 300 for A,B,C
    const ex = [e('A', 300, { A: 100, B: 100, C: 100 }), e('B', 300, { A: 100, B: 100, C: 100 })];
    const net = netBalances(ex, ['A', 'B', 'C']);
    expect(net).toEqual({ A: 100, B: 100, C: -200 });
    const t = simplify(net);
    expect(t.reduce((s, x) => s + x.amount, 0)).toBe(200);
    expect(t.every((x) => x.from === 'C')).toBe(true);
  });
  it('settlement clears debt', () => {
    const ex = [e('A', 200, { A: 100, B: 100 }), e('B', 100, { A: 100 }, 'settlement')];
    expect(simplify(netBalances(ex, ['A', 'B']))).toEqual([]);
  });
});

describe('member stats', () => {
  const e = (type: Expense['type'], paidBy: string, amount: number, splits: Record<string, number>): Expense =>
    ({ id: Math.random() + '', type, description: '', amount, paidBy, splits, date: 0, createdBy: paidBy });

  it('counts spent and share, ignoring settlements', () => {
    const ex = [
      e('expense', 'A', 300, { A: 100, B: 100, C: 100 }),
      e('expense', 'B', 100, { A: 50, B: 50 }),
      e('settlement', 'C', 100, { A: 100 }),
    ];
    expect(memberStats(ex, ['A', 'B', 'C'])).toEqual({
      A: { spent: 300, share: 150 },
      B: { spent: 100, share: 150 },
      C: { spent: 0, share: 100 },
    });
    expect(totalSpent(ex)).toBe(400);
  });
});

describe('currencies and times', () => {
  it('formats in the group currency', () => {
    expect(fmt(12345678)).toBe('₹1,23,456.78');
    expect(fmt(12345678, 'USD')).toBe('$123,456.78');
    expect(fmt(-500, 'EUR')).toBe('-€5.00');
    expect(fmt(100, 'XYZ')).toBe('₹1.00');
  });
  it('notification symbols match the app', () => {
    const src = readFileSync('functions/index.js', 'utf8');
    const m = src.match(/const SYMBOLS = (\{[^}]*\})/);
    const fromFn = Function(`return ${m![1]}`)();
    expect(fromFn).toEqual(Object.fromEntries(Object.entries(CURRENCIES).map(([k, v]) => [k, v.sym])));
  });
  it('keeps times, and hides the made-up noon of older entries', () => {
    const d = fromDateTime('2026-12-20', '09:05');
    expect(toTimeStr(d)).toBe('09:05');
    expect(hasTime({ date: d, createdAt: d })).toBe(true);
    const old = fromDateTime('2026-11-01', '');
    expect(hasTime({ date: old, createdAt: old })).toBe(false);
    expect(fmtWhen({ date: old, createdAt: old })).not.toMatch(/pm|am/);
    expect(hasTime({ date: fromDateTime('2026-12-20', '12:00'), createdAt: d })).toBe(true);
  });
});
