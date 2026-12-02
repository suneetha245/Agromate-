import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, when } from '../api.js';
import { useAuth } from '../App.jsx';
import { CATEGORIES, Msg, useMsg } from '../ui.jsx';

function Shop({ onCart }) {
  const [items, setItems] = useState(null);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [qty, setQty] = useState({});
  const [m, setM] = useMsg();
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams(); if (search) p.set('search', search); if (cat) p.set('category', cat);
      api(`/products?${p}`).then(setItems).catch((e) => setM(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [search, cat]);
  const add = async (p) => {
    setM('');
    try { onCart(await api('/cart', { method: 'POST', body: { productId: p._id, qty: qty[p._id] || 1 } })); setM(`${p.name} added to your cart`, 'ok'); }
    catch (err) { setM(err.message); }
  };
  return (
    <div>
      <div className="filters">
        <input type="search" placeholder="Search products" aria-label="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <Msg m={m} />
      {!items ? <p>Loading…</p> : items.length === 0 ? <p className="muted">No products match. Farmers list new produce regularly, so check back soon.</p> : (
        <div className="products">
          {items.map((p) => (
            <article key={p._id} className="product">
              {p.imageUrl && <img className="product-card-image" src={p.imageUrl} alt={p.name} />}
              <h3>{p.name}</h3>
              <p className="muted">{p.category} · by {p.farmer?.name}{p.farmer?.location && `, ${p.farmer.location}`}</p>
              {p.description && <p>{p.description}</p>}
              <p className="price">{money(p.price)} <small>/ {p.unit}</small></p>
              <p className="muted">{p.stock} {p.unit} available</p>
              <div className="buy">
                <input type="number" min="1" max={p.stock} step="1" aria-label={`Quantity of ${p.name}`} value={qty[p._id] || 1} onChange={(e) => setQty({ ...qty, [p._id]: e.target.value })} />
                <button className="btn small" onClick={() => add(p)}>Add to cart</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Cart({ cart, onCart, onOrdered }) {
  const [address, setAddress] = useState('');
  const [m, setM] = useMsg();
  const run = async (fn) => { setM(''); try { onCart(await fn()); } catch (err) { setM(err.message); } };
  const order = async () => {
    setM('');
    try { await api('/orders', { method: 'POST', body: { address } }); setAddress(''); onOrdered(); }
    catch (err) { setM(err.message); }
  };
  if (cart.items.length === 0) return <div className="panel"><h2>Your cart is empty</h2><p className="muted">Add products from the Shop tab.</p></div>;
  return (
    <div className="panel">
      <h2>Your cart</h2>
      {cart.items.map(({ product: p, qty }) => (
        <div key={p._id} className="row">
          <span><strong>{p.name}</strong> <span className="muted">by {p.farmer?.name}</span><br />{money(p.price)} / {p.unit}</span>
          <span className="acts">
            <input type="number" min="1" max={p.stock} aria-label={`Quantity of ${p.name}`} defaultValue={qty} key={qty}
              onBlur={(e) => { const v = parseInt(e.target.value); if (v >= 1 && v !== qty) run(() => api(`/cart/${p._id}`, { method: 'PUT', body: { qty: v } })); else e.target.value = qty; }} />
            <strong>{money(p.price * qty)}</strong>
            <button className="ghost danger" onClick={() => run(() => api(`/cart/${p._id}`, { method: 'DELETE' }))}>Remove</button>
          </span>
        </div>
      ))}
      <p className="total">Total: {money(cart.total)}</p>
      <label className="field"><span>Delivery address</span><textarea rows="2" value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <Msg m={m} />
      <button className="btn" onClick={order}>Place order</button>
    </div>
  );
}

function Orders() {
  const [list, setList] = useState(null);
  useEffect(() => { api('/orders').then(setList).catch(() => setList([])); }, []);
  if (!list) return <p>Loading…</p>;
  return (
    <div className="panel">
      <h2>Your orders</h2>
      {list.length === 0 ? <p className="muted">No orders yet.</p> : list.map((o) => (
        <div key={o._id} className="order">
          <p className="row"><strong>{money(o.total)}</strong><span className="muted">{when(o.createdAt)}</span></p>
          {o.items.map((i, k) => <p key={k}>{i.qty} {i.unit} {i.name}</p>)}
          <p className="muted">Deliver to: {o.address}</p>
        </div>
      ))}
    </div>
  );
}

export default function Customer() {
  const [tab, setTab] = useState('shop');
  const { logout } = useAuth();
  const nav = useNavigate();
  const [cart, setCart] = useState({ items: [], total: 0 });
  const refresh = useCallback(() => api('/cart').then(setCart).catch(() => {}), []);
  useEffect(() => { refresh(); }, [refresh]);
  const count = cart.items.reduce((s, i) => s + i.qty, 0);
  return (
    <section className="customer-layout">
      <aside className="customer-sidebar" aria-label="Customer navigation">
        <p className="customer-sidebar-title">Marketplace</p>
        <nav className="customer-sidebar-nav" aria-label="Marketplace sections">
          <button className={tab === 'shop' ? 'active' : ''} onClick={() => setTab('shop')}>Shop</button>
          <button className={tab === 'cart' ? 'active' : ''} onClick={() => setTab('cart')}>Cart <span>{count}</span></button>
          <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>My orders</button>
        </nav>
        <button className="customer-logout" onClick={() => { logout(); nav('/'); }}>Log out</button>
      </aside>
      <div className="customer-content">
        <h1>{tab === 'shop' ? 'Shop' : tab === 'cart' ? 'Your cart' : 'My orders'}</h1>
      {tab === 'shop' && <Shop onCart={setCart} />}
      {tab === 'cart' && <Cart cart={cart} onCart={setCart} onOrdered={() => { refresh(); setTab('orders'); }} />}
      {tab === 'orders' && <Orders />}
      </div>
    </section>
  );
}
