// Dictionary, families, suppliers, mobile payments, disputes, dashboard and offline sync.
const express = require('express');
const mongoose = require('mongoose');
const { Dictionary, Family, Customer, Supplier, Entry, IncomingPayment, Dispute, Merchant } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const { can, ownerOnly } = require('../middleware/auth');
const ledger = require('../services/ledger');

// ---------------- Dictionary ----------------
const dictionary = express.Router();
dictionary.get('/', ah(async (req, res) => res.json(await Dictionary.find({ merchantId: req.user.merchantId }).sort({ kind: 1, phrase: 1 }))));
dictionary.post('/', ah(async (req, res) => {
  const { kind, phrase, customerId, meaning } = req.body;
  if (kind === 'nickname' && !(await Customer.exists({ _id: customerId, merchantId: req.user.merchantId }))) throw new HttpError(400, 'اختر الزبون');
  res.status(201).json(await Dictionary.create({ merchantId: req.user.merchantId, kind, phrase, customerId, meaning }));
}));
dictionary.delete('/:id', ah(async (req, res) => {
  await Dictionary.deleteOne({ _id: req.params.id, merchantId: req.user.merchantId });
  res.json({ ok: true });
}));

// ---------------- Families ----------------
const families = express.Router();
families.get('/', ah(async (req, res) => {
  const list = await Family.find({ merchantId: req.user.merchantId }).lean();
  const members = await Customer.find({ merchantId: req.user.merchantId, familyId: { $in: list.map((f) => f._id) } }).select('name balance familyId').lean();
  res.json(list.map((f) => {
    const m = members.filter((x) => String(x.familyId) === String(f._id));
    return { ...f, members: m, total: m.reduce((s, x) => s + x.balance, 0) };
  }));
}));
families.post('/', can('manageCustomers'), ah(async (req, res) => {
  const family = await Family.create({ merchantId: req.user.merchantId, name: req.body.name, payerCustomerId: req.body.payerCustomerId });
  const ids = [req.body.payerCustomerId, ...(req.body.memberIds || [])].filter(Boolean);
  await Customer.updateMany({ _id: { $in: ids }, merchantId: req.user.merchantId }, { familyId: family._id });
  res.status(201).json(family);
}));
families.post('/:id/members', can('manageCustomers'), ah(async (req, res) => {
  if (!(await Family.exists({ _id: req.params.id, merchantId: req.user.merchantId }))) throw new HttpError(404, 'العائلة غير موجودة');
  await Customer.updateOne({ _id: req.body.customerId, merchantId: req.user.merchantId }, { familyId: req.params.id });
  res.json({ ok: true });
}));
families.post('/:id/pay', can('addEntries'), ah(async (req, res) => {
  if (!(await Family.exists({ _id: req.params.id, merchantId: req.user.merchantId }))) throw new HttpError(404, 'العائلة غير موجودة');
  res.json(await ledger.payForFamily(req.params.id, req.body.amount, req.user, req.body.clientId));
}));

// ---------------- Suppliers ----------------
const suppliers = express.Router();
suppliers.get('/', ownerOnly, ah(async (req, res) => {
  const list = await Supplier.find({ merchantId: req.user.merchantId }).sort({ balance: -1 });
  const [cust] = await Customer.aggregate([
    { $match: { merchantId: req.user.merchantId, status: 'active' } },
    { $group: { _id: null, total: { $sum: '$balance' } } },
  ]);
  const owedToMe = cust ? cust.total : 0;
  const iOwe = list.reduce((s, x) => s + x.balance, 0);
  res.json({ suppliers: list, owedToMe, iOwe, net: owedToMe - iOwe });
}));
suppliers.post('/', ownerOnly, ah(async (req, res) => res.status(201).json(await Supplier.create({ merchantId: req.user.merchantId, name: req.body.name, phone: req.body.phone }))));
suppliers.get('/:id', ownerOnly, ah(async (req, res) => {
  const supplier = await Supplier.findOne({ _id: req.params.id, merchantId: req.user.merchantId });
  if (!supplier) throw new HttpError(404, 'غير موجود');
  res.json({ supplier, entries: await Entry.find({ merchantId: req.user.merchantId, partyId: supplier._id }).sort({ occurredAt: -1 }) });
}));

// ---------------- Mobile payments ----------------
// Webhook for Bankily / Masrvi / Sedad (or the integrator you sign with). Protected by a shared secret.
const paymentsWebhook = express.Router();
paymentsWebhook.post('/', ah(async (req, res) => {
  const secret = require('../config').paymentsWebhookSecret;
  if (!secret || req.headers['x-kredi-secret'] !== secret) throw new HttpError(401, 'unauthorized');
  const { merchantPhone, provider, providerRef, senderPhone, amount } = req.body;
  const merchant = await Merchant.findOne({ phone: String(merchantPhone).slice(-8) });
  if (!merchant) throw new HttpError(404, 'merchant not found');
  const existing = await IncomingPayment.findOne({ provider, providerRef });
  if (existing) return res.json(existing);

  // Only an exact, unique phone match is recorded automatically. Otherwise the app asks the merchant.
  const digits = String(senderPhone || '').replace(/\D/g, '').slice(-8);
  const matches = digits ? await Customer.find({ merchantId: merchant._id, phone: { $regex: `${digits}$` } }).limit(2) : [];
  const payment = await IncomingPayment.create({ merchantId: merchant._id, provider, providerRef, senderPhone, amount, status: 'needs_merchant' });
  if (matches.length === 1) await assignPayment(payment, matches[0]._id, { _id: null, merchantId: merchant._id });
  res.status(201).json(payment);
}));

