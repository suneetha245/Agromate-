
const KEY = 'agromate_token';

// Local development uses /api.
// Deployment uses the Render backend URL from Vercel environment variables.
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || '/api'
).replace(/\/$/, '');

export const getToken = () => localStorage.getItem(KEY);

export const setToken = (t) =>
  t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY);

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};

  if (getToken()) {
    headers.Authorization = `Bearer ${getToken()}`;
  }

  if (body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: form || (body ? JSON.stringify(body) : undefined),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.message || 'Something went wrong. Try again.');
  }

  return data;
}

export const money = (n) =>
  `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const when = (d) =>
  new Date(d).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
