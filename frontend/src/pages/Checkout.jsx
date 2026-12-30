import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import OrderSummary from '../components/OrderSummary';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

const initialForm = { fullName: '', phone: '', address: '', city: 'Chennai', pin: '' };
const PENDING_ORDER_KEY = 'freshbasket.pendingRazorpayOrder';
const ORDER_IDEMPOTENCY_KEY = 'freshbasket.orderIdempotencyKey';
let razorpaySdkPromise;

function newIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `checkout-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

async function apiPost(path, body, csrfToken, headers = {}) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken, ...headers },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error?.message || 'The request could not be completed. Please try again.');
    error.status = response.status;
    error.code = payload?.error?.code;
    throw error;
  }
  return payload.data;
}

function loadRazorpaySdk() {
  if (window.Razorpay) return Promise.resolve();
  if (!razorpaySdkPromise) {
    razorpaySdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => window.Razorpay ? resolve() : reject(new Error('Razorpay Checkout did not load.'));
      script.onerror = () => reject(new Error('Could not load Razorpay Checkout. Check your connection and retry.'));
      document.head.appendChild(script);
    });
  }
  return razorpaySdkPromise;
}

async function getPaymentStatus(orderId) {
  const response = await fetch(`/api/payments/orders/${orderId}/status`, { credentials: 'include', cache: 'no-store' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error?.message || 'Could not check payment status.');
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

export default function Checkout() {
  const { items, clearCart } = useCart();
  const { user, getCsrfToken } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [slot, setSlot] = useState('Tomorrow, 7–9 am');
  const [payment, setPayment] = useState('cash_on_delivery');
  const [errors, setErrors] = useState({});
  const [confirmation, setConfirmation] = useState(null);
  const [pendingOrderId, setPendingOrderId] = useState(() => sessionStorage.getItem(PENDING_ORDER_KEY) || '');
  const [paymentMessage, setPaymentMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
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

  function completeOrder(order, paymentStatus) {
    sessionStorage.removeItem(PENDING_ORDER_KEY);
    setPendingOrderId('');
    setConfirmation({ order, paymentStatus });
    clearCart();
  }

  useEffect(() => {
    if (!pendingOrderId) return undefined;
    let active = true;
    getPaymentStatus(pendingOrderId).then((status) => {
      if (!active) return;
      if (status.paymentStatus === 'paid') {
        completeOrder({ id: status.orderId, totals: { total: status.total } }, 'paid');
      } else if (status.paymentStatus === 'refund_pending' || status.paymentStatus === 'refunded') {
        setPaymentMessage('This payment is being refunded. Contact support if you need help.');
      } else if (status.orderStatus === 'cancelled') {
        sessionStorage.removeItem(PENDING_ORDER_KEY);
        setPendingOrderId('');
        setPaymentMessage('The payment reservation expired. Review your cart and place a new order.');
      }
    }).catch((error) => {
      if (active) {
        if (error.status === 404) {
          sessionStorage.removeItem(PENDING_ORDER_KEY);
          setPendingOrderId('');
          setPaymentMessage('This checkout session no longer owns the pending order. Start a new checkout.');
        } else {
          setPaymentMessage('Could not restore the pending payment status. Retry shortly.');
        }
      }
    });
    return () => { active = false; };
  }, [pendingOrderId]);

  async function launchRazorpay(orderId, csrfToken) {
    setPaymentMessage('Preparing secure payment…');
    const checkout = await apiPost(`/api/payments/orders/${orderId}/razorpay-order`, {}, csrfToken);
    await loadRazorpaySdk();
    setPaymentMessage('Complete payment in the Razorpay window. Your items are reserved for 15 minutes.');
    const razorpay = new window.Razorpay({
      key: checkout.keyId,
      amount: checkout.amount,
      currency: checkout.currency,
      name: 'FreshBasket',
      description: `FreshBasket order ${orderId.slice(0, 8)}`,
      order_id: checkout.providerOrderId,
      prefill: { name: form.fullName, email: user?.email || undefined, contact: form.phone },
      theme: { color: '#18834e' },
      handler: async (result) => {
        try {
          setPaymentMessage('Verifying payment with FreshBasket…');
          const verification = await apiPost(`/api/payments/orders/${orderId}/verify`, {
            providerOrderId: result.razorpay_order_id,
            paymentId: result.razorpay_payment_id,
            signature: result.razorpay_signature,
          }, csrfToken);
          if (verification.status === 'paid') {
            completeOrder({ id: orderId, totals: { total: checkout.amount / 100 } }, 'paid');
            return;
          }
          if (verification.status === 'refund_pending') {
            setPaymentMessage('Payment arrived after the reservation expired. A refund is being processed; contact support if it does not appear shortly.');
            return;
          }
          setPaymentMessage('Payment verification is still in progress. Checking order status…');
          for (let attempt = 0; attempt < 8; attempt += 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
            const current = await getPaymentStatus(orderId);
            if (current.paymentStatus === 'paid') {
              completeOrder({ id: current.orderId, totals: { total: current.total } }, 'paid');
              return;
            }
            if (current.paymentStatus === 'failed') {
              setPaymentMessage('Payment was not completed. You can retry Razorpay while the reservation is active.');
              return;
            }
          }
          setPaymentMessage('Payment is pending confirmation. You can safely refresh this page or retry checkout; the server will prevent duplicate fulfillment.');
        } catch (error) {
          setPaymentMessage(`${error.message} Check the order status before trying another payment.`);
        }
      },
    });
    razorpay.on('payment.failed', async (failure) => {
      const metadata = failure?.error?.metadata || {};
      if (metadata.order_id && metadata.payment_id) {
        try {
          const result = await apiPost(`/api/payments/orders/${orderId}/failed`, {
            providerOrderId: metadata.order_id,
            paymentId: metadata.payment_id,
          }, csrfToken);
          if (result.status === 'paid') {
            const status = await getPaymentStatus(orderId);
            if (status.paymentStatus === 'paid') {
              completeOrder({ id: status.orderId, totals: { total: status.total } }, 'paid');
              return;
            }
          }
        } catch (error) {
          setPaymentMessage(`${error.message} The payment status may still be pending; check it before retrying.`);
          return;
        }
      }
      setPaymentMessage('Payment was not completed. You can retry Razorpay while the reservation is active.');
    });
    razorpay.open();
  }

  async function submitOrder(event) {
    event.preventDefault();
    if ((!pendingOrderId || payment !== 'razorpay') && !validate()) return;
    if (!items.length || submitting) return;
    setSubmitting(true);
    setPaymentMessage('');
    const idempotencyStorageKey = `${ORDER_IDEMPOTENCY_KEY}.${payment}`;
    try {
      if (payment === 'razorpay') {
        const csrfToken = await getCsrfToken();
        let orderId = pendingOrderId;
        if (!orderId) {
          const idempotencyKey = sessionStorage.getItem(idempotencyStorageKey) || newIdempotencyKey();
          sessionStorage.setItem(idempotencyStorageKey, idempotencyKey);
          const order = await apiPost('/api/orders', {
            items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
            customer: { fullName: form.fullName.trim(), phone: form.phone.trim() },
            address: { line1: form.address.trim(), city: form.city.trim(), postalCode: form.pin.trim() },
            deliverySlot: slot,
            paymentMethod: 'razorpay',
            discountCode: 'HARVEST20',
          }, csrfToken, { 'Idempotency-Key': idempotencyKey });
          sessionStorage.removeItem(idempotencyStorageKey);
          orderId = order.id;
          sessionStorage.setItem(PENDING_ORDER_KEY, orderId);
          setPendingOrderId(orderId);
        }
        await launchRazorpay(orderId, csrfToken);
        return;
      }

      const idempotencyKey = sessionStorage.getItem(idempotencyStorageKey) || newIdempotencyKey();
      sessionStorage.setItem(idempotencyStorageKey, idempotencyKey);
      const order = await apiPost('/api/orders', {
        items: items.map((item) => ({ productId: item.id, quantity: item.quantity })),
        customer: { fullName: form.fullName.trim(), phone: form.phone.trim() },
        address: { line1: form.address.trim(), city: form.city.trim(), postalCode: form.pin.trim() },
        deliverySlot: slot,
        paymentMethod: 'cash_on_delivery',
        discountCode: 'HARVEST20',
      }, await getCsrfToken(), { 'Idempotency-Key': idempotencyKey });
      sessionStorage.removeItem(idempotencyStorageKey);
      completeOrder(order, 'cod');
    } catch (error) {
      if (error.status) sessionStorage.removeItem(idempotencyStorageKey);
      setPaymentMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmation) {
    return <main className="checkout-page"><section className="order-confirmation content-width"><div className="confirmation-check">✓</div><p className="eyebrow">Order received</p><h1>Thank you, {form.fullName.split(' ')[0] || 'customer'}!</h1><p>{confirmation.paymentStatus === 'paid' ? 'Payment successful. Your order is confirmed.' : `Your cash-on-delivery order is confirmed for ${slot.toLowerCase()}.`}</p><p>Order reference: <strong>{confirmation.order.id}</strong></p><p>Order total: <strong>₹{confirmation.order.totals.total}</strong></p><Link to="/products" className="button button-primary">Continue shopping</Link></section></main>;
  }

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
        <fieldset className="choice-fieldset"><legend>Payment method</legend><div className="payment-options">{[['razorpay', 'Razorpay (UPI, cards & more)'], ['cash_on_delivery', 'Cash on delivery']].map(([value, label]) => <button type="button" className={`choice-card${payment === value ? ' selected' : ''}`} onClick={() => setPayment(value)} aria-pressed={payment === value} key={value}>{label}</button>)}</div></fieldset>
        {pendingOrderId && payment === 'razorpay' && <p className="summary-note">Your pending order is saved for retry. Stock reservation expires 15 minutes after order creation.</p>}
        {paymentMessage && <p className="field-error" role="status">{paymentMessage}</p>}
      </form>
      <OrderSummary checkout onPlaceOrder={submitting ? 'Please wait…' : (payment === 'razorpay' && pendingOrderId ? 'Retry Razorpay payment' : 'Place Order')} disabled={submitting} />
    </div> : <div className="empty-cart checkout-empty"><h1>Your cart is empty</h1><p>Add a few fresh favourites before checking out.</p><Link className="button button-primary" to="/products">Browse products</Link></div>}
    <button className="checkout-back" type="button" onClick={() => navigate('/cart')}>← Back to cart</button>
  </div></main>;
}
