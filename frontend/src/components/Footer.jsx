import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="site-footer" id="contact">
      <div className="footer-main">
        <div className="footer-brand-block">
          <Link to="/" className="brand footer-brand"><span className="brand-mark" />SK Organics</Link>
          <p>Organic groceries from certified farms,<br />delivered fresh to your door.</p>
        </div>
        <div className="footer-column"><h2>Shop</h2><Link to="/products?category=Vegetables">Vegetables</Link><Link to="/products?category=Fruits">Fruits</Link><Link to="/products?category=Dairy%20Products">Dairy Products</Link><Link to="/products?category=Groceries">Groceries</Link></div>
        <div className="footer-column"><h2>Company</h2><a href="/#about">About Us</a><a href="#contact">Contact</a><a href="#careers">Careers</a><a href="#blog">Blog</a></div>
        <div className="footer-column"><h2>Contact</h2><a href="mailto:hello@freshbasket.in">hello@freshbasket.in</a><a href="tel:+914440001234">+91 44 4000 1234</a><span>12 Green Park Road,<br />Chennai 600028</span></div>
        <div className="footer-column"><h2>Follow us</h2><a href="#instagram">Instagram</a><a href="#facebook">Facebook</a><a href="#x">X</a><a href="#youtube">YouTube</a></div>
      </div>
      <div className="footer-bottom"><span>© 2026 SK Organics. All rights reserved.</span><span><a href="#privacy">Privacy</a> · <a href="#terms">Terms</a> · <a href="#shipping">Shipping</a></span></div>
    </footer>
  );
}
