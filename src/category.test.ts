import { describe, it, expect } from 'vitest';
import { categorize } from './category';

const icon = (d: string) => categorize(d).icon;

describe('categorize', () => {
  it('spots common kinds of expense', () => {
    expect(icon('Dinner at Toit')).toBe('food');
    expect(icon('Uber to airport')).toBe('car');
    expect(icon('Petrol')).toBe('fuel');
    expect(icon('IndiGo flight tickets')).toBe('plane');
    expect(icon('Groceries - DMart')).toBe('cart');
    expect(icon('Electricity bill')).toBe('bolt');
    expect(icon('Chai and samosa')).toBe('coffee');
    expect(icon('Water sports tickets')).toBe('ticket');
    expect(icon('Water bill')).toBe('bolt');
  });
  it('goes by the keyword that comes first', () => {
    expect(icon('Dinner at hotel')).toBe('food');
    expect(icon('Hotel booking incl. breakfast')).toBe('bed');
  });
  it('gives unknown descriptions a steady colour of their own', () => {
    expect(icon('Misc')).toBe('receipt');
    expect(categorize('Misc').color).toBe(categorize('MISC').color);
  });
});
