import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import QuantityControl from '../components/QuantityControl';
import { useCart } from '../context/CartContext';
import { products } from '../data/products';

export default function ProductDetails() {
  const { productId } = useParams();
  const product = products.find((item) => item.id === productId);
  const [quantity, setQuantity] = useState(1);
  const { addItem } = useCart();
  const navigate = useNavigate();
  if (!product) return <main className="not-found content-width"><h1>Product not found</h1><Link to="/products">Browse products</Link></main>;
  const related = products.filter((item) => item.id !== product.id).slice(0, 4);
  const description = product.id === 'tomatoes'
    ? 'Juicy, sun-ripened heirloom tomatoes grown without synthetic pesticides. Perfect for salads, sauces and slow roasting.'
    : `${product.name} is carefully selected from certified farms and packed fresh. A wholesome, delicious choice for your everyday table.`;
  function buyNow() { addItem(product, quantity); navigate('/checkout'); }

  return <main className="product-details-page">
    <section className="product-detail content-width">
      <div className="breadcrumb"><Link to="/">Home</Link><span>/</span><Link to="/products">Products</Link><span>/</span><span>{product.name}</span></div>
      <div className="detail-columns">
        <div className="detail-image-wrap"><img src={product.image} alt={product.name} /></div>
        <div className="detail-copy"><p className="eyebrow">Organic · locally grown</p><h1>{product.name}</h1><p className="detail-price">₹{product.price}</p><p className="detail-unit">per {product.size} pack · Inclusive of taxes</p>
          <div className="detail-rule" /><label className="quantity-label">Quantity</label>
          <div className="detail-actions"><QuantityControl value={quantity} onChange={setQuantity} label={`${product.name} quantity`} /><button type="button" className="button button-primary" onClick={() => addItem(product, quantity)}>Add to Cart</button></div>
          <button type="button" className="button buy-button" onClick={buyNow}>Buy now</button>
          <p className="detail-description">{description}</p><div className="benefit-grid"><div>Certified organic</div><div>Plastic-free packing</div><div>Chilled delivery</div></div>
        </div>
      </div>
    </section>
    <section className="related-section"><div className="content-width"><h2>You may also like</h2><div className="related-grid">{related.map((item) => <ProductCard product={item} compact key={item.id} />)}</div></div></section>
  </main>;
}
