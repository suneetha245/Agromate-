import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, money, when } from '../api.js';
import { useAuth } from '../App.jsx';
import { CATEGORIES, Msg, useMsg } from '../ui.jsx';
import Profile from './Profile.jsx';

function loadRazorpayCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-razorpay-checkout]');
    if (existing) {
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.dataset.razorpayCheckout = 'true';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load Razorpay Checkout. Check your internet connection and try again.'));
    document.body.appendChild(script);
  });
}

function Shop({ onCart }) {
  const [items, setItems] = useState(null);
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState('');
  const [qty, setQty] = useState({});
  const [enquiry, setEnquiry] = useState({});
  const [openEnquiry, setOpenEnquiry] = useState('');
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
  const sendEnquiry = async (p) => {
    setM('');
    try {
      await api('/enquiries', { method: 'POST', body: { productId: p._id, message: enquiry[p._id] || '' } });
      setEnquiry({ ...enquiry, [p._id]: '' });
      setOpenEnquiry('');
      setM(`Your enquiry about ${p.name} was sent to ${p.farmer?.name || 'the farmer'}.`, 'ok');
    } catch (err) { setM(err.message); }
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
              <div className="product-title-row">
                <h3>{p.name}</h3>
                <button className="enquire-button" type="button" onClick={() => setOpenEnquiry(openEnquiry === p._id ? '' : p._id)}>Enquire farmer</button>
              </div>
              <p className="muted">{p.category}</p>
              <p className="muted">Farmer: {p.farmer?.name || '—'}{p.farmer?.location && <> · {p.farmer.location}</>}</p>
              <p className="price">{money(p.price)} <small>/ {p.unit}</small></p>
              <p className="muted">{p.stock} {p.unit} in stock · <strong className={`availability-status ${p.available === false ? 'unavailable' : 'available'}`}>{p.available === false ? 'Not available' : 'Available'}</strong></p>
              <div className="buy">
                <input type="number" min="1" max={p.stock} step="1" aria-label={`Quantity of ${p.name}`} value={qty[p._id] || 1} disabled={p.available === false} onChange={(e) => setQty({ ...qty, [p._id]: e.target.value })} />
                <button className="btn small" disabled={p.available === false} onClick={() => add(p)}>Add to cart</button>
              </div>
              {openEnquiry === p._id && <div className="product-enquiry">
                <label className="field"><span>Your enquiry for {p.name}</span><textarea rows="3" maxLength="1000" value={enquiry[p._id] || ''} onChange={(e) => setEnquiry({ ...enquiry, [p._id]: e.target.value })} placeholder="Ask about availability, quantity, or delivery…" /></label>
                <button className="btn small" type="button" onClick={() => sendEnquiry(p)}>Send enquiry</button>
              </div>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function Cart({ cart, onCart, onOrdered }) {
  const [address, setAddress] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [m, setM] = useMsg();
  const [paying, setPaying] = useState(false);
  const [placingCod, setPlacingCod] = useState(false);
  const [codConfirmation, setCodConfirmation] = useState(false);
  const [paymentResult, setPaymentResult] = useState(null);
  const localToday = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const run = async (fn) => { setM(''); try { onCart(await fn()); } catch (err) { setM(err.message); } };
  const placeCodOrder = async () => {
    setM('');
    if (!address.trim()) { setM('Enter a delivery address'); return; }
    if (!deliveryDate) { setM('Choose a requested delivery date'); return; }
    setCodConfirmation(false);
    setPlacingCod(true);
    try {
      await api('/orders/cash-on-delivery', { method: 'POST', body: { address, requestedDeliveryDate: deliveryDate } });
      setAddress('');
      setDeliveryDate('');
      setPaymentResult({ success: true, title: 'Order placed successfully', message: 'Your order is confirmed. Payment is due after delivery.' });
      onOrdered();
    } catch (err) { setM(err.message); }
    finally { setPlacingCod(false); }
  };
  const order = async () => {
    setM('');
    if (!address.trim()) { setM('Enter a delivery address'); return; }
    if (!deliveryDate) { setM('Choose a requested delivery date'); return; }
    setPaying(true);
    try {
      await loadRazorpayCheckout();
      const checkout = await api('/payments/create-order', { method: 'POST', body: { address, requestedDeliveryDate: deliveryDate } });
      const razorpay = new window.Razorpay({
        key: checkout.keyId,
        amount: checkout.amount,
        currency: checkout.currency,
        name: 'AgroMate',
        description: 'Marketplace order',
        order_id: checkout.orderId,
        prefill: checkout.prefill,
        theme: { color: '#14342b' },
        modal: { ondismiss: () => setPaying(false) },
        handler: async (response) => {
          try {
            await api('/payments/verify', { method: 'POST', body: response });
            setAddress('');
            setDeliveryDate('');
            setPaymentResult({ success: true, message: 'Your payment was successful. Your order is confirmed.' });
            onOrdered();
          } catch (err) { setPaymentResult({ success: false, message: err.message }); }
          finally { setPaying(false); }
        },
      });
      razorpay.on('payment.failed', (event) => {
        setPaymentResult({ success: false, message: event.error?.description || 'Payment failed. You can try again.' });
        setPaying(false);
      });
      razorpay.open();
    } catch (err) { setM(err.message); setPaying(false); }
  };
  if (cart.items.length === 0 && !paymentResult) return <div className="panel"><h2>Your cart is empty</h2><p className="muted">Add products from the Shop tab.</p></div>;
  return (
    <div className="panel">
      <h2>Your cart</h2>
      {cart.items.map(({ product: p, qty }) => (
        <div key={p._id} className="row">
          <span><strong>{p.name}</strong> <span className="muted">by {p.farmer?.name}</span><br />{p.farmer?.location && <>{p.farmer.location} · </>}{money(p.price)} / {p.unit}</span>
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
      <label className="field"><span>Requested delivery date</span><input type="date" min={localToday} value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} required /></label>
      <Msg m={m} />
      <div className="checkout-actions">
        <button className="btn" onClick={order} disabled={paying || placingCod}>{paying ? 'Opening secure checkout…' : `Pay ${money(cart.total)} with Razorpay`}</button>
        <button className="btn alt" onClick={() => { if (!address.trim()) setM('Enter a delivery address'); else setCodConfirmation(true); }} disabled={paying || placingCod}>Cash on Delivery</button>
      </div>
      {codConfirmation && <div className="payment-result-backdrop" role="presentation">
        <section className="payment-result-dialog" role="dialog" aria-modal="true" aria-labelledby="cod-confirm-title">
          <h2 id="cod-confirm-title">Confirm your order</h2>
          <p>Place this order with Cash on Delivery? Payment is due after delivery.</p>
          <div className="checkout-dialog-actions">
            <button className="btn alt" type="button" onClick={() => setCodConfirmation(false)} disabled={placingCod}>Cancel</button>
            <button className="btn" type="button" onClick={placeCodOrder} disabled={placingCod}>{placingCod ? 'Placing order…' : 'Confirm order'}</button>
          </div>
        </section>
      </div>}
      {paymentResult && <div className="payment-result-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPaymentResult(null); }}>
        <section className="payment-result-dialog" role="dialog" aria-modal="true" aria-labelledby="payment-result-title">
          {paymentResult.title !== 'Order placed successfully' && <p className="muted">Welcome to Razorpay Software Private Ltd Bank</p>}
          <h2 id="payment-result-title">{paymentResult.title || `Payment ${paymentResult.success ? 'Successful' : 'Failed'}`}</h2>
          <p>{paymentResult.message}</p>
          <button className="btn" onClick={() => setPaymentResult(null)}>{paymentResult.success ? 'Continue' : 'Try again'}</button>
        </section>
      </div>}
    </div>
  );
}

function Orders() {
  const deliveryStages = [['received', 'Order received'], ['packed', 'Packed'], ['on_the_way', 'On the way'], ['delivered', 'Order delivered']];
  const [list, setList] = useState(null);
  useEffect(() => {
    const load = () => api('/orders').then(setList).catch(() => setList([]));
    load();
    const interval = setInterval(load, 15000);
    return () => clearInterval(interval);
  }, []);
  if (!list) return <p>Loading…</p>;
  return (
    <div className="panel">
      <h2>Your orders</h2>
      {list.length === 0 ? <p className="muted">No orders yet.</p> : list.map((o) => (
        <div key={o._id} className="order">
          <p className="row"><strong>{money(o.total)}</strong><span className="muted">{when(o.createdAt)}</span></p>
          <p className="muted">Payment status: {o.paymentMethod === 'cod' ? 'Cash on delivery · Payment due after delivery' : o.paymentStatus === 'review' ? 'Payment is under admin review' : o.paymentStatus === 'paid' ? 'Paid securely through Razorpay' : o.paymentStatus}</p>
          {o.requestedDeliveryDate && <p className="muted">Requested delivery by: {new Date(o.requestedDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}
          {o.items.map((i, k) => {
            const currentStage = Math.max(0, deliveryStages.findIndex(([value]) => value === i.deliveryStatus));
            return <div className="customer-order-item" key={k}>
              <p>{i.qty} {i.unit} {i.name}</p>
              {i.deliveryStatus === 'rejected' ? <p className="delivery-rejected" role="status">This item was rejected by the farmer. Your paid amount will be refunded to your account within 24 hours.</p> : <ol className="delivery-tracker" aria-label={`Delivery tracking for ${i.name}`}>
                {deliveryStages.map(([status, label], index) => <li key={status} className={index < currentStage ? 'complete' : index === currentStage ? 'current' : ''} aria-current={index === currentStage ? 'step' : undefined}><span className="delivery-tracker-dot" />{label}</li>)}
              </ol>}
            </div>;
          })}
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
          <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Profile</button>
        </nav>
        <button className="customer-logout" onClick={() => { logout(); nav('/'); }}>Log out</button>
      </aside>
      <div className="customer-content">
        <h1>{tab === 'shop' ? 'Shop' : tab === 'cart' ? 'Your cart' : tab === 'orders' ? 'My orders' : 'Profile'}</h1>
      {tab === 'shop' && <Shop onCart={setCart} />}
      {tab === 'cart' && <Cart cart={cart} onCart={setCart} onOrdered={refresh} />}
      {tab === 'orders' && <Orders />}
      {tab === 'profile' && <Profile />}
      </div>
    </section>
  );
}
