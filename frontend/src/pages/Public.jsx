import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Field, Msg, useMsg } from '../ui.jsx';

export function Home() {
  const { user } = useAuth();
  return (
    <section className="hero">
      <h1>From soil to doorstep, in one place.</h1>
      <p className="lead">Farmers get crop advice and plant-disease checks and sell what they grow. Customers buy it fresh. Admins keep the marketplace running.</p>
      <ul className="roles">
        <li><div><h2>Farmers</h2><p>Find the best crop for your soil and weather, scan sick leaves with Gemini AI, and list your harvest for sale.</p></div><Link className="btn" to={user ? `/${user.role}` : '/login?role=farmer'}>I grow crops</Link></li>
        <li><div><h2>Customers</h2><p>Browse produce from farmers, fill your cart and place an order.</p></div><Link className="btn" to={user ? `/${user.role}` : '/login?role=customer'}>I want to buy</Link></li>
      </ul>
    </section>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useSearchParams();
  const queryRole = q.get('role');
  const [role, setRole] = useState(queryRole === 'admin' ? 'admin' : queryRole === 'customer' ? 'customer' : 'farmer');
  const [mode, setMode] = useState(q.get('mode') === 'register' ? 'register' : 'login');
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '', location: '' });
  const [m, setM] = useMsg();
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={`/${user.role}`} replace />;
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setM('');
    try {
      const d = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: mode === 'login' ? f : { ...f, role } });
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
        <form className={`login-form ${mode === 'register' ? 'register-mode' : ''}`} onSubmit={submit}>
          <h1>{mode === 'register' ? 'Create your account' : role === 'admin' ? 'Admin sign in' : `Log in as a ${role}`}</h1>
          {role !== 'admin' && <div className="seg login-role-toggle" role="group" aria-label="Login as">
            {['farmer', 'customer'].map((r) => <button type="button" key={r} aria-pressed={role === r} className={role === r ? 'on' : ''} onClick={() => { setRole(r); setQ({ role: r }); setM(''); }}>{r === 'farmer' ? 'Farmer' : 'Customer'}</button>)}
          </div>}
          {mode === 'register' && <Field label="Full name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
          <Field label="Email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Field label="Password" hint={mode === 'register' ? '(6+ characters)' : undefined} type="password" minLength={mode === 'register' ? 6 : undefined} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          {mode === 'register' && <>
            <Field label="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
            <Field label={role === 'farmer' ? 'Farm location' : 'City'} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
          </>}
          {mode === 'login' && <div className="login-links">
            <button type="button" className="login-link-button" onClick={() => setM('Password recovery is not set up yet. Please contact your administrator.', 'ok')}>Forgot password?</button>
          </div>}
          <Msg m={m} />
          <button className="btn" disabled={busy}>{busy ? (mode === 'login' ? 'Logging in…' : 'Creating…') : mode === 'login' ? 'Log in' : 'Create account'}</button>
          {role !== 'admin' && <p className="alt-link">{mode === 'login' ? 'New here? ' : 'Already registered? '}<button type="button" className="inline-form-link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setM(''); }}>{mode === 'login' ? 'Create an account' : 'Log in'}</button></p>}
          <p className="login-home-link"><Link to="/">Back to homepage</Link></p>
          <p className="login-admin-link">{role === 'admin'
            ? <button type="button" onClick={() => { setRole('farmer'); setQ({ role: 'farmer' }); }}>Farmer / Customer login</button>
            : <button type="button" onClick={() => { setRole('admin'); setQ({ role: 'admin' }); }}>Admin login</button>}
          </p>
        </form>
      </div>
    </section>
  );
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
