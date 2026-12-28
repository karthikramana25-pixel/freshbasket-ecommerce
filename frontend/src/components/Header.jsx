import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';

export default function Header() {
  const { itemCount } = useCart();
  const { user, logout } = useAuth();
  const [authActionError, setAuthActionError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchValue = searchParams.get('search') || '';

  function handleSearch(event) {
    const value = event.target.value;
    if (location.pathname !== '/products') {
      navigate(value ? `/products?search=${encodeURIComponent(value)}` : '/products');
      return;
    }
    const nextParams = new URLSearchParams(searchParams);
    if (value) nextParams.set('search', value);
    else nextParams.delete('search');
    setSearchParams(nextParams, { replace: true });
  }

  return (
    <header className="site-header">
      <Link to="/" className="brand" aria-label="SK Organics home"><span className="brand-mark" />SK Organics</Link>
      <nav className="main-nav" aria-label="Main navigation">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/products">Products</NavLink>
        <a href="/#about">About Us</a>
        <a href="/#contact">Contact</a>
      </nav>
      <label className="header-search">
        <span className="sr-only">Search products</span>
        <input type="search" placeholder="Search" value={searchValue} onChange={handleSearch} aria-label="Search products" />
      </label>
      <div className="header-auth">
        {user ? <>
          <span className="header-user" title={user.email}>Hi, {user.name.split(' ')[0]}</span>
          <button className="header-logout" type="button" onClick={async () => {
            setAuthActionError('');
            try { await logout(); } catch (error) { setAuthActionError(error.message); }
          }}>Log out</button>
        </> : <Link className="login-link" to="/login">Log in</Link>}
        {authActionError && <span className="header-auth-error" role="alert">{authActionError}</span>}
      </div>
      <Link to="/cart" className="button button-primary header-cart">Cart ({itemCount})</Link>
    </header>
  );
}
