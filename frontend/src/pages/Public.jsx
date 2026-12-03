import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, money } from '../api.js';
import { useAuth } from '../App.jsx';
import { CATEGORIES, Field, Msg, useMsg } from '../ui.jsx';

export function Home() {
  const { user } = useAuth();
  return (
    <>
      <section className="hero" id="home">
        <h1>From soil to doorstep, in one place.</h1>
        <p className="lead">Farmers get crop advice and plant-disease checks and sell what they grow. Customers buy it fresh. Admins keep the marketplace running.</p>
        <ul className="roles">
          <li><div><h2>Farmers</h2><p>Find the best crop for your soil and weather, scan sick leaves with Gemini AI, and list your harvest for sale.</p></div><Link className="btn" to={user ? `/${user.role}` : '/login?role=farmer'}>I grow crops</Link></li>
          <li><div><h2>Customers</h2><p>Browse produce from farmers, fill your cart and place an order.</p></div><Link className="btn" to={user ? `/${user.role}` : '/marketplace'}>Browse produce</Link></li>
        </ul>
        <a className="home-feature-jump" href="#home-features">Scroll to explore AgroMate ↓</a>
      </section>
      <section className="home-features" id="home-features">
        <div className="features-heading"><p className="eyebrow">Built for every growing season</p><h2>Tools to help your farm thrive</h2><p>Explore the services that bring useful farming support together in one place.</p></div>
        <div className="feature-grid">
          <article className="feature-card"><img src="/images/crop-recommendation.png" alt="Farmer checking crop recommendations in a field" loading="lazy" /><div><h3>Crop Recommendation</h3><p>Find suitable crops based on soil and weather conditions.</p></div></article>
          <article className="feature-card"><img src="/images/plant-disease-detection.png" alt="AI disease detection on a plant leaf" loading="lazy" /><div><h3>Plant Disease Detection</h3><p>Detect plant diseases using AI-powered image analysis.</p></div></article>
          <article className="feature-card"><img src="/images/government-schemes.png" alt="Farmer receiving help with a government procurement scheme" loading="lazy" /><div><h3>Government Schemes</h3><p>Discover useful government schemes for farmers.</p></div></article>
          <article className="feature-card"><img src="/images/agri-marketplace.png" alt="Fresh produce at a local agricultural market" loading="lazy" /><div><h3>Agri Marketplace</h3><p>Buy and sell agricultural products easily.</p></div></article>
          <article className="feature-card"><img src="/images/weather-updates.png" alt="Farmer checking the weather while working in a field" loading="lazy" /><div><h3>Weather Updates</h3><p>Get weather information to plan farming activities.</p></div></article>
          <article className="feature-card"><img src="/images/scheme-benefits.png" alt="Benefits available through farmer support schemes" loading="lazy" /><div><h3>Scheme Benefits</h3><p>Review support programs, eligibility details, deadlines, and application links.</p></div></article>
        </div>
      </section>
      <section className="how-it-works">
        <div className="features-heading"><p className="eyebrow">Simple steps, stronger farming</p><h2>How AgroMate Works</h2><p>Start with an account and find the tools, products, and people you need.</p></div>
        <ol className="work-steps">
          <li><span className="step-number">01</span><h3>Create an Account</h3><p>Register as a farmer or customer.</p></li>
          <li><span className="step-number">02</span><h3>Explore Features</h3><p>Access farming tools, products and services.</p></li>
          <li><span className="step-number">03</span><h3>Get Smart Solutions</h3><p>Use crop recommendations and disease detection.</p></li>
          <li><span className="step-number">04</span><h3>Grow Together</h3><p>Connect with farmers and customers.</p></li>
        </ol>
      </section>
      <section className="home-cta">
        <div className="home-cta-card">
          <p className="eyebrow">Your next growing season starts here</p>
          <h2>Ready to Grow Smarter?</h2>
          <p>Join AgroMate and explore smarter agricultural solutions for a better tomorrow.</p>
          <div className="home-cta-actions">
            <Link className="btn alt" to={user ? `/${user.role}` : '/login?mode=register&role=farmer'}>Join as Farmer</Link>
            <Link className="btn alt" to={user ? `/${user.role}` : '/login?mode=register&role=customer'}>Join as Customer</Link>
          </div>
        </div>
      </section>
    </>
  );
}

