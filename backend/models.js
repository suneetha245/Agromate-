const mongoose = require('mongoose');
const { Schema, model } = mongoose;
const ref = (r) => ({ type: Schema.Types.ObjectId, ref: r });

exports.User = model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['farmer', 'customer', 'admin'], required: true },
  phone: String,
  location: String,
  active: { type: Boolean, default: true },
}, { timestamps: true }));

exports.Product = model('Product', new Schema({
  farmer: { ...ref('User'), required: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, default: 'Other' },
  price: { type: Number, required: true, min: 0 },
  unit: { type: String, default: 'kg' },
  stock: { type: Number, required: true, min: 0 },
  description: String,
  imageUrl: String,
}, { timestamps: true }));

exports.Cart = model('Cart', new Schema({
  customer: { ...ref('User'), unique: true },
  items: [{ product: ref('Product'), qty: { type: Number, min: 1 }, _id: false }],
}));

exports.Order = model('Order', new Schema({
  customer: ref('User'),
  address: String,
  total: Number,
  items: [{ product: ref('Product'), farmer: ref('User'), name: String, price: Number, unit: String, qty: Number, _id: false }],
}, { timestamps: true }));

exports.CropRec = model('CropRec', new Schema({
  farmer: ref('User'), input: Object, results: [Object],
}, { timestamps: true }));

exports.Crop = model('Crop', new Schema({
  name: { type: String, required: true, trim: true, unique: true },
  soilTypes: { type: [String], required: true },
  seasons: { type: [String], required: true },
  description: { type: String, default: '' },
  imageUrl: String,
}, { timestamps: true }));

exports.Scheme = model('Scheme', new Schema({
  title: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true },
  details: { type: String, required: true, trim: true },
  eligibility: { type: String, default: '' },
  deadline: { type: Date, required: true },
  applicationUrl: { type: String, required: true, trim: true },
  imageUrl: String,
}, { timestamps: true }));

exports.Detection = model('Detection', new Schema({
  farmer: ref('User'), plant: String, healthy: Boolean, disease: String, confidence: Number,
  symptoms: String, treatment: [String], prevention: [String],
}, { timestamps: true }));
