import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import OrderSummary from '../components/OrderSummary';
import { useCart } from '../context/CartContext';

const initialForm = { fullName: '', phone: '', address: '', city: 'Chennai', pin: '' };

export default function Checkout() {
  const { items, clearCart } = useCart();
  const [form, setForm] = useState(initialForm);
  const [slot, setSlot] = useState('Tomorrow, 7–9 am');
  const [payment, setPayment] = useState('UPI');
  const [errors, setErrors] = useState({});
  const [placed, setPlaced] = useState(false);
  const navigate = useNavigate();
  function updateField(event) { setForm((current) => ({ ...current, [event.target.name]: event.target.value })); }

  function validate() {
    const nextErrors = {};
    if (!form.fullName.trim()) nextErrors.fullName = 'Enter your full name.';
    const phoneDigits = form.phone.replace(/\D/g, '');
    const phone = phoneDigits.length === 12 && phoneDigits.startsWith('91') ? phoneDigits.slice(2) : phoneDigits;
    if (!/^[6-9]\d{9}$/.test(phone)) nextErrors.phone = 'Enter a valid 10-digit phone number.';
    if (!form.address.trim()) nextErrors.address = 'Enter your delivery address.';
    if (!form.city.trim()) nextErrors.city = 'Enter your city.';
    if (!/^\d{6}$/.test(form.pin.trim())) nextErrors.pin = 'Enter a valid 6-digit PIN code.';
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }
  function submitOrder(event) {
    event.preventDefault();
    if (!validate() || items.length === 0) return;
    setPlaced(true);
    clearCart();
  }

  if (placed) return <main className="checkout-page"><section className="order-confirmation content-width"><div className="confirmation-check">✓</div><p className="eyebrow">Order received</p><h1>Thank you, {form.fullName.split(' ')[0]}!</h1><p>Your order is confirmed for {slot.toLowerCase()}. We’ll send delivery updates to {form.phone}.</p><Link to="/products" className="button button-primary">Continue shopping</Link></section></main>;

  return <main className="checkout-page"><div className="content-width checkout-content">
    <div className="checkout-steps" aria-label="Checkout progress"><span className="active"><b>1</b> Delivery</span><span><b>2</b> Payment</span><span><b>3</b> Review</span></div>
    {items.length ? <div className="checkout-layout">
      <form className="checkout-form" id="checkout-form" onSubmit={submitOrder} noValidate>
        <h1>Delivery address</h1>
        <label className="form-field">Full name<input name="fullName" autoComplete="name" value={form.fullName} onChange={updateField} placeholder="Enter your full name" aria-invalid={Boolean(errors.fullName)} />{errors.fullName && <span className="field-error">{errors.fullName}</span>}</label>
        <label className="form-field">Phone<input name="phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={updateField} placeholder="+91 98xxx xxxxx" aria-invalid={Boolean(errors.phone)} />{errors.phone && <span className="field-error">{errors.phone}</span>}</label>
        <label className="form-field">Address<input name="address" autoComplete="street-address" value={form.address} onChange={updateField} placeholder="House no., street, area" aria-invalid={Boolean(errors.address)} />{errors.address && <span className="field-error">{errors.address}</span>}</label>
        <div className="form-row"><label className="form-field">City<input name="city" autoComplete="address-level2" value={form.city} onChange={updateField} aria-invalid={Boolean(errors.city)} />{errors.city && <span className="field-error">{errors.city}</span>}</label><label className="form-field">PIN code<input name="pin" inputMode="numeric" autoComplete="postal-code" value={form.pin} onChange={updateField} placeholder="600028" aria-invalid={Boolean(errors.pin)} />{errors.pin && <span className="field-error">{errors.pin}</span>}</label></div>
        <fieldset className="choice-fieldset"><legend>Delivery slot</legend><div className="delivery-slots">{['Tomorrow, 7–9 am', 'Tomorrow, 6–8 pm'].map((option) => <button type="button" className={`choice-card${slot === option ? ' selected' : ''}`} onClick={() => setSlot(option)} aria-pressed={slot === option} key={option}>{option}</button>)}</div></fieldset>
        <fieldset className="choice-fieldset"><legend>Payment method</legend><div className="payment-options">{['UPI', 'Card', 'Cash on delivery'].map((option) => <button type="button" className={`choice-card${payment === option ? ' selected' : ''}`} onClick={() => setPayment(option)} aria-pressed={payment === option} key={option}>{option}</button>)}</div></fieldset>
      </form>
      <OrderSummary checkout onPlaceOrder="Place Order" />
    </div> : <div className="empty-cart checkout-empty"><h1>Your cart is empty</h1><p>Add a few fresh favourites before checking out.</p><Link className="button button-primary" to="/products">Browse products</Link></div>}
    <button className="checkout-back" type="button" onClick={() => navigate('/cart')}>← Back to cart</button>
  </div></main>;
}
