// Base pricing module before percentage discount support.
export function calculateOrderTotal(items) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
}