export function Marketplace() {
  const [products, setProducts] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [m, setM] = useMsg();
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (category) params.set('category', category);
      setProducts(null); setM('');
      api(`/public/products?${params}`).then(setProducts).catch((err) => setM(`Products could not load. Check the backend and MongoDB connection, then refresh. (${err.message})`));
    }, 200);
    return () => clearTimeout(timer);
  }, [search, category]);
  return <section className="public-marketplace">
    <div className="marketplace-heading"><div><p className="eyebrow">AgroMate marketplace</p><h1>Fresh from local farms</h1><p className="lead">Browse produce listed by farmers. Log in as a customer to add items to your cart and place an order.</p></div><Link className="btn alt" to="/">Back to home</Link></div>
    <div className="marketplace-filters">
      <input type="search" placeholder="Search products" aria-label="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
      <select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
    </div>
    <Msg m={m} />
    {!products ? <p>Loading products…</p> : products.length === 0 ? <p className="muted">No products are available right now. Please check back soon.</p> : <div className="products">
      {products.map((product) => <article className="product" key={product._id}>
        {product.imageUrl && <img className="product-card-image" src={product.imageUrl} alt={product.name} />}
        <h2>{product.name}</h2>
        <p className="muted">{product.category}</p>
        <p className="muted">Farmer: {product.farmer?.name || '—'}{product.farmer?.location && <> · {product.farmer.location}</>}</p>
        <p className="price">{money(product.price)} <small>/ {product.unit}</small></p>
        <p className="muted">{product.stock} {product.unit} in stock · <strong className={`availability-status ${product.available === false ? 'unavailable' : 'available'}`}>{product.available === false ? 'Not available' : 'Available'}</strong></p>
        <Link className="btn" to="/login?role=customer">{product.available === false ? 'Log in to enquire' : 'Log in to enquire or buy'}</Link>
      </article>)}
    </div>}
  </section>;
}

