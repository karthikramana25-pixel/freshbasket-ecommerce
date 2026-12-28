export default function QuantityControl({ value, onChange, label = 'Quantity' }) {
  return (
    <div className="quantity-control" role="group" aria-label={label}>
      <button type="button" aria-label="Decrease quantity" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label="Increase quantity" onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}
