const mongoose = require('mongoose');
const crypto = require('crypto');

const { Schema, Types } = mongoose;
const ref = (model) => ({ type: Schema.Types.ObjectId, ref: model });

// All money is stored as integers in OLD ouguiya (MRO). 1 new ouguiya (MRU) = 10 MRO,
// so a whole number of MRO can represent every price without fractions.
const money = { type: Number, validate: { validator: (v) => v === null || v === undefined || Number.isInteger(v), message: 'amount must be an integer (old ouguiya)' } };

// ---------- Merchant (the shop) ----------
const merchantSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true },
    shopName: { type: String, default: '' },
    currencyDisplay: { type: String, enum: ['MRU', 'MRO'], default: 'MRO' },
    plan: { type: String, enum: ['free', 'pro'], default: 'free' },
    settings: {
      notifyCustomerAfterEntry: { type: Boolean, default: false },
      readConfirmationAloud: { type: Boolean, default: false },
      unusualAmountWarning: { type: Boolean, default: true },
      monthlyStatementAuto: { type: Boolean, default: false },
      badDebtSuggestAfterDays: { type: Number, default: 90 },
    },
  },
  { timestamps: true }
);

// ---------- Users (owner + workers) ----------
const userSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    name: { type: String, required: true },
    phone: { type: String },
    role: { type: String, enum: ['owner', 'worker'], default: 'worker' },
    permissions: {
      addEntries: { type: Boolean, default: true },
      editEntries: { type: Boolean, default: false },
      seeTotals: { type: Boolean, default: false },
      manageCustomers: { type: Boolean, default: false },
    },
    pinHash: { type: String },
    faceEnabled: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// ---------- One-time login codes ----------
const otpSchema = new Schema({
  phone: { type: String, required: true, index: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

// ---------- Families ----------
const familySchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    name: { type: String, required: true },
    payerCustomerId: ref('Customer'),
  },
  { timestamps: true }
);

// ---------- Customers ----------
const customerSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true },
    name: { type: String, required: true, trim: true },
    nicknames: [{ type: String, trim: true }],
    phone: { type: String, trim: true },
    photoUrl: { type: String },
    creditLimit: { ...money, default: 0 }, // 0 = no limit
    dueDay: { type: Number, min: 1, max: 31 },
    balance: { ...money, default: 0 }, // positive = customer owes the shop
    familyId: ref('Family'),
    status: { type: String, enum: ['active', 'bad_debt'], default: 'active' },
    badDebtAt: Date,
    whatsappConsent: {
      status: { type: String, enum: ['not_asked', 'pending', 'accepted', 'refused'], default: 'not_asked' },
      updatedAt: Date,
    },
    portalToken: { type: String, unique: true, default: () => crypto.randomBytes(18).toString('base64url') },
    lastPaymentAt: Date,
    lastEntryAt: Date,
  },
  { timestamps: true }
);
customerSchema.index({ merchantId: 1, name: 1 });
customerSchema.index({ merchantId: 1, nicknames: 1 });

// ---------- Suppliers ----------
const supplierSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    name: { type: String, required: true },
    phone: String,
    balance: { ...money, default: 0 }, // positive = the shop owes the supplier
  },
  { timestamps: true }
);

// ---------- Entries (the ledger) ----------
const itemSchema = new Schema({ text: { type: String, required: true }, amount: { ...money, default: null } }, { _id: false });

const entrySchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true },
    partyType: { type: String, enum: ['customer', 'supplier'], default: 'customer' },
    partyId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['debt', 'payment'], required: true },
    description: { type: String, default: '' },
    items: [itemSchema],
    amount: { ...money, default: null }, // null while waiting for a price
    balanceAfter: { ...money, default: null },
    status: { type: String, enum: ['confirmed', 'pending_price', 'voided'], default: 'confirmed' },
    source: { type: String, enum: ['voice', 'manual', 'notebook', 'mobile_payment'], default: 'manual' },
    audioUrl: String,
    transcript: String,
    createdBy: ref('User'),
    clientId: { type: String }, // generated on the phone, makes offline sync idempotent
    occurredAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
