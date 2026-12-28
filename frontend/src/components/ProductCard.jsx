import { Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';

export default function ProductCard({ product, compact = false }) {
  const { addItem } = useCart();
  return (
    <article className={`product-card${compact ? ' product-card-compact' : ''}`}>
      <Link className="product-card-image" to={`/products/${product.id}`} aria-label={`View ${product.name}`}>
        <img src={product.image} alt={product.name} loading="lazy" />
      </Link>
      <div className="product-card-copy">
        <Link className="product-name" to={`/products/${product.id}`}>{product.name}</Link>
        {!compact && <p className="product-meta">{product.size} · {product.note}</p>}
        <p className="product-price">₹{product.price}</p>
        <button className="button button-primary add-button" onClick={() => addItem(product)} type="button">Add to Cart</button>
      </div>
    </article>
  );
}
