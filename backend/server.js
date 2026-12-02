require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { User, Product, Cart, Order, CropRec, Crop, Scheme, Detection } = require('./models');
const { recommend, FACTORS } = require('./crops');

const app = express();
app.use(cors());
app.use(express.json());
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
const productUpload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${require('crypto').randomBytes(8).toString('hex')}${({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' })[file.mimetype] || ''}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
});
const removeUpload = (imageUrl) => {
  if (!imageUrl?.startsWith('/uploads/')) return;
  fs.unlink(path.join(uploadsDir, path.basename(imageUrl)), () => {});
};
app.use('/uploads', express.static(uploadsDir));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(e.status || 500).json({ message: e.message || 'Server error' });
});
const fail = (status, message) => Object.assign(new Error(message), { status });

// ---------- auth middleware ----------
const sign = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role, phone: u.phone, location: u.location });
// verifies the JWT, loads the user and enforces the allowed roles
const guard = (...roles) => (req, res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  (async () => {
    let payload;
    try { payload = jwt.verify(token, process.env.JWT_SECRET); } catch { throw fail(401, 'Please log in again'); }
    const user = await User.findById(payload.id);
    if (!user) throw fail(401, 'Account no longer exists');
    if (!user.active) throw fail(403, 'Your account has been deactivated by an admin');
    if (roles.length && !roles.includes(user.role)) throw fail(403, 'Not allowed for your role');
    req.user = user;
    next();
  })().catch((e) => res.status(e.status || 500).json({ message: e.message }));
};

// ---------- auth routes ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, password, role, phone, location } = req.body;
  if (!name || !email || !password) throw fail(400, 'Name, email and password are required');
  if (!['farmer', 'customer'].includes(role)) throw fail(400, 'Choose farmer or customer');
  if (password.length < 6) throw fail(400, 'Password must be at least 6 characters');
  if (await User.findOne({ email: email.toLowerCase() })) throw fail(409, 'An account with this email already exists');
  const user = await User.create({ name, email, role, phone, location, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user), user: publicUser(user) });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const { email, password, role } = req.body;
  const user = await User.findOne({ email: (email || '').toLowerCase() });
  if (!user) throw fail(401, 'Email not found. Check the address or create an account.');
  if (!(await bcrypt.compare(password || '', user.password))) throw fail(401, 'Incorrect password. Please try again.');
  if (role && user.role !== role) throw fail(403, `This account is registered as a ${user.role}. Choose the ${user.role} login instead.`);
  if (!user.active) throw fail(403, 'Your account has been deactivated by an admin');
  res.json({ token: sign(user), user: publicUser(user) });
}));

app.get('/api/auth/me', guard(), wrap(async (req, res) => res.json({ user: publicUser(req.user) })));

// ---------- farmer: crop recommendation ----------
app.post('/api/farmer/crop-recommend', guard('farmer'), wrap(async (req, res) => {
  const input = {};
  for (const f of FACTORS) {
    const v = Number(req.body[f]);
    if (req.body[f] === '' || req.body[f] == null || Number.isNaN(v)) throw fail(400, `Enter a number for ${f}`);
    input[f] = v;
  }
  if (input.ph < 0 || input.ph > 14) throw fail(400, 'pH must be between 0 and 14');
  if (input.humidity < 0 || input.humidity > 100) throw fail(400, 'Humidity must be between 0 and 100');
  const results = recommend(input);
  await CropRec.create({ farmer: req.user._id, input, results });
  res.json({ results });
}));
app.get('/api/farmer/crop-history', guard('farmer'), wrap(async (req, res) =>
  res.json(await CropRec.find({ farmer: req.user._id }).sort('-createdAt').limit(10))));