export function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useSearchParams();
  const queryRole = q.get('role');
  const [role, setRole] = useState(queryRole === 'admin' ? 'admin' : queryRole === 'customer' ? 'customer' : 'farmer');
  const [mode, setMode] = useState(q.get('mode') === 'register' ? 'register' : 'login');
  const [showPassword, setShowPassword] = useState(false);
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '', location: '' });
  const [m, setM] = useMsg();
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const updateField = (key, value) => {
    setF((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: '' }));
    setM('');
  };
  if (user) return <Navigate to={`/${user.role}`} replace />;
  const submit = async (e) => {
    e.preventDefault(); setM('');
    if (mode === 'forgot') {
      const email = f.email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setM('Please enter a valid email address.'); return; }
      setBusy(true);
      try {
        const result = await api('/auth/forgot-password', { method: 'POST', body: { email } });
        setM(result.message, 'ok');
        nav(`/reset-password?email=${encodeURIComponent(email)}`);
      } catch (err) { setM(err.message); }
      finally { setBusy(false); }
      return;
    }
    if (mode === 'register') {
      const errors = {};
      if (!f.name.trim()) errors.name = 'Enter your full name.';
      else if (f.name.trim().length < 2) errors.name = 'Name must be at least 2 characters.';
      else if (!/^[\p{L}_ ]+$/u.test(f.name.trim())) errors.name = 'Use letters, spaces, and underscores only.';
      if (!f.email.trim()) errors.email = 'Enter your email address.';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) errors.email = 'Enter a valid email address.';
      if (!f.password) errors.password = 'Enter a password.';
      else if (f.password.length < 6) errors.password = 'Password must be at least 6 characters.';
      const phoneDigits = f.phone.replace(/\D/g, '');
      if (!f.phone.trim()) errors.phone = 'Enter your phone number.';
      else if (phoneDigits.length < 10 || phoneDigits.length > 15) errors.phone = 'Enter a valid phone number with 10 to 15 digits.';
      if (!f.location.trim()) errors.location = role === 'farmer' ? 'Enter your farm location.' : 'Enter your city.';
      else if (!/^[\p{L}_ ]+$/u.test(f.location.trim())) errors.location = 'Use letters, spaces, and underscores only.';
      setFieldErrors(errors);
      if (Object.keys(errors).length) return;
    } else setFieldErrors({});
    if (mode === 'login' && !f.email.trim()) { setM('Please enter your email address.'); return; }
    if (mode === 'login' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) { setM('Please enter a valid email address, such as name@example.com.'); return; }
    if (mode === 'login' && !f.password) { setM('Please enter your password.'); return; }
    setBusy(true);
    try {
      const d = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: { ...f, role } });
      login(d); nav(`/${d.user.role}`);
    }
    catch (err) { setM(err.message); } finally { setBusy(false); }
  };
  return (
    <section className="login-page">
      <div className="login-photo" role="img" aria-label="Green crops growing in a sunlit field">
        <img src="/images/login-field.png" alt="Rows of green crops being watered in a field" />
        <div className="login-brand-copy">
          <h2>AgroMate</h2>
          <p>Growing Together, Farming Better</p>
          <p>Where Technology Meets Agriculture.</p>
        </div>
      </div>
      <div className="login-side">
        <form className={`login-form ${mode === 'register' ? 'register-mode' : ''}`} onSubmit={submit} noValidate>
          <h1>{mode === 'register' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : role === 'admin' ? 'Admin sign in' : `Log in as a ${role}`}</h1>
          {mode !== 'forgot' && role !== 'admin' && <div className="seg login-role-toggle" role="group" aria-label="Login as">
            {['farmer', 'customer'].map((r) => <button type="button" key={r} aria-pressed={role === r} className={role === r ? 'on' : ''} onClick={() => { setRole(r); setQ({ role: r }); setM(''); setFieldErrors({}); }}>{r === 'farmer' ? 'Farmer' : 'Customer'}</button>)}
          </div>}
          {mode === 'register' && <label className="field"><span>Full name</span><input required value={f.name} aria-invalid={!!fieldErrors.name} onChange={(e) => updateField('name', e.target.value)} />{fieldErrors.name && <small className="field-error">{fieldErrors.name}</small>}</label>}
          <label className="field"><span>Email</span><input type="email" required value={f.email} aria-invalid={!!fieldErrors.email} onChange={(e) => updateField('email', e.target.value)} />{mode === 'register' && fieldErrors.email && <small className="field-error">{fieldErrors.email}</small>}</label>
          {mode !== 'forgot' && <label className="field password-field"><span>Password{mode === 'register' && <small> (6+ characters)</small>}</span><div className="password-control"><input type={showPassword ? 'text' : 'password'} minLength={mode === 'register' ? 6 : undefined} required value={f.password} aria-invalid={!!fieldErrors.password} onChange={(e) => updateField('password', e.target.value)} /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? 'Hide' : 'Show'}</button></div>{mode === 'register' && fieldErrors.password && <small className="field-error">{fieldErrors.password}</small>}</label>}
          {mode === 'register' && <>
            <label className="field"><span>Phone</span><input type="tel" required value={f.phone} aria-invalid={!!fieldErrors.phone} onChange={(e) => updateField('phone', e.target.value)} />{fieldErrors.phone && <small className="field-error">{fieldErrors.phone}</small>}</label>
            <label className="field"><span>{role === 'farmer' ? 'Farm location' : 'City'}</span><input required value={f.location} aria-invalid={!!fieldErrors.location} onChange={(e) => updateField('location', e.target.value)} />{fieldErrors.location && <small className="field-error">{fieldErrors.location}</small>}</label>
          </>}
          {mode === 'login' && <div className="login-links">
            <button type="button" className="login-link-button" onClick={() => { setMode('forgot'); setM(''); setFieldErrors({}); }}>Forgot password?</button>
          </div>}
          {mode === 'forgot' && <p className="muted">Enter your account email and we’ll send a 6-digit password reset code if it matches an account.</p>}
          <Msg m={m} />
          <button className="btn" disabled={busy}>{busy ? (mode === 'login' ? 'Logging in…' : mode === 'forgot' ? 'Sending reset code…' : 'Creating…') : mode === 'login' ? 'Log in' : mode === 'forgot' ? 'Send reset code' : 'Create account'}</button>
          {mode === 'forgot' && <p className="alt-link"><button type="button" className="inline-form-link" onClick={() => { setMode('login'); setM(''); }}>Back to login</button></p>}
          {mode !== 'forgot' && role !== 'admin' && <p className="alt-link">{mode === 'login' ? 'New here? ' : 'Already registered? '}<button type="button" className="inline-form-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setM(''); setFieldErrors({}); }}>{mode === 'login' ? 'Create an account' : 'Log in'}</button></p>}
          <p className="login-home-link"><Link to="/">Back to homepage</Link></p>
          {mode !== 'forgot' && <p className="login-admin-link">{role === 'admin'
            ? <button type="button" onClick={() => { setRole('farmer'); setQ({ role: 'farmer' }); }}>Farmer / Customer login</button>
            : <button type="button" onClick={() => { setRole('admin'); setQ({ role: 'admin' }); }}>Admin login</button>}
          </p>}
        </form>
      </div>
    </section>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [m, setM] = useMsg();
  const submit = async (event) => {
    event.preventDefault(); setM('');
    if (password.length < 6) { setM('Password must be at least 6 characters.'); return; }
    setBusy(true);
    try {
      const result = await api('/auth/reset-password', { method: 'POST', body: { email, code, password } });
      setM(result.message, 'ok'); setComplete(true);
    } catch (err) { setM(err.message); }
    finally { setBusy(false); }
  };
  return <form className="panel narrow reset-password-page" onSubmit={submit}>
    <p className="eyebrow">AgroMate account</p>
    <h1>Reset password</h1>
    {complete ? <p className="muted">Your password has been updated. You can log in with it now.</p> : <>
      <p className="muted">Enter the 6-digit code sent to your email and choose a new password. The code expires in 10 minutes.</p>
      <label className="field"><span>Email</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label className="field"><span>Email reset code</span><input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
      <label className="field"><span>New password (at least 6 characters)</span><input type="password" minLength={6} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
    </>}
    <Msg m={m} />
    {!complete && <button className="btn" disabled={busy}>{busy ? 'Resetting password…' : 'Reset password'}</button>}
    <p className="alt-link"><Link to="/login">Back to login</Link></p>
  </form>;
}

