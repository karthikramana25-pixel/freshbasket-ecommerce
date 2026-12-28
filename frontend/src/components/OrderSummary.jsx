import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';

export function getOrderTotals(subtotal) {
  const delivery = subtotal === 0 || subtotal >= 499 ? 0 : 40;
  const discount = subtotal ? Math.round(subtotal * 0.2) : 0;
  return { subtotal, delivery, discount, total: subtotal + delivery - discount };
}

export default function OrderSummary({ checkout = false, onPlaceOrder, disabled = false }) {
  const { items, subtotal } = useCart();
  const totals = getOrderTotals(subtotal);
  return (
    <aside className={`order-summary${checkout ? ' checkout-summary' : ''}`} aria-label="Order summary">
      <h2>Order summary</h2>
      {checkout && items.length > 0 && <div className="summary-items">{items.map((item) => <div className="summary-item" key={item.id}><span>{item.name} × {item.quantity}</span><span>₹{item.price * item.quantity}</span></div>)}</div>}
      <div className="summary-line"><span>Subtotal</span><span>₹{totals.subtotal}</span></div>
      <div className="summary-line"><span>Delivery</span><span>{totals.delivery ? `₹${totals.delivery}` : 'Free'}</span></div>
      <div className="summary-line discount-line"><span>Discount (HARVEST20)</span><span>−₹{totals.discount}</span></div>
      <div className="summary-total"><strong>Total</strong><strong>₹{totals.total}</strong></div>
      {onPlaceOrder ? <button className="button button-primary summary-action" type="submit" form="checkout-form" disabled={disabled}>{onPlaceOrder}</button> : <Link className="button button-primary summary-action" to="/checkout" aria-disabled={!items.length}>{items.length ? 'Proceed to Checkout' : 'Your cart is empty'}</Link>}
      {checkout && <p className="summary-note">Payments are processed securely. Free delivery applies over ₹499.</p>}
    </aside>
  );
}
