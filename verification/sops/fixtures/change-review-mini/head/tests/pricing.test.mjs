import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOrderTotal } from '../src/pricing.mjs';

test('calculateOrderTotal sums items, handles empty cart and rejects invalid percentages', () => {
  assert.equal(calculateOrderTotal([]), 0);
  assert.equal(calculateOrderTotal([{ priceCents: 1500, qty: 2 }], 0), 3000);
  assert.throws(() => calculateOrderTotal([{ priceCents: 1500, qty: 1 }], 150), RangeError);
});
