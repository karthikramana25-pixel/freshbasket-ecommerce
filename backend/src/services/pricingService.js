const DELIVERY_FEE_MINOR = 4_000;
const FREE_DELIVERY_THRESHOLD_MINOR = 49_900;

function toMinorUnits(amount) {
  return Math.round(Number(amount) * 100);
}

function fromMinorUnits(amount) {
  return (amount / 100).toFixed(2);
}

export function calculateOrderTotals(items, discountPercent = 0) {
  const subtotalMinor = items.reduce((sum, item) => sum + toMinorUnits(item.unitPrice) * item.quantity, 0);
  const deliveryMinor = subtotalMinor === 0 || subtotalMinor >= FREE_DELIVERY_THRESHOLD_MINOR ? 0 : DELIVERY_FEE_MINOR;
  const discountBasisPoints = Math.round(Number(discountPercent) * 100);
  const discountMinor = Math.round((subtotalMinor * discountBasisPoints) / 10_000);
  return {
    subtotal: fromMinorUnits(subtotalMinor),
    deliveryFee: fromMinorUnits(deliveryMinor),
    discountAmount: fromMinorUnits(discountMinor),
    total: fromMinorUnits(Math.max(0, subtotalMinor + deliveryMinor - discountMinor)),
  };
}

export function calculateLineTotal(unitPrice, quantity) {
  return fromMinorUnits(toMinorUnits(unitPrice) * quantity);
}
