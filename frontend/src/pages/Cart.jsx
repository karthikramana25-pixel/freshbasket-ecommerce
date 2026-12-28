import { Link } from 'react-router-dom';
import OrderSummary from '../components/OrderSummary';
import QuantityControl from '../components/QuantityControl';
import { useCart } from '../context/CartContext';

export default function Cart() {
  const { items, itemCount, updateQuantity, removeItem } = useCart();
  return <main className="cart-page"><div className="content-width cart-content">
    <h1>Your cart</h1><p className="cart-count">{itemCount} {itemCount === 1 ? 'item' : 'items'}</p>
    {items.length ? <div className="cart-layout">
      <div className="cart-items">{items.map((item) => <article className="cart-item" key={item.id}>
        <Link className="cart-item-image" to={`/products/${item.id}`}><img src={item.image} alt={item.name} /></Link>
        <div className="cart-item-info"><Link className="cart-item-name" to={`/products/${item.id}`}>{item.name}</Link><p>{item.size} · {item.note}</p><QuantityControl value={item.quantity} onChange={(quantity) => updateQuantity(item.id, quantity)} label={`${item.name} quantity`} /></div>
        <strong className="cart-item-price">₹{item.price * item.quantity}</strong><button className="remove-button" type="button" onClick={() => removeItem(item.id)}>Remove</button>
      </article>)}</div>
      <div className="cart-summary-column"><OrderSummary /><Link className="continue-link" to="/products">Continue shopping&nbsp; →</Link></div>
    </div> : <div className="empty-cart"><div className="empty-cart-icon" aria-hidden="true">🧺</div><h2>Your basket is waiting</h2><p>Pick some fresh favourites and we’ll bring them to your door.</p><Link to="/products" className="button button-primary">Browse products</Link></div>}
  </div></main>;
}
