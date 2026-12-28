import { Link } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { categories, products } from '../data/products';

const reviews = [
  { quote: '“The vegetables taste like the ones from my grandmother’s garden. Delivery has been on time every week.”', name: 'Priya Raman', city: 'Chennai' },
  { quote: '“I finally found organic dairy I trust. The milk arrives cold and the paneer is wonderful.”', name: 'Arjun Mehta', city: 'Bengaluru' },
  { quote: '“Signing up took two minutes and the fruit is always perfectly ripe. My kids love the strawberries.”', name: 'Lakshmi Iyer', city: 'Coimbatore' },
];

export default function Home() {
  return (
    <main>
      <section className="home-hero">
        <div className="hero-copy">
          <p className="eyebrow">Farm-fresh organic groceries</p>
          <h1>Fresh Organic<br />Food Delivered to<br />Your Home</h1>
          <p className="hero-description">Hand-picked vegetables, fruits, dairy and pantry staples from certified organic farms, at your door in hours.</p>
          <Link to="/products" className="button button-primary hero-button">Shop Now</Link>
        </div>
        <img className="hero-image" src="/images/hero-produce.jpg" alt="Fresh tomatoes, peppers, eggplant and other vegetables" />
      </section>

      <section className="home-categories content-width">
        <div className="section-heading"><h2>Shop by category</h2><p>Everything your kitchen needs, sorted for easy shopping.</p></div>
        <div className="category-grid">{categories.map((category) => <Link className="category-card" to={`/products?category=${encodeURIComponent(category.name)}`} key={category.name}>
          <img src={category.image} alt="" /><h3>{category.name}</h3><span>Shop now&nbsp; →</span>
        </Link>)}</div>
      </section>

      <section className="featured-section"><div className="content-width">
        <div className="section-title-row"><h2>Featured products</h2><Link to="/products">View all products&nbsp; →</Link></div>
        <div className="featured-grid">{products.slice(0, 4).map((product) => <ProductCard product={product} key={product.id} />)}</div>
      </div></section>

      <section className="promo-section content-width">
        <div className="harvest-promo"><p className="eyebrow">Weekend harvest</p><strong>20% OFF</strong><p>On all fresh fruits this weekend. Use code HARVEST20 at checkout.</p></div>
        <div className="delivery-promo"><img src="/images/citrus.jpg" alt="Fresh sliced citrus fruit" /><div><h2>Free delivery over ₹499</h2><p>Stock up on weekly essentials and we bring them to your door.</p></div></div>
      </section>

      <section className="reviews-section content-width" id="about">
        <h2>What our customers say</h2>
        <div className="reviews-grid">{reviews.map((review) => <blockquote className="review-card" key={review.name}><p>{review.quote}</p><footer><strong>{review.name}</strong><span>{review.city}</span></footer></blockquote>)}</div>
      </section>
    </main>
  );
}