app.get('/api/farmer/crops', guard('farmer'), wrap(async (req, res) => {
  const filter = {};
  if (req.query.soil) filter.soilTypes = req.query.soil;
  if (req.query.season) filter.seasons = req.query.season;
  res.json(await Crop.find(filter).sort('name'));
}));
app.get('/api/farmer/schemes', guard('farmer'), wrap(async (req, res) => {
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  if (req.query.status === 'open') filter.deadline = { $gte: new Date(new Date().setHours(0, 0, 0, 0)) };
  if (req.query.status === 'closed') filter.deadline = { $lt: new Date(new Date().setHours(0, 0, 0, 0)) };
  res.json(await Scheme.find(filter).sort('deadline'));
}));

// ---------- farmer: disease detection (Gemini) ----------
async function askGemini(mimeType, base64) {
  if (!process.env.GEMINI_API_KEY) throw fail(503, 'GEMINI_API_KEY is not set on the server');
  const models = [...new Set([process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'])];
  const prompt = `You are an expert plant pathologist. Examine this plant photo and reply with JSON only:
{"plant": string (plant/crop name, or "Unknown" if the image is not a plant),
 "healthy": boolean,
 "disease": string (disease or pest name, "None" if healthy, "Unknown" if the image is unusable),
 "confidence": number 0-100,
 "symptoms": string (what you can see that supports the diagnosis),
 "treatment": string[] (practical steps a farmer can take),
 "prevention": string[] (how to prevent recurrence)}`;
  let lastError = '';
  for (const model of models) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let r;
    try {
      r = await fetch(`${process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com'}/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data: base64 } }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 700 },
        }),
      });
    } catch (err) {
      lastError = err.name === 'AbortError' ? `${model} timed out after 20 seconds` : err.message;
      if (models.indexOf(model) < models.length - 1) continue;
      throw fail(504, `Gemini analysis timed out. Please try again. ${lastError}`);
    } finally { clearTimeout(timeout); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      lastError = j.error?.message || r.statusText;
      if (models.indexOf(model) < models.length - 1 && (r.status === 503 || /high demand|overload|temporar/i.test(lastError))) continue;
      throw fail(502, `Gemini error: ${lastError}`);
    }
    const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
    try { return JSON.parse(text.replace(/```json|```/g, '').trim()); }
    catch { throw fail(502, 'Gemini returned an unreadable answer, try again'); }
  }
  throw fail(503, `Gemini models are temporarily busy. Try again shortly. ${lastError}`);
}

app.post('/api/farmer/detect-disease', guard('farmer'), upload.single('image'), wrap(async (req, res) => {
  if (!req.file) throw fail(400, 'Attach a plant photo');
  if (!/^image\/(jpeg|png|webp)$/.test(req.file.mimetype)) throw fail(400, 'Use a JPG, PNG or WebP image');
  const d = await askGemini(req.file.mimetype, req.file.buffer.toString('base64'));
  const doc = await Detection.create({
    farmer: req.user._id, plant: d.plant, healthy: !!d.healthy, disease: d.disease,
    confidence: Number(d.confidence) || 0, symptoms: d.symptoms,
    treatment: [].concat(d.treatment || []), prevention: [].concat(d.prevention || []),
  });
  res.json(doc);
}));
app.get('/api/farmer/detections', guard('farmer'), wrap(async (req, res) =>
  res.json(await Detection.find({ farmer: req.user._id }).sort('-createdAt').limit(20))));

// ---------- farmer: products & orders ----------
const pickProduct = (b) => ({ name: b.name, category: b.category, price: b.price, unit: b.unit, stock: b.stock, description: b.description });
app.get('/api/farmer/products', guard('farmer'), wrap(async (req, res) =>
  res.json(await Product.find({ farmer: req.user._id }).sort('-createdAt'))));
app.post('/api/farmer/products', guard('farmer'), productUpload.single('image'), wrap(async (req, res) => {
  const b = pickProduct(req.body);
  if (!b.name || b.price === '' || b.price == null || b.stock === '' || b.stock == null) throw fail(400, 'Name, price and stock are required');
  res.status(201).json(await Product.create({ ...b, imageUrl: req.file ? `/uploads/${req.file.filename}` : '', farmer: req.user._id }));
}));
app.put('/api/farmer/products/:id', guard('farmer'), productUpload.single('image'), wrap(async (req, res) => {
  const current = await Product.findOne({ _id: req.params.id, farmer: req.user._id });
  if (!current) throw fail(404, 'Product not found');
  Object.assign(current, pickProduct(req.body));
  const previousImage = current.imageUrl;
  if (req.file) current.imageUrl = `/uploads/${req.file.filename}`;
  const p = await current.save();
  if (req.file) removeUpload(previousImage);
  res.json(p);
}));
app.delete('/api/farmer/products/:id', guard('farmer'), wrap(async (req, res) => {
  const p = await Product.findOneAndDelete({ _id: req.params.id, farmer: req.user._id });
  if (!p) throw fail(404, 'Product not found');
  removeUpload(p.imageUrl);
  await Cart.updateMany({}, { $pull: { items: { product: p._id } } });
  res.json({ ok: true });
}));
app.get('/api/farmer/orders', guard('farmer'), wrap(async (req, res) => {
  const orders = await Order.find({ 'items.farmer': req.user._id }).populate('customer', 'name phone').sort('-createdAt');
  res.json(orders.map((o) => ({
    _id: o._id, createdAt: o.createdAt, address: o.address, customer: o.customer,
    items: o.items.filter((i) => String(i.farmer) === String(req.user._id)),
  })));
}));

// ---------- customer: browse, cart, orders ----------
app.get('/api/public/products', wrap(async (req, res) => {
  const activeFarmers = await User.find({ role: 'farmer', active: true }).select('_id');
  const filter = { stock: { $gt: 0 }, farmer: { $in: activeFarmers.map((f) => f._id) } };
  if (req.query.category) filter.category = req.query.category;
  if (req.query.search) filter.name = new RegExp(req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const products = await Product.find(filter)
    .populate('farmer', 'name location').sort('-createdAt').limit(24);
  res.json(products);
}));
app.get('/api/products', guard('customer'), wrap(async (req, res) => {
  const activeFarmers = await User.find({ role: 'farmer', active: true }).select('_id');
  const q = { stock: { $gt: 0 }, farmer: { $in: activeFarmers.map((f) => f._id) } };
  if (req.query.category) q.category = req.query.category;
  if (req.query.search) q.name = new RegExp(req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  res.json(await Product.find(q).populate('farmer', 'name location').sort('-createdAt'));
}));

const cartView = async (customer) => {
  const cart = await Cart.findOne({ customer }).populate({ path: 'items.product', populate: { path: 'farmer', select: 'name' } });
  const items = (cart?.items || []).filter((i) => i.product);
  return { items, total: items.reduce((s, i) => s + i.product.price * i.qty, 0) };
};
app.get('/api/cart', guard('customer'), wrap(async (req, res) => res.json(await cartView(req.user._id))));
app.post('/api/cart', guard('customer'), wrap(async (req, res) => {
  const { productId } = req.body; const qty = Math.max(1, parseInt(req.body.qty) || 1);
  const p = await Product.findById(productId);
  if (!p) throw fail(404, 'Product not found');
  const cart = (await Cart.findOne({ customer: req.user._id })) || new Cart({ customer: req.user._id, items: [] });
  const line = cart.items.find((i) => String(i.product) === String(p._id));
  const newQty = (line?.qty || 0) + qty;
  if (newQty > p.stock) throw fail(400, `Only ${p.stock} ${p.unit} of ${p.name} in stock`);
  if (line) line.qty = newQty; else cart.items.push({ product: p._id, qty });
  await cart.save();
  res.json(await cartView(req.user._id));
}));
app.put('/api/cart/:productId', guard('customer'), wrap(async (req, res) => {
  const qty = parseInt(req.body.qty);
  const p = await Product.findById(req.params.productId);
  if (!p || !(qty >= 1)) throw fail(400, 'Invalid quantity');
  if (qty > p.stock) throw fail(400, `Only ${p.stock} ${p.unit} of ${p.name} in stock`);
  const cart = await Cart.findOne({ customer: req.user._id });
  const line = cart?.items.find((i) => String(i.product) === String(p._id));
  if (!line) throw fail(404, 'Item is not in your cart');
  line.qty = qty;
  await cart.save();
  res.json(await cartView(req.user._id));
}));
app.delete('/api/cart/:productId', guard('customer'), wrap(async (req, res) => {
  await Cart.updateOne({ customer: req.user._id }, { $pull: { items: { product: req.params.productId } } });
  res.json(await cartView(req.user._id));
}));
app.post('/api/orders', guard('customer'), wrap(async (req, res) => {
  const address = (req.body.address || '').trim();
  if (!address) throw fail(400, 'Enter a delivery address');
  const { items } = await cartView(req.user._id);
  if (!items.length) throw fail(400, 'Your cart is empty');
  for (const i of items) if (i.qty > i.product.stock) throw fail(400, `Only ${i.product.stock} ${i.product.unit} of ${i.product.name} left`);
  const lines = items.map((i) => ({ product: i.product._id, farmer: i.product.farmer._id, name: i.product.name, price: i.product.price, unit: i.product.unit, qty: i.qty }));
  for (const l of lines) await Product.updateOne({ _id: l.product }, { $inc: { stock: -l.qty } });
  const order = await Order.create({ customer: req.user._id, address, items: lines, total: lines.reduce((s, l) => s + l.price * l.qty, 0) });
  await Cart.updateOne({ customer: req.user._id }, { $set: { items: [] } });
  res.status(201).json(order);
}));
app.get('/api/orders', guard('customer'), wrap(async (req, res) =>
  res.json(await Order.find({ customer: req.user._id }).sort('-createdAt'))));

// ---------- admin ----------
app.get('/api/admin/stats', guard('admin'), wrap(async (req, res) => {
  const [farmers, customers, products, orders] = await Promise.all([
    User.countDocuments({ role: 'farmer' }), User.countDocuments({ role: 'customer' }),
    Product.countDocuments(), Order.countDocuments(),
  ]);
  res.json({ farmers, customers, products, orders });
}));
app.get('/api/admin/users', guard('admin'), wrap(async (req, res) => {
  const role = ['farmer', 'customer'].includes(req.query.role) ? req.query.role : { $in: ['farmer', 'customer'] };
  res.json(await User.find({ role }).select('-password').sort('-createdAt'));
}));
app.get('/api/admin/crops', guard('admin'), wrap(async (req, res) => res.json(await Crop.find().sort('name'))));
app.post('/api/admin/crops', guard('admin'), productUpload.single('image'), wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const soilTypes = [...new Set([].concat(req.body.soilTypes || []).map((x) => String(x).trim()).filter(Boolean))];
  const seasons = [...new Set([].concat(req.body.seasons || []).map((x) => String(x).trim()).filter(Boolean))];
  if (!name || !soilTypes.length || !seasons.length) throw fail(400, 'Enter a crop name and select at least one soil type and season');
  res.status(201).json(await Crop.create({ name, soilTypes, seasons, description: String(req.body.description || '').trim(), imageUrl: req.file ? `/uploads/${req.file.filename}` : '' }));
}));
app.put('/api/admin/crops/:id', guard('admin'), productUpload.single('image'), wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const soilTypes = [...new Set([].concat(req.body.soilTypes || []).map((x) => String(x).trim()).filter(Boolean))];
  const seasons = [...new Set([].concat(req.body.seasons || []).map((x) => String(x).trim()).filter(Boolean))];
  if (!name || !soilTypes.length || !seasons.length) throw fail(400, 'Enter a crop name and select at least one soil type and season');
  const crop = await Crop.findById(req.params.id);
  if (!crop) throw fail(404, 'Crop not found');
  const previousImage = crop.imageUrl;
  Object.assign(crop, { name, soilTypes, seasons, description: String(req.body.description || '').trim() });
  if (req.file) crop.imageUrl = `/uploads/${req.file.filename}`;
  await crop.save();
  if (req.file) removeUpload(previousImage);
  res.json(crop);
}));
app.delete('/api/admin/crops/:id', guard('admin'), wrap(async (req, res) => {
  const crop = await Crop.findByIdAndDelete(req.params.id);
  if (!crop) throw fail(404, 'Crop not found');
  removeUpload(crop.imageUrl);
  res.json({ ok: true });
}));
const schemeBody = (body) => {
  const title = String(body.title || '').trim();
  const category = String(body.category || '').trim();
  const details = String(body.details || '').trim();
  const eligibility = String(body.eligibility || '').trim();
  const deadline = new Date(body.deadline);
  const applicationUrl = String(body.applicationUrl || '').trim();
  if (!title || !category || !details || !body.deadline || Number.isNaN(deadline.getTime())) throw fail(400, 'Enter a title, category, details and valid deadline');
  if (!/^https?:\/\//i.test(applicationUrl)) throw fail(400, 'Application link must start with http:// or https://');
  return { title, category, details, eligibility, deadline, applicationUrl };
};
app.get('/api/admin/schemes', guard('admin'), wrap(async (req, res) => res.json(await Scheme.find().sort('deadline'))));
app.post('/api/admin/schemes', guard('admin'), productUpload.single('image'), wrap(async (req, res) => res.status(201).json(await Scheme.create({ ...schemeBody(req.body), imageUrl: req.file ? `/uploads/${req.file.filename}` : '' }))));
app.put('/api/admin/schemes/:id', guard('admin'), productUpload.single('image'), wrap(async (req, res) => {
  const scheme = await Scheme.findById(req.params.id);
  if (!scheme) throw fail(404, 'Scheme not found');
  const previousImage = scheme.imageUrl;
  Object.assign(scheme, schemeBody(req.body));
  if (req.file) scheme.imageUrl = `/uploads/${req.file.filename}`;
  await scheme.save();
  if (req.file) removeUpload(previousImage);
  res.json(scheme);
}));
app.delete('/api/admin/schemes/:id', guard('admin'), wrap(async (req, res) => {
  const scheme = await Scheme.findByIdAndDelete(req.params.id);
  if (!scheme) throw fail(404, 'Scheme not found');
  removeUpload(scheme.imageUrl);
  res.json({ ok: true });
}));
app.patch('/api/admin/users/:id/status', guard('admin'), wrap(async (req, res) => {
  const u = await User.findOneAndUpdate({ _id: req.params.id, role: { $ne: 'admin' } }, { active: !!req.body.active }, { new: true });
  if (!u) throw fail(404, 'User not found');
  const { password, ...safe } = u.toObject();
  res.json(safe);
}));
app.delete('/api/admin/users/:id', guard('admin'), wrap(async (req, res) => {
  const u = await User.findOneAndDelete({ _id: req.params.id, role: { $ne: 'admin' } });
  if (!u) throw fail(404, 'User not found');
  if (u.role === 'farmer') {
    const ids = (await Product.find({ farmer: u._id }).select('_id')).map((p) => p._id);
    await Product.deleteMany({ farmer: u._id });
    await Cart.updateMany({}, { $pull: { items: { product: { $in: ids } } } });
    await Promise.all([CropRec.deleteMany({ farmer: u._id }), Detection.deleteMany({ farmer: u._id })]);
  } else await Cart.deleteMany({ customer: u._id });
  res.json({ ok: true });
}));

// ---------- serve built frontend in production ----------
const dist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// ---------- start ----------
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase();
  if (!email || !process.env.ADMIN_PASSWORD) return;
  if (await User.findOne({ role: 'admin' })) return;
  await User.create({ name: process.env.ADMIN_NAME || 'Admin', email, role: 'admin', password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 10) });
  console.log(`Admin account created: ${email}`);
}
(async () => {
  if (!process.env.JWT_SECRET) { console.error('Set JWT_SECRET in backend/.env'); process.exit(1); }
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/agromate');
  await seedAdmin();
  const port = process.env.PORT || 5009;
  app.listen(port, () => console.log(`AgroMate API running on http://localhost:${port}`));
})().catch((e) => { console.error('Startup failed:', e.message); process.exit(1); });
