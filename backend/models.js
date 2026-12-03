const mongoose = require('mongoose');
const { Schema, model } = mongoose;
const ref = (r) => ({ type: Schema.Types.ObjectId, ref: r });

exports.User = model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  passwordResetCodeHash: String,
  passwordResetExpires: Date,
  passwordResetAttempts: { type: Number, default: 0 },
  role: { type: String, enum: ['farmer', 'customer', 'admin'], required: true },
  phone: String,
  location: String,
  bankAccountHolder: String,
  bankName: String,
  bankAccountNumber: String,
  bankIfsc: String,
  farmerApprovalStatus: { type: String, enum: ['not_submitted', 'pending', 'approved', 'rejected'], default: 'not_submitted' },
  farmingType: String,
  verificationDocPath: String,
  verificationDocName: String,
  verificationDocMime: String,
  farmerApprovalMessage: String,
  farmerAppliedAt: Date,
  farmerReviewedAt: Date,
  farmerReviewedBy: ref('User'),
  active: { type: Boolean, default: true },
}, { timestamps: true }));

exports.Product = model('Product', new Schema({
  farmer: { ...ref('User'), required: true },
  name: { type: String, required: true, trim: true },
  category: { type: String, default: 'Other' },
  price: { type: Number, required: true, min: 0 },
  unit: { type: String, default: 'kg' },
  stock: { type: Number, required: true, min: 0 },
  available: { type: Boolean, default: true },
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
  requestedDeliveryDate: Date,
  total: Number,
  items: [{
    product: ref('Product'), farmer: ref('User'), name: String, price: Number, unit: String, qty: Number,
    deliveryStatus: { type: String, enum: ['received', 'packed', 'on_the_way', 'delivered', 'rejected'], default: 'received' },
    _id: false,
  }],
  paymentMethod: { type: String, enum: ['razorpay', 'cod'], default: 'razorpay' },
  paymentStatus: { type: String, enum: ['pending', 'processing', 'paid', 'review', 'due'], default: 'pending' },
  razorpayOrderId: { type: String, unique: true, sparse: true },
  razorpayPaymentId: String,
  payouts: [{ farmer: ref('User'), grossAmount: Number, commissionAmount: Number, amount: Number, status: { type: String, enum: ['pending', 'distributed'], default: 'pending' }, reference: String, distributedAt: Date }],
}, { timestamps: true }));

exports.Enquiry = model('Enquiry', new Schema({
  customer: { ...ref('User'), required: true },
  farmer: { ...ref('User'), required: true },
  product: { ...ref('Product'), required: true },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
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
