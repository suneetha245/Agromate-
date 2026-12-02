// End-to-end API check. Start the server first, then run: node smoke-test.js
const B = process.env.API || 'http://localhost:5009/api';
const tag = Date.now();
let pass = 0, failN = 0;
const ok = (c, m) => { c ? pass++ : failN++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const call = async (method, url, token, body, raw) => {
  const r = await fetch(B + url, { method, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
  return { s: r.status, d: await r.json().catch(() => ({})) };
};
(async () => {
  const f = await call('POST', '/auth/register', null, { name: 'Farmer T', email: `f${tag}@t.io`, password: 'secret1', role: 'farmer' });
  ok(f.s === 201 && f.d.token, 'farmer registers');
  ok((await call('POST', '/auth/register', null, { name: 'x', email: `f${tag}@t.io`, password: 'secret1', role: 'farmer' })).s === 409, 'duplicate email rejected');
  ok((await call('POST', '/auth/register', null, { name: 'x', email: `a${tag}@t.io`, password: 'secret1', role: 'admin' })).s === 400, 'cannot self-register as admin');
  const c = await call('POST', '/auth/register', null, { name: 'Cust T', email: `c${tag}@t.io`, password: 'secret1', role: 'customer' });
  ok(c.s === 201, 'customer registers');
  ok((await call('POST', '/auth/login', null, { email: `f${tag}@t.io`, password: 'wrong' })).s === 401, 'bad password rejected');
  const a = await call('POST', '/auth/login', null, { email: 'admin@agromate.local', password: process.env.ADMIN_PASSWORD || 'ChangeMe123' });
  ok(a.s === 200 && a.d.user.role === 'admin', 'admin logs in');
  const [ft, ct, at] = [f.d.token, c.d.token, a.d.token];

  ok((await call('GET', '/farmer/products', ct)).s === 403, 'customer blocked from farmer routes');
  ok((await call('GET', '/admin/users', ft)).s === 403, 'farmer blocked from admin routes');
  ok((await call('GET', '/products')).s === 401, 'anonymous blocked');

  const rec = await call('POST', '/farmer/crop-recommend', ft, { nitrogen: 90, phosphorus: 42, potassium: 43, temperature: 21, humidity: 82, ph: 6.5, rainfall: 203 });
  ok(rec.s === 200 && rec.d.results[0].crop === 'rice', `crop recommendation (top: ${rec.d.results?.[0]?.crop} ${rec.d.results?.[0]?.score}%)`);
  ok((await call('GET', '/farmer/crop-history', ft)).d.length === 1, 'recommendation saved to history');
  ok((await call('POST', '/farmer/crop-recommend', ft, { nitrogen: 'abc' })).s === 400, 'invalid crop input rejected');

  const det = await call('POST', '/farmer/detect-disease', ft, null, new FormData());
  ok(det.s === 400, 'detect without image rejected');

  const p = await call('POST', '/farmer/products', ft, { name: 'Tomatoes', category: 'Vegetables', price: 40, unit: 'kg', stock: 10, description: 'Fresh' });
  ok(p.s === 201, 'farmer adds product');
  const pid = p.d._id;
  ok((await call('PUT', `/farmer/products/${pid}`, ft, { name: 'Tomatoes', category: 'Vegetables', price: 45, unit: 'kg', stock: 10 })).d.price === 45, 'farmer edits product');
  const list = await call('GET', '/products?search=toma', ct);
  ok(list.d.length === 1 && list.d[0].price === 45, 'customer browses and searches products');
  ok((await call('POST', '/cart', ct, { productId: pid, qty: 3 })).d.items[0].qty === 3, 'add to cart');
  ok((await call('POST', '/cart', ct, { productId: pid, qty: 20 })).s === 400, 'cart respects stock');
  ok((await call('PUT', `/cart/${pid}`, ct, { qty: 4 })).d.total === 180, 'update cart qty, total = 180');
  ok((await call('POST', '/orders', ct, { address: '' })).s === 400, 'checkout needs address');
  const ord = await call('POST', '/orders', ct, { address: '12 Farm Road' });
  ok(ord.s === 201 && ord.d.total === 180, 'order placed');
  ok((await call('GET', '/cart', ct)).d.items.length === 0, 'cart emptied after order');
  ok((await call('GET', '/farmer/products', ft)).d[0].stock === 6, 'stock reduced to 6');
  ok((await call('GET', '/farmer/orders', ft)).d.length === 1, 'farmer sees the order');

  ok((await call('GET', '/admin/stats', at)).d.farmers >= 1, 'admin stats');
  ok((await call('GET', '/admin/users?role=farmer', at)).d.some((u) => u.email === `f${tag}@t.io`), 'admin lists farmers');
  await call('PATCH', `/admin/users/${f.d.user.id}/status`, at, { active: false });
  ok((await call('GET', '/products', ct)).d.length === 0, 'deactivated farmer products hidden');
  ok((await call('POST', '/auth/login', null, { email: `f${tag}@t.io`, password: 'secret1' })).s === 403, 'deactivated farmer cannot log in');
  ok((await call('DELETE', `/admin/users/${f.d.user.id}`, at)).s === 200, 'admin deletes farmer');
  ok((await call('DELETE', `/admin/users/${c.d.user.id}`, at)).s === 200, 'admin deletes customer');
  console.log(`\n${pass} passed, ${failN} failed`);
  process.exit(failN ? 1 : 0);
})();
