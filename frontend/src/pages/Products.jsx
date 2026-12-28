import { Link, useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { categories, products } from '../data/products';

export default function Products() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeCategory = searchParams.get('category') || '';
  const search = (searchParams.get('search') || '').trim().toLowerCase();
  const visibleProducts = products.filter((product) => {
    const matchesCategory = !activeCategory || product.category === activeCategory || (activeCategory === 'Groceries' && product.category === 'Dairy Products');
    const matchesSearch = !search || `${product.name} ${product.category} ${product.note}`.toLowerCase().includes(search);
    return matchesCategory && matchesSearch;
  });
  function chooseCategory(category) {
    const nextParams = new URLSearchParams(searchParams);
    if (activeCategory === category) nextParams.delete('category');
    else nextParams.set('category', category);
    setSearchParams(nextParams);
  }

  return <main className="products-page">
    <section className="page-banner"><div className="content-width"><div className="breadcrumb"><Link to="/">Home</Link><span>/</span><span>Products</span></div><h1>All organic products</h1><p>Fresh from certified farms, picked and packed daily.</p></div></section>
    <section className="products-layout content-width">
      <aside className="category-sidebar"><h2>Categories</h2><div className="category-filter-list">{categories.map((category) => <button type="button" className={activeCategory === category.name ? 'selected' : ''} onClick={() => chooseCategory(category.name)} key={category.name}><span>{category.name}</span><span>{category.count}</span></button>)}</div><div className="sidebar-promo"><h3>Weekend harvest</h3><p>20% off all fruits with code HARVEST20 at checkout.</p></div></aside>
      <div className="products-results">
        {search && <p className="results-for">Search results for “{searchParams.get('search')}” <button type="button" onClick={() => { const next = new URLSearchParams(searchParams); next.delete('search'); setSearchParams(next); }}>Clear</button></p>}
        {activeCategory && <p className="active-filter">Showing {activeCategory} <button type="button" onClick={() => chooseCategory(activeCategory)} aria-label="Clear category filter">×</button></p>}
        {visibleProducts.length ? <div className="products-grid">{visibleProducts.map((product) => <ProductCard product={product} key={product.id} />)}</div> : <div className="empty-results"><h2>No matching products</h2><p>Try another search or browse all of our fresh picks.</p><button className="button button-primary" type="button" onClick={() => setSearchParams({})}>View all products</button></div>}
        {visibleProducts.length > 0 && <nav className="pagination" aria-label="Product pages"><button className="current" type="button" aria-current="page">1</button><button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>2</button><button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>3</button><button type="button" aria-label="Next page" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>→</button></nav>}
      </div>
    </section>
  </main>;
}
