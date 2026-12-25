import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateOrderTotal } from '../src/pricing.mjs';

test('calculateOrderTotal sums items and handles empty cart', () => {
  assert.equal(calculateOrderTotal([]), 0);
  assert.equal(calculateOrderTotal([{ priceCents: 1500, qty: 2 }]), 3000);
});