entrySchema.index({ merchantId: 1, partyId: 1, occurredAt: -1 });
entrySchema.index({ merchantId: 1, status: 1 });
entrySchema.index({ merchantId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });

// ---------- Audit log (append only) ----------
const auditSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    entryId: ref('Entry'),
    userId: ref('User'),
    action: { type: String, required: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    reason: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
const refuseChange = function () {
  throw new Error('The audit log cannot be changed or deleted');
};
['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'].forEach((op) =>
  auditSchema.pre(op, refuseChange)
);
auditSchema.pre('save', function () {
  if (!this.isNew) throw new Error('The audit log cannot be changed or deleted');
});

// ---------- Dictionary ----------
const dictionarySchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    kind: { type: String, enum: ['nickname', 'word'], required: true },
    phrase: { type: String, required: true, trim: true },
    customerId: ref('Customer'),
    meaning: String, // for words: 'add_debt' | 'payment' | 'reduce' | free text
  },
  { timestamps: true }
);
dictionarySchema.index({ merchantId: 1, phrase: 1 }, { unique: true });

// ---------- Mobile payments (Bankily / Masrvi / Sedad) ----------
const incomingPaymentSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    provider: { type: String, enum: ['bankily', 'masrvi', 'sedad', 'other'], required: true },
    providerRef: { type: String, required: true },
    senderPhone: String,
    amount: { ...money, required: true },
    customerId: ref('Customer'),
    entryId: ref('Entry'),
    status: { type: String, enum: ['matched', 'needs_merchant', 'ignored'], default: 'needs_merchant' },
  },
  { timestamps: true }
);
incomingPaymentSchema.index({ provider: 1, providerRef: 1 }, { unique: true });

// ---------- WhatsApp messages ----------
const messageSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    customerId: ref('Customer'),
    type: { type: String, enum: ['consent_request', 'statement', 'reminder', 'entry_notice'], required: true },
    body: String,
    status: { type: String, enum: ['queued', 'sent', 'failed', 'blocked_no_consent'], default: 'queued' },
    error: String,
    sentAt: Date,
  },
  { timestamps: true }
);

// ---------- Monthly statements ----------
const statementSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true },
    customerId: { ...ref('Customer'), required: true },
    month: { type: String, required: true }, // YYYY-MM
    openingBalance: money,
    totalDebts: money,
    totalPayments: money,
    closingBalance: money,
  },
  { timestamps: true }
);
statementSchema.index({ customerId: 1, month: 1 }, { unique: true });

// ---------- Customer reports ("there is a mistake") ----------
const disputeSchema = new Schema(
  {
    merchantId: { ...ref('Merchant'), required: true, index: true },
    customerId: { ...ref('Customer'), required: true },
    entryId: ref('Entry'),
    message: String,
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
  },
  { timestamps: true }
);

module.exports = {
  Types,
  Merchant: mongoose.model('Merchant', merchantSchema),
  User: mongoose.model('User', userSchema),
  Otp: mongoose.model('Otp', otpSchema),
  Family: mongoose.model('Family', familySchema),
  Customer: mongoose.model('Customer', customerSchema),
  Supplier: mongoose.model('Supplier', supplierSchema),
  Entry: mongoose.model('Entry', entrySchema),
  AuditLog: mongoose.model('AuditLog', auditSchema),
  Dictionary: mongoose.model('Dictionary', dictionarySchema),
  IncomingPayment: mongoose.model('IncomingPayment', incomingPaymentSchema),
  Message: mongoose.model('Message', messageSchema),
  Statement: mongoose.model('Statement', statementSchema),
  Dispute: mongoose.model('Dispute', disputeSchema),
};
