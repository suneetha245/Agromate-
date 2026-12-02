import { createContext, useContext, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { api, getToken, setToken } from './api.js';
import { Home, Login } from './pages/Public.jsx';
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
  return <Ctx.Provider value={{ user, ready, login, logout }}>{children}</Ctx.Provider>;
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
  return (
    <header className="top">
      <Link to="/" className="brand">AgroMate</Link>
      <nav>
        {user ? (
          <>
            <Link to={`/${user.role}`}>{user.name} ({user.role})</Link>
            {!['customer', 'farmer'].includes(user.role) && <button className="ghost" onClick={() => { logout(); nav('/'); }}>Log out</button>}
          </>
        ) : (
          <>
            <Link to="/login">Log in</Link>
            <Link to="/register" className="btn small">Create account</Link>
          </>
        )}
      </nav>
    </header>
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
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Navigate to="/login?mode=register" replace />} />
            <Route path="/farmer" element={<Protected role="farmer"><Farmer /></Protected>} />
            <Route path="/customer" element={<Protected role="customer"><Customer /></Protected>} />
            <Route path="/admin" element={<Protected role="admin"><Admin /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </AuthProvider>
    </BrowserRouter>
  );
}
