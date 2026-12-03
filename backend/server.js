require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const Razorpay = require('razorpay');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { User, Product, Cart, Order, Enquiry, CropRec, Crop, Scheme, Detection } = require('./models');
const { recommend, FACTORS } = require('./crops');

const app = express();
app.use(cors());
app.use(express.json());
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
const verificationDir = path.join(__dirname, 'private', 'farmer-verifications');
fs.mkdirSync(verificationDir, { recursive: true });
const productUpload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${require('crypto').randomBytes(8).toString('hex')}${({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' })[file.mimetype] || ''}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => /^image\/(jpeg|png|webp)$/.test(file.mimetype)
    ? cb(null, true)
    : cb(new Error('Choose a JPG, PNG, or WebP image.')),
});
const productImageUpload = (req, res, next) => productUpload.single('image')(req, res, (error) => {
  if (!error) return next();
  const tooLarge = error.code === 'LIMIT_FILE_SIZE';
  res.status(tooLarge ? 413 : 400).json({ message: tooLarge ? 'Image must be 5 MB or smaller.' : error.message || 'Could not process the image upload.' });
});
const verificationUpload = multer({
  storage: multer.diskStorage({
    destination: verificationDir,
    filename: (req, file, cb) => cb(null, `${req.user._id}-${crypto.randomBytes(12).toString('hex')}${({ 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' })[file.mimetype] || ''}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^(application\/pdf|image\/(jpeg|png))$/.test(file.mimetype)),
});
const removeUpload = (imageUrl) => {
  if (!imageUrl?.startsWith('/uploads/')) return;
  fs.unlink(path.join(uploadsDir, path.basename(imageUrl)), () => {});
};
app.use('/uploads', express.static(uploadsDir));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  const duplicateCrop = e.code === 11000 && e.keyPattern?.name;
  const invalidData = e.name === 'ValidationError';
  res.status(e.status || (duplicateCrop ? 409 : invalidData ? 400 : 500)).json({ message: duplicateCrop ? 'A crop with this name already exists.' : e.message || 'Server error' });
});
const fail = (status, message) => Object.assign(new Error(message), { status });
const requestedDeliveryDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw fail(400, 'Choose a requested delivery date');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw fail(400, 'Enter a valid delivery date');
  const todayParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const today = `${todayParts.find((part) => part.type === 'year').value}-${todayParts.find((part) => part.type === 'month').value}-${todayParts.find((part) => part.type === 'day').value}`;
  if (value < today) throw fail(400, 'Delivery date cannot be in the past');
  return date;
};
const razorpayClient = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw fail(503, 'Razorpay is not configured on the server');
  return { client: new Razorpay({ key_id: keyId, key_secret: keySecret }), keyId, keySecret };
};

// ---------- auth middleware ----------
const sign = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role, phone: u.phone, location: u.location, farmerApprovalStatus: u.farmerApprovalStatus, farmerApprovalMessage: u.farmerApprovalMessage });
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
const approvedFarmer = (req, res, next) => {
  if (req.user.farmerApprovalStatus !== 'approved') return res.status(403).json({ message: 'Admin approval is required before you can list or sell products.' });
  next();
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

const sendPasswordResetEmail = async (email, code) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) throw fail(503, 'Password reset email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL in the backend environment.');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [email],
      subject: 'Your AgroMate password reset code',
      text: `Your AgroMate password reset code is ${code}. Enter it on the Reset Password screen within 10 minutes. If you did not request this code, you can ignore this email.`,
      html: `<p>Your AgroMate password reset code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>Enter this code on the Reset Password screen within 10 minutes. If you did not request this code, you can ignore this email.</p>`,
    }),
  });
  if (!response.ok) throw fail(502, 'Could not send the password reset email. Try again later.');
};

app.post('/api/auth/forgot-password', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email address');
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) throw fail(503, 'Password reset email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL in the backend environment.');
  const user = await User.findOne({ email });
  const message = 'If an account exists for this email, a password reset code has been sent.';
  if (!user) return res.json({ message });
  const code = String(crypto.randomInt(100000, 1000000));
  user.passwordResetCodeHash = crypto.createHash('sha256').update(code).digest('hex');
  user.passwordResetExpires = new Date(Date.now() + 10 * 60 * 1000);
  user.passwordResetAttempts = 0;
  await user.save();
  try {
    await sendPasswordResetEmail(user.email, code);
  } catch (error) {
    user.passwordResetCodeHash = undefined;
    user.passwordResetExpires = undefined;
    user.passwordResetAttempts = 0;
    await user.save();
    throw error;
  }
  res.json({ message });
}));

app.post('/api/auth/reset-password', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').trim();
  const password = String(req.body.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email address.');
  if (!/^\d{6}$/.test(code)) throw fail(400, 'Enter the 6-digit reset code from your email.');
  if (password.length < 6) throw fail(400, 'Password must be at least 6 characters.');
  const user = await User.findOne({ email, passwordResetExpires: { $gt: new Date() } });
  if (!user?.passwordResetCodeHash || user.passwordResetAttempts >= 5) throw fail(400, 'The reset code is invalid or expired. Request a new code.');
  const suppliedHash = crypto.createHash('sha256').update(code).digest();
  const storedHash = Buffer.from(user.passwordResetCodeHash, 'hex');
  if (storedHash.length !== suppliedHash.length || !crypto.timingSafeEqual(storedHash, suppliedHash)) {
    user.passwordResetAttempts += 1;
    if (user.passwordResetAttempts >= 5) {
      user.passwordResetCodeHash = undefined;
      user.passwordResetExpires = undefined;
    }
    await user.save();
    throw fail(400, user.passwordResetAttempts >= 5 ? 'Too many incorrect codes. Request a new code.' : 'That reset code is incorrect. Check the email and try again.');
  }
  user.password = await bcrypt.hash(password, 10);
  user.passwordResetCodeHash = undefined;
  user.passwordResetExpires = undefined;
  user.passwordResetAttempts = 0;
  await user.save();
  res.json({ message: 'Your password was reset. You can now log in with your new password.' });
}));

app.get('/api/auth/me', guard(), wrap(async (req, res) => res.json({ user: publicUser(req.user) })));

app.get('/api/profile', guard('farmer', 'customer'), wrap(async (req, res) => {
  const user = req.user;
  res.json({
    profile: {
      name: user.name, email: user.email, phone: user.phone || '', location: user.location || '', role: user.role,
      farmerApprovalStatus: user.farmerApprovalStatus || 'not_submitted',
      ...(user.role === 'farmer' && user.farmerApprovalStatus === 'approved' ? {
        bankAccountHolder: user.bankAccountHolder || '', bankName: user.bankName || '',
        bankAccountNumber: user.bankAccountNumber || '', bankIfsc: user.bankIfsc || '',
      } : {}),
    },
  });
}));
app.patch('/api/profile', guard('farmer', 'customer'), wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const phone = String(req.body.phone || '').trim();
  const location = String(req.body.location || '').trim();
  if (!name || !/^[\p{L}_ ]{2,}$/u.test(name)) throw fail(400, 'Name must contain at least 2 letters, spaces, or underscores only');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email address');
  const phoneDigits = phone.replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 15) throw fail(400, 'Phone number must contain 10 to 15 digits');
  if (!location || !/^[\p{L}_ ]+$/u.test(location)) throw fail(400, 'Location must contain letters, spaces, and underscores only');
  const emailOwner = await User.findOne({ email, _id: { $ne: req.user._id } }).select('_id');
  if (emailOwner) throw fail(409, 'That email address is already used by another account');
  req.user.name = name; req.user.email = email; req.user.phone = phone; req.user.location = location;
  if (req.user.role === 'farmer' && req.user.farmerApprovalStatus === 'approved') {
    const bankAccountHolder = String(req.body.bankAccountHolder || '').trim();
    const bankName = String(req.body.bankName || '').trim();
    const bankAccountNumber = String(req.body.bankAccountNumber || '').replace(/\s/g, '');
    const bankIfsc = String(req.body.bankIfsc || '').trim().toUpperCase();
    if (!bankAccountHolder || !bankName) throw fail(400, 'Enter the account holder name and bank name');
    if (!/^\d{9,18}$/.test(bankAccountNumber)) throw fail(400, 'Account number must contain 9 to 18 digits');
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankIfsc)) throw fail(400, 'Enter a valid 11-character IFSC code');
    req.user.bankAccountHolder = bankAccountHolder; req.user.bankName = bankName;
    req.user.bankAccountNumber = bankAccountNumber; req.user.bankIfsc = bankIfsc;
  }
  await req.user.save();
  res.json({ user: publicUser(req.user), profile: {
    name: req.user.name, email: req.user.email, phone: req.user.phone, location: req.user.location, role: req.user.role,
    farmerApprovalStatus: req.user.farmerApprovalStatus,
    ...(req.user.role === 'farmer' && req.user.farmerApprovalStatus === 'approved' ? {
      bankAccountHolder: req.user.bankAccountHolder, bankName: req.user.bankName,
      bankAccountNumber: req.user.bankAccountNumber, bankIfsc: req.user.bankIfsc,
    } : {}),
  } });
}));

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
const pickProduct = (b) => ({ name: b.name, category: b.category, price: b.price, unit: b.unit, stock: b.stock });
app.get('/api/farmer/approval', guard('farmer'), wrap(async (req, res) => res.json({
  status: req.user.farmerApprovalStatus || 'not_submitted',
  farmingType: req.user.farmingType || '',
  message: req.user.farmerApprovalMessage || '',
  submitted: !!req.user.verificationDocPath,
  appliedAt: req.user.farmerAppliedAt,
  reviewedAt: req.user.farmerReviewedAt,
})));
app.post('/api/farmer/approval', guard('farmer'), verificationUpload.single('document'), wrap(async (req, res) => {
  const farmingType = String(req.body.farmingType || '').trim();
  const discardNewDocument = () => { if (req.file?.path) fs.unlink(req.file.path, () => {}); };
  if (req.user.farmerApprovalStatus === 'approved') { discardNewDocument(); throw fail(409, 'Your farmer account is already approved'); }
  if (req.user.farmerApprovalStatus === 'pending') { discardNewDocument(); throw fail(409, 'Your verification is already waiting for admin review'); }
  if (!farmingType) { discardNewDocument(); throw fail(400, 'Select your type of farming'); }
  if (farmingType.length > 80) { discardNewDocument(); throw fail(400, 'Type of farming must be 80 characters or fewer'); }
  if (!req.file) throw fail(400, 'Upload a verification document as PDF, JPG, or PNG (up to 5 MB)');
  const previousDocument = req.user.verificationDocPath;
  req.user.farmingType = farmingType;
  req.user.verificationDocPath = path.basename(req.file.filename);
  req.user.verificationDocName = path.basename(req.file.originalname);
  req.user.verificationDocMime = req.file.mimetype;
  req.user.farmerApprovalStatus = 'pending';
  req.user.farmerApprovalMessage = '';
  req.user.farmerAppliedAt = new Date();
  req.user.farmerReviewedAt = undefined;
  req.user.farmerReviewedBy = undefined;
  try { await req.user.save(); } catch (err) { discardNewDocument(); throw err; }
  if (previousDocument) fs.unlink(path.join(verificationDir, path.basename(previousDocument)), () => {});
  res.status(201).json({ status: req.user.farmerApprovalStatus, message: 'Verification submitted for admin review.' });
}));
app.get('/api/farmer/products', guard('farmer'), wrap(async (req, res) =>
  res.json(await Product.find({ farmer: req.user._id }).sort('-createdAt'))));
app.post('/api/farmer/products', guard('farmer'), approvedFarmer, productImageUpload, wrap(async (req, res) => {
  const b = pickProduct(req.body);
  if (!b.name || b.price === '' || b.price == null || b.stock === '' || b.stock == null) throw fail(400, 'Name, price and stock are required');
  res.status(201).json(await Product.create({ ...b, imageUrl: req.file ? `/uploads/${req.file.filename}` : '', farmer: req.user._id }));
}));
app.put('/api/farmer/products/:id', guard('farmer'), approvedFarmer, productImageUpload, wrap(async (req, res) => {
  const current = await Product.findOne({ _id: req.params.id, farmer: req.user._id });
  if (!current) throw fail(404, 'Product not found');
  Object.assign(current, pickProduct(req.body));
  const previousImage = current.imageUrl;
  if (req.file) current.imageUrl = `/uploads/${req.file.filename}`;
  const p = await current.save();
  if (req.file) removeUpload(previousImage);
  res.json(p);
}));
app.patch('/api/farmer/products/:id/availability', guard('farmer'), approvedFarmer, wrap(async (req, res) => {
  if (typeof req.body.available !== 'boolean') throw fail(400, 'Choose available or not available');
  const product = await Product.findOneAndUpdate(
    { _id: req.params.id, farmer: req.user._id },
    { $set: { available: req.body.available } },
    { new: true, runValidators: true },
  );
  if (!product) throw fail(404, 'Product not found');
  res.json(product);
}));
app.delete('/api/farmer/products/:id', guard('farmer'), wrap(async (req, res) => {
  const p = await Product.findOneAndDelete({ _id: req.params.id, farmer: req.user._id });
  if (!p) throw fail(404, 'Product not found');
  removeUpload(p.imageUrl);
  await Cart.updateMany({}, { $pull: { items: { product: p._id } } });
  res.json({ ok: true });
}));
app.patch('/api/farmer/orders/:orderId/items/:productId/delivery', guard('farmer'), wrap(async (req, res) => {
  const allowed = ['received', 'packed', 'on_the_way', 'delivered'];
  if (!allowed.includes(req.body.status)) throw fail(400, 'Choose a valid delivery stage');
  const order = await Order.findOne({
    _id: req.params.orderId,
    paymentStatus: { $in: ['paid', 'due', 'review'] },
    items: { $elemMatch: { product: req.params.productId, farmer: req.user._id } },
  });
  if (!order) throw fail(404, 'Order item not found');
  const item = order.items.find((line) => String(line.product) === req.params.productId && String(line.farmer) === String(req.user._id));
  if (!item) throw fail(404, 'Order item not found');
  if (item.deliveryStatus === 'rejected') throw fail(409, 'This order item was rejected');
  item.deliveryStatus = req.body.status;
  await order.save();
  res.json({ ok: true, deliveryStatus: item.deliveryStatus });
}));
app.patch('/api/farmer/orders/:orderId/reject', guard('farmer'), wrap(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.orderId, paymentStatus: { $in: ['paid', 'due', 'review'] } });
  if (!order) throw fail(404, 'Order not found');
  const farmerItems = order.items.filter((item) => String(item.farmer) === String(req.user._id));
  if (!farmerItems.length) throw fail(404, 'This order does not contain your products');
  if (farmerItems.some((item) => item.deliveryStatus === 'delivered')) throw fail(409, 'An order with delivered items cannot be rejected');
  farmerItems.forEach((item) => { item.deliveryStatus = 'rejected'; });
  if (order.paymentMethod === 'razorpay') order.paymentStatus = 'review';
  await order.save();
  res.json({ ok: true });
}));
app.get('/api/farmer/orders', guard('farmer'), wrap(async (req, res) => {
  const orders = await Order.find({ 'items.farmer': req.user._id, paymentStatus: { $in: ['paid', 'due', 'review'] } }).populate('customer', 'name phone').sort('-createdAt');
  res.json(orders.map((o) => ({
    _id: o._id, createdAt: o.createdAt, address: o.address, requestedDeliveryDate: o.requestedDeliveryDate, customer: o.customer, paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
    hasPaymentAccount: Boolean(req.user.bankAccountHolder && req.user.bankName && req.user.bankAccountNumber && req.user.bankIfsc),
    items: o.items.filter((i) => String(i.farmer) === String(req.user._id)),
    payout: o.payouts.find((payout) => String(payout.farmer) === String(req.user._id)),
  })));
}));
app.get('/api/farmer/enquiries', guard('farmer'), wrap(async (req, res) => {
  res.json(await Enquiry.find({ farmer: req.user._id })
    .populate('customer', 'name phone location')
    .populate('product', 'name category')
    .sort('-createdAt'));
}));

// ---------- customer: browse, cart, orders ----------
app.get('/api/public/products', wrap(async (req, res) => {
  const activeFarmers = await User.find({ role: 'farmer', active: true, farmerApprovalStatus: 'approved' }).select('_id');
  const filter = { $or: [{ stock: { $gt: 0 } }, { available: false }], farmer: { $in: activeFarmers.map((f) => f._id) } };
  if (req.query.category) filter.category = req.query.category;
  if (req.query.search) filter.name = new RegExp(req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const products = await Product.find(filter)
    .populate('farmer', 'name location').sort('-createdAt').limit(24);
  res.json(products);
}));
app.get('/api/products', guard('customer'), wrap(async (req, res) => {
  const activeFarmers = await User.find({ role: 'farmer', active: true, farmerApprovalStatus: 'approved' }).select('_id');
  const q = { $or: [{ stock: { $gt: 0 } }, { available: false }], farmer: { $in: activeFarmers.map((f) => f._id) } };
  if (req.query.category) q.category = req.query.category;
  if (req.query.search) q.name = new RegExp(req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  res.json(await Product.find(q).populate('farmer', 'name location').sort('-createdAt'));
}));
app.post('/api/enquiries', guard('customer'), wrap(async (req, res) => {
  const product = await Product.findById(req.body.productId).populate('farmer', 'active farmerApprovalStatus');
  if (!product || !product.farmer?.active || product.farmer.farmerApprovalStatus !== 'approved') throw fail(404, 'This product is no longer available');
  const message = String(req.body.message || '').trim();
  if (!message) throw fail(400, 'Write your enquiry before sending');
  if (message.length > 1000) throw fail(400, 'Enquiry must be 1000 characters or fewer');
  const enquiry = await Enquiry.create({ customer: req.user._id, farmer: product.farmer._id, product: product._id, message });
  res.status(201).json({ ok: true, enquiryId: enquiry._id });
}));

const cartView = async (customer) => {
  const cart = await Cart.findOne({ customer }).populate({ path: 'items.product', populate: { path: 'farmer', select: 'name location farmerApprovalStatus' } });
  const items = (cart?.items || []).filter((i) => i.product);
  return { items, total: items.reduce((s, i) => s + i.product.price * i.qty, 0) };
};
app.get('/api/cart', guard('customer'), wrap(async (req, res) => res.json(await cartView(req.user._id))));
app.post('/api/cart', guard('customer'), wrap(async (req, res) => {
  const { productId } = req.body; const qty = Math.max(1, parseInt(req.body.qty) || 1);
  const p = await Product.findById(productId).populate('farmer', 'active farmerApprovalStatus');
  if (!p) throw fail(404, 'Product not found');
  if (!p.farmer?.active || p.farmer.farmerApprovalStatus !== 'approved') throw fail(400, 'This farmer is not approved to sell products');
  if (p.available === false) throw fail(400, `${p.name} is currently not available`);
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
  const p = await Product.findById(req.params.productId).populate('farmer', 'active farmerApprovalStatus');
  if (!p || !(qty >= 1)) throw fail(400, 'Invalid quantity');
  if (!p.farmer?.active || p.farmer.farmerApprovalStatus !== 'approved') throw fail(400, 'This farmer is not approved to sell products');
  if (p.available === false) throw fail(400, `${p.name} is currently not available`);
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
app.post('/api/orders/cash-on-delivery', guard('customer'), wrap(async (req, res) => {
  const address = (req.body.address || '').trim();
  if (!address) throw fail(400, 'Enter a delivery address');
  const deliveryDate = requestedDeliveryDate(req.body.requestedDeliveryDate);
  const { items } = await cartView(req.user._id);
  if (!items.length) throw fail(400, 'Your cart is empty');
  for (const i of items) {
    if (!i.product.farmer || i.product.farmer.farmerApprovalStatus !== 'approved') throw fail(400, `${i.product.name} is no longer listed by an approved farmer`);
    if (i.product.available === false) throw fail(400, `${i.product.name} is currently not available`);
    if (i.qty > i.product.stock) throw fail(400, `Only ${i.product.stock} ${i.product.unit} of ${i.product.name} left`);
  }
  const lines = items.map((i) => ({ product: i.product._id, farmer: i.product.farmer._id, name: i.product.name, price: i.product.price, unit: i.product.unit, qty: i.qty, deliveryStatus: 'received' }));
  const decremented = [];
  for (const line of lines) {
    const product = await Product.findOneAndUpdate(
      { _id: line.product, stock: { $gte: line.qty }, available: { $ne: false } },
      { $inc: { stock: -line.qty } },
      { new: true },
    );
    if (!product) {
      await Promise.all(decremented.map((productId) => Product.updateOne({ _id: productId }, { $inc: { stock: lines.find((item) => String(item.product) === String(productId)).qty } })));
      throw fail(409, `${line.name} stock changed during checkout. Please review your cart.`);
    }
    decremented.push(line.product);
  }
  const total = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  let order;
  try {
    order = await Order.create({ customer: req.user._id, address, requestedDeliveryDate: deliveryDate, items: lines, total, paymentMethod: 'cod', paymentStatus: 'due' });
  } catch (error) {
    await Promise.all(decremented.map((productId) => Product.updateOne({ _id: productId }, { $inc: { stock: lines.find((item) => String(item.product) === String(productId)).qty } })));
    throw error;
  }
  await Cart.updateOne({ customer: req.user._id }, { $set: { items: [] } });
  res.status(201).json({ ok: true, orderId: order._id, total: order.total });
}));

app.post('/api/payments/create-order', guard('customer'), wrap(async (req, res) => {
  const address = (req.body.address || '').trim();
  if (!address) throw fail(400, 'Enter a delivery address');
  const deliveryDate = requestedDeliveryDate(req.body.requestedDeliveryDate);
  const { items } = await cartView(req.user._id);
  if (!items.length) throw fail(400, 'Your cart is empty');
  for (const i of items) {
    if (!i.product.farmer || i.product.farmer.farmerApprovalStatus !== 'approved') throw fail(400, `${i.product.name} is no longer listed by an approved farmer`);
    if (i.product.available === false) throw fail(400, `${i.product.name} is currently not available`);
    if (i.qty > i.product.stock) throw fail(400, `Only ${i.product.stock} ${i.product.unit} of ${i.product.name} left`);
  }
  const lines = items.map((i) => ({ product: i.product._id, farmer: i.product.farmer._id, name: i.product.name, price: i.product.price, unit: i.product.unit, qty: i.qty, deliveryStatus: 'received' }));
  const amount = lines.reduce((sum, line) => sum + Math.round(line.price * 100) * line.qty, 0);
  if (amount < 100) throw fail(400, 'The minimum payment is ₹1.00');
  const { client, keyId } = razorpayClient();
  const receipt = `agro_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const gatewayOrder = await client.orders.create({ amount, currency: 'INR', receipt, notes: { customerId: String(req.user._id) } });
  const payoutAmounts = new Map();
  lines.forEach((line) => {
    const farmerId = String(line.farmer);
    payoutAmounts.set(farmerId, (payoutAmounts.get(farmerId) || 0) + Math.round(line.price * 100) * line.qty);
  });
  const order = await Order.create({
    customer: req.user._id, address, requestedDeliveryDate: deliveryDate, items: lines, total: amount / 100,
    paymentStatus: 'pending', razorpayOrderId: gatewayOrder.id,
    payouts: [...payoutAmounts].map(([farmer, grossPaise]) => {
      const commissionPaise = Math.round(grossPaise * 0.05);
      return { farmer, grossAmount: grossPaise / 100, commissionAmount: commissionPaise / 100, amount: (grossPaise - commissionPaise) / 100, status: 'pending' };
    }),
  });
  res.status(201).json({ orderId: gatewayOrder.id, amount, currency: 'INR', keyId, appOrderId: order._id, prefill: { name: req.user.name, email: req.user.email, contact: req.user.phone || '' } });
}));
app.post('/api/payments/verify', guard('customer'), wrap(async (req, res) => {
  const { razorpay_order_id: gatewayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
  if (!gatewayOrderId || !paymentId || !signature) throw fail(400, 'Payment verification details are incomplete');
  const order = await Order.findOne({ razorpayOrderId: gatewayOrderId, customer: req.user._id });
  if (!order) throw fail(404, 'Payment order not found');
  const { client, keySecret } = razorpayClient();
  const expectedSignature = crypto.createHmac('sha256', keySecret).update(`${order.razorpayOrderId}|${paymentId}`).digest();
  const suppliedSignature = Buffer.from(signature, 'hex');
  if (suppliedSignature.length !== expectedSignature.length || !crypto.timingSafeEqual(suppliedSignature, expectedSignature)) throw fail(400, 'Payment signature verification failed');
  if (order.paymentStatus === 'paid') return res.json({ ok: true, orderId: order._id });
  if (order.paymentStatus !== 'pending') throw fail(409, 'This payment is already being processed. Contact support if the order does not appear.');

  let payment = await client.payments.fetch(paymentId);
  if (payment.order_id !== order.razorpayOrderId || payment.amount !== Math.round(order.total * 100) || payment.currency !== 'INR') throw fail(400, 'The payment does not match this order');
  if (payment.status === 'authorized') payment = await client.payments.capture(paymentId, payment.amount, payment.currency);
  if (payment.status !== 'captured') throw fail(400, 'Payment has not been captured yet. Please try again shortly.');

  const claimed = await Order.findOneAndUpdate({ _id: order._id, paymentStatus: 'pending' }, { $set: { paymentStatus: 'processing' } }, { new: true });
  if (!claimed) throw fail(409, 'This payment is already being processed');
  const decremented = [];
  for (const line of order.items) {
    const product = await Product.findOneAndUpdate(
      { _id: line.product, stock: { $gte: line.qty }, available: { $ne: false } },
      { $inc: { stock: -line.qty } },
      { new: true },
    );
    if (!product) {
      await Promise.all(decremented.map((productId) => Product.updateOne({ _id: productId }, { $inc: { stock: order.items.find((x) => String(x.product) === String(productId)).qty } })));
      order.paymentStatus = 'review'; order.razorpayPaymentId = paymentId; await order.save();
      throw fail(409, 'Payment was captured, but product stock changed during checkout. The admin must review this payment.');
    }
    decremented.push(line.product);
  }
  const cart = await Cart.findOne({ customer: req.user._id });
  if (cart) {
    for (const line of order.items) {
      const cartLine = cart.items.find((item) => String(item.product) === String(line.product));
      if (!cartLine) continue;
      if (cartLine.qty <= line.qty) cart.items.pull({ product: line.product });
      else cartLine.qty -= line.qty;
    }
    await cart.save();
  }
  order.paymentStatus = 'paid'; order.razorpayPaymentId = paymentId; await order.save();
  res.json({ ok: true, orderId: order._id });
}));
app.get('/api/orders', guard('customer'), wrap(async (req, res) =>
  res.json(await Order.find({ customer: req.user._id, paymentStatus: { $in: ['paid', 'due', 'review'] } }).select('createdAt total items address requestedDeliveryDate paymentStatus paymentMethod').sort('-createdAt'))));

// ---------- admin ----------
app.get('/api/admin/stats', guard('admin'), wrap(async (req, res) => {
  const [farmers, customers, products, orders] = await Promise.all([
    User.countDocuments({ role: 'farmer' }), User.countDocuments({ role: 'customer' }),
    Product.countDocuments(), Order.countDocuments({ paymentStatus: 'paid' }),
  ]);
  res.json({ farmers, customers, products, orders });
}));
app.get('/api/admin/farmer-applications', guard('admin'), wrap(async (req, res) => {
  const filter = { role: 'farmer', verificationDocPath: { $exists: true, $ne: '' } };
  if (req.query.status && req.query.status !== 'all') filter.farmerApprovalStatus = req.query.status;
  res.json(await User.find(filter)
    .select('name email phone location farmingType verificationDocName verificationDocMime farmerApprovalStatus farmerApprovalMessage farmerAppliedAt farmerReviewedAt')
    .sort('-farmerAppliedAt'));
}));
app.get('/api/admin/farmer-applications/:id/document', guard('admin'), wrap(async (req, res) => {
  const farmer = await User.findOne({ _id: req.params.id, role: 'farmer', verificationDocPath: { $exists: true, $ne: '' } });
  if (!farmer) throw fail(404, 'Verification document not found');
  const documentPath = path.join(verificationDir, path.basename(farmer.verificationDocPath));
  res.type(farmer.verificationDocMime || 'application/octet-stream');
  const extension = farmer.verificationDocMime === 'application/pdf' ? '.pdf' : farmer.verificationDocMime === 'image/png' ? '.png' : '.jpg';
  res.setHeader('Content-Disposition', `inline; filename="farmer-verification${extension}"`);
  res.sendFile(documentPath, (err) => { if (err && !res.headersSent) res.status(404).json({ message: 'Verification document could not be opened' }); });
}));
app.patch('/api/admin/farmer-applications/:id', guard('admin'), wrap(async (req, res) => {
  const status = req.body.status;
  const message = String(req.body.message || '').trim();
  if (!['approved', 'rejected'].includes(status)) throw fail(400, 'Choose approve or reject');
  if (status === 'rejected' && !message) throw fail(400, 'Enter a rejection reason for the farmer');
  const farmer = await User.findOne({ _id: req.params.id, role: 'farmer', farmerApprovalStatus: 'pending', verificationDocPath: { $exists: true, $ne: '' } });
  if (!farmer) throw fail(404, 'Pending farmer application not found');
  farmer.farmerApprovalStatus = status;
  farmer.farmerApprovalMessage = status === 'rejected' ? message : 'Your farmer account has been approved. You can now list products for sale.';
  farmer.farmerReviewedAt = new Date();
  farmer.farmerReviewedBy = req.user._id;
  await farmer.save();
  res.json({ id: farmer._id, status: farmer.farmerApprovalStatus, message: farmer.farmerApprovalMessage });
}));
app.get('/api/admin/payments', guard('admin'), wrap(async (req, res) => {
  res.json(await Order.find({ paymentStatus: { $in: ['paid', 'review', 'processing'] } })
    .populate('customer', 'name email')
    .populate('payouts.farmer', 'name email phone location bankAccountHolder bankName bankAccountNumber bankIfsc')
    .sort('-createdAt'));
}));
app.patch('/api/admin/payments/:orderId/payouts/:payoutId', guard('admin'), wrap(async (req, res) => {
  const reference = String(req.body.reference || '').trim();
  if (!reference) throw fail(400, 'Enter the bank transfer or payout reference');
  const pendingOrder = await Order.findOne({ _id: req.params.orderId, paymentStatus: 'paid', 'payouts._id': req.params.payoutId, 'payouts.status': 'pending' })
    .populate('payouts.farmer', 'bankAccountHolder bankName bankAccountNumber bankIfsc');
  const pendingPayout = pendingOrder?.payouts.id(req.params.payoutId);
  const farmer = pendingPayout?.farmer;
  if (!pendingPayout) throw fail(404, 'Pending farmer payout not found');
  if (!farmer?.bankAccountHolder || !farmer.bankName || !farmer.bankAccountNumber || !farmer.bankIfsc) throw fail(400, 'The farmer must add complete bank details in their profile before payout');
  const order = await Order.findOneAndUpdate(
    { _id: req.params.orderId, paymentStatus: 'paid', 'payouts._id': req.params.payoutId, 'payouts.status': 'pending' },
    { $set: { 'payouts.$.status': 'distributed', 'payouts.$.reference': reference, 'payouts.$.distributedAt': new Date() } },
    { new: true },
  ).populate('payouts.farmer', 'name email phone location bankAccountHolder bankName bankAccountNumber bankIfsc');
  if (!order) throw fail(404, 'Pending farmer payout not found');
  res.json(order);
}));
app.get('/api/admin/users', guard('admin'), wrap(async (req, res) => {
  const role = ['farmer', 'customer'].includes(req.query.role) ? req.query.role : { $in: ['farmer', 'customer'] };
  res.json(await User.find({ role }).select('name email role phone location active createdAt farmerApprovalStatus').sort('-createdAt'));
}));
app.get('/api/admin/crops', guard('admin'), wrap(async (req, res) => res.json(await Crop.find().sort('name'))));
app.post('/api/admin/crops', guard('admin'), productImageUpload, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const soilTypes = [...new Set([].concat(req.body.soilTypes || []).map((x) => String(x).trim()).filter(Boolean))];
  const seasons = [...new Set([].concat(req.body.seasons || []).map((x) => String(x).trim()).filter(Boolean))];
  if (!name || !soilTypes.length || !seasons.length) throw fail(400, 'Enter a crop name and select at least one soil type and season');
  res.status(201).json(await Crop.create({ name, soilTypes, seasons, description: String(req.body.description || '').trim(), imageUrl: req.file ? `/uploads/${req.file.filename}` : '' }));
}));
app.put('/api/admin/crops/:id', guard('admin'), productImageUpload, wrap(async (req, res) => {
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
app.post('/api/admin/schemes', guard('admin'), productImageUpload, wrap(async (req, res) => res.status(201).json(await Scheme.create({ ...schemeBody(req.body), imageUrl: req.file ? `/uploads/${req.file.filename}` : '' }))));
app.put('/api/admin/schemes/:id', guard('admin'), productImageUpload, wrap(async (req, res) => {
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
    if (u.verificationDocPath) fs.unlink(path.join(verificationDir, path.basename(u.verificationDocPath)), () => {});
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