export function Register() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [q] = useSearchParams();
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '', location: '', role: q.get('role') === 'customer' ? 'customer' : 'farmer' });
  const [m, setM] = useMsg();
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={`/${user.role}`} replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setM('');
    try { const d = await api('/auth/register', { method: 'POST', body: f }); login(d); nav(`/${d.user.role}`); }
    catch (err) { setM(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="panel narrow" onSubmit={submit}>
      <h1>Create your account</h1>
      <div className="seg" role="radiogroup" aria-label="Account type">
        {['farmer', 'customer'].map((r) => (
          <button type="button" key={r} role="radio" aria-checked={f.role === r} className={f.role === r ? 'on' : ''} onClick={() => setF({ ...f, role: r })}>{r === 'farmer' ? 'Farmer' : 'Customer'}</button>
        ))}
      </div>
      <Field label="Full name" required value={f.name} onChange={set('name')} />
      <Field label="Email" type="email" required value={f.email} onChange={set('email')} />
      <Field label="Password" hint="(6+ characters)" type="password" minLength={6} required value={f.password} onChange={set('password')} />
      <Field label="Phone" value={f.phone} onChange={set('phone')} />
      <Field label={f.role === 'farmer' ? 'Farm location' : 'City'} value={f.location} onChange={set('location')} />
      <Msg m={m} />
      <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      <p className="alt-link">Already registered? <Link to="/login">Log in</Link></p>
    </form>
  );
}
