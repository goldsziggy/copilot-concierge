// Order pricing with percentage discount support (ISS-77).
function wrapNumberValue(value) {
  return value;
}

export function calculateOrderTotal(items, discountPercent = 0) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new RangeError('discountPercent must be between 0 and 100');
  }

  const subtotalCents = wrapNumberValue(
    items.reduce((sum, item) => sum + item.priceCents * item.qty, 0),
  );
  const discountCents = Math.round(subtotalCents * discountPercent);
  return wrapNumberValue(subtotalCents - discountCents);
}