async function assignPayment(payment, customerId, user) {
  const { entry } = await ledger.createEntry(
    { partyId: customerId, type: 'payment', amount: payment.amount, source: 'mobile_payment', description: `دفع عبر ${payment.provider}`, clientId: `pay:${payment._id}` },
    user
  );
  payment.set({ customerId, entryId: entry._id, status: 'matched' });
  await payment.save();
  return payment;
}

const payments = express.Router();
payments.get('/', ah(async (req, res) => res.json(await IncomingPayment.find({ merchantId: req.user.merchantId }).sort({ createdAt: -1 }).limit(100).populate('customerId', 'name'))));
payments.post('/:id/assign', can('addEntries'), ah(async (req, res) => {
  const payment = await IncomingPayment.findOne({ _id: req.params.id, merchantId: req.user.merchantId, status: 'needs_merchant' });
  if (!payment) throw new HttpError(404, 'غير موجود');
  res.json(await assignPayment(payment, req.body.customerId, req.user));
}));

// ---------------- Disputes from the customer page ----------------
const disputes = express.Router();
disputes.get('/', ah(async (req, res) => res.json(await Dispute.find({ merchantId: req.user.merchantId }).sort({ createdAt: -1 }).populate('customerId', 'name').populate('entryId'))));
disputes.post('/:id/resolve', ah(async (req, res) => {
  res.json(await Dispute.findOneAndUpdate({ _id: req.params.id, merchantId: req.user.merchantId }, { status: 'resolved' }, { returnDocument: 'after' }));
}));

// ---------------- Home screen ----------------
const dashboard = express.Router();
dashboard.get('/', ah(async (req, res) => {
  const merchantId = req.user.merchantId;
  const today = new Date().getDate();
  const [customers, pendingCount, unmatchedPayments, openDisputes] = await Promise.all([
    Customer.find({ merchantId }).select('name balance dueDay creditLimit status lastPaymentAt').lean(),
    Entry.countDocuments({ merchantId, status: 'pending_price' }),
    IncomingPayment.countDocuments({ merchantId, status: 'needs_merchant' }),
    Dispute.countDocuments({ merchantId, status: 'open' }),
  ]);
  const active = customers.filter((c) => c.status === 'active');
  const merchant = await Merchant.findById(merchantId);
  const staleDays = merchant.settings.badDebtSuggestAfterDays;
  const staleBefore = new Date(Date.now() - staleDays * 86400000);
  const showTotals = req.user.role === 'owner' || req.user.permissions.seeTotals;
  res.json({
    totalOwed: showTotals ? active.reduce((s, c) => s + Math.max(c.balance, 0), 0) : null,
    badDebtTotal: showTotals ? customers.filter((c) => c.status === 'bad_debt').reduce((s, c) => s + c.balance, 0) : null,
    customersWithDebt: active.filter((c) => c.balance > 0).length,
    pendingCount,
    unmatchedPayments,
    openDisputes,
    dueSoon: active.filter((c) => c.dueDay && c.balance > 0 && c.dueDay >= today && c.dueDay - today <= 3).map((c) => ({ _id: c._id, name: c.name, dueDay: c.dueDay })),
    late: active.filter((c) => c.dueDay && c.balance > 0 && today > c.dueDay).length,
    suggestBadDebt: active.filter((c) => c.balance > 0 && (!c.lastPaymentAt || c.lastPaymentAt < staleBefore)).map((c) => ({ _id: c._id, name: c.name, balance: c.balance })).slice(0, 10),
  });
}));

// ---------------- Offline sync ----------------
// The phone sends entries it saved offline (each with its own clientId). Sending twice is safe.
const sync = express.Router();
sync.post('/push', can('addEntries'), ah(async (req, res) => {
  const results = [];
  for (const item of req.body.entries || []) {
    try {
      if (!item.clientId) throw new HttpError(400, 'clientId required');
      const r = await ledger.createEntry(item, req.user);
      results.push({ clientId: item.clientId, ok: true, entryId: r.entry._id, status: r.entry.status, warnings: r.warnings });
    } catch (e) {
      results.push({ clientId: item.clientId, ok: false, error: e.message });
    }
  }
  res.json({ results });
}));
sync.get('/pull', ah(async (req, res) => {
  const since = req.query.since ? new Date(req.query.since) : new Date(0);
  const merchantId = req.user.merchantId;
  const [customers, entries, dictionary] = await Promise.all([
    Customer.find({ merchantId, updatedAt: { $gt: since } }).lean(),
    Entry.find({ merchantId, updatedAt: { $gt: since } }).sort({ updatedAt: 1 }).limit(5000).lean(),
    Dictionary.find({ merchantId, updatedAt: { $gt: since } }).lean(),
  ]);
  res.json({ serverTime: new Date().toISOString(), customers, entries, dictionary });
}));

module.exports = { dictionary, families, suppliers, paymentsWebhook, payments, disputes, dashboard, sync, assignPayment, mongoose };
