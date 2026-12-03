import { createContext, useContext, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { api, getToken, setToken } from './api.js';
import { Home, Login, Marketplace, ResetPassword } from './pages/Public.jsx';
import Farmer from './pages/Farmer.jsx';
import Customer from './pages/Customer.jsx';
import Admin from './pages/Admin.jsx';

const Ctx = createContext();
export const useAuth = () => useContext(Ctx);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    api('/auth/me').then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);
  const login = (d) => { setToken(d.token); setUser(d.user); };
  const logout = () => { setToken(null); setUser(null); };
  const updateUser = (nextUser) => setUser(nextUser);
  return <Ctx.Provider value={{ user, ready, login, logout, updateUser }}>{children}</Ctx.Provider>;
}

function Protected({ role, children }) {
  const { user, ready } = useAuth();
  if (!ready) return <p className="pad">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={`/${user.role}`} replace />;
  return children;
}

function Header() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  return (
    <header className="top">
      <Link to="/" className="brand">AgroMate</Link>
      <nav>
        {location.pathname === '/' && <a className="header-features" href="#home-features">Features</a>}
        {user ? (
          <>
            <Link className={['farmer', 'customer'].includes(user.role) ? `${user.role}-header-user` : ''} to={`/${user.role}`}>{user.name} ({user.role})</Link>
            {!['customer', 'farmer'].includes(user.role) && <button className="ghost" onClick={() => { logout(); nav('/'); }}>Log out</button>}
          </>
        ) : (
          <>
            <Link to="/login" className="header-login">Log in</Link>
            <Link to="/register" className="btn small">Create account</Link>
          </>
        )}
      </nav>
    </header>
  );
}

function HomeFooter() {
  const location = useLocation();
  if (location.pathname !== '/') return null;
  return (
    <footer className="site-footer">
      <div className="footer-grid">
        <div className="footer-about">
          <Link to="/" className="footer-brand">AgroMate</Link>
          <p>Bringing farmers, customers, and smarter agricultural tools together.</p>
        </div>
        <div><h2>Explore</h2><a href="/#home">About AgroMate</a><a href="/#home-features">Our Features</a></div>
        <div><h2>Information</h2><a href="#footer-contact">Contact Us</a><a href="#footer-privacy">Privacy Policy</a><a href="#footer-terms">Terms and Conditions</a></div>
        <div><h2>Social Media</h2><a href="#footer-social">Instagram</a><a href="#footer-social">Facebook</a><a href="#footer-social">YouTube</a></div>
      </div>
      <p className="footer-placeholder" id="footer-contact">Contact information, privacy and terms pages, and social profile links will be added here.</p>
      <span id="footer-privacy" /><span id="footer-terms" /><span id="footer-social" />
      <p className="footer-copyright">© {new Date().getFullYear()} AgroMate</p>
    </footer>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Header />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/marketplace" element={<Marketplace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/register" element={<Navigate to="/login?mode=register" replace />} />
            <Route path="/farmer" element={<Protected role="farmer"><Farmer /></Protected>} />
            <Route path="/customer" element={<Protected role="customer"><Customer /></Protected>} />
            <Route path="/admin" element={<Protected role="admin"><Admin /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <HomeFooter />
      </AuthProvider>
    </BrowserRouter>
  );
}
