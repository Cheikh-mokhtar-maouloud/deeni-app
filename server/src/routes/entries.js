const router = require('express').Router();
const { Entry, AuditLog, Customer, Merchant } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const { can } = require('../middleware/auth');
const ledger = require('../services/ledger');
const { sendToCustomer } = require('../services/whatsapp');
const { formatAmount } = require('../services/format');

async function notifyCustomer(user, entry) {
  if (entry.partyType !== 'customer' || entry.status !== 'confirmed') return;
  const merchant = await Merchant.findById(user.merchantId);
  if (!merchant.settings.notifyCustomerAfterEntry) return;
  const customer = await Customer.findById(entry.partyId);
  const cur = merchant.currencyDisplay;
  const what = entry.type === 'payment' ? `دفعت ${formatAmount(entry.amount, cur)}` : `أخذت ${entry.description} بـ${formatAmount(entry.amount, cur)}`;
  await sendToCustomer({ merchantId: user.merchantId, customer, type: 'entry_notice', body: `${what}. عليك الآن ${formatAmount(entry.balanceAfter, cur)}` });
}

// Warnings for the confirmation screen (unusual amount, over the limit...). Saves nothing.
router.post('/check', ah(async (req, res) => {
  const { amount } = ledger.resolveAmount(req.body);
  res.json({ amount, warnings: await ledger.checkWarnings({ partyType: req.body.partyType || 'customer', partyId: req.body.partyId, type: req.body.type, amount, merchantId: req.user.merchantId }) });
}));

router.post('/', can('addEntries'), ah(async (req, res) => {
  const result = await ledger.createEntry(req.body, req.user);
  if (!result.duplicate) notifyCustomer(req.user, result.entry).catch((e) => console.error('notify', e.message));
  res.status(result.duplicate ? 200 : 201).json(result);
}));

// The "no price" list.
router.get('/pending', ah(async (req, res) => {
  const entries = await Entry.find({ merchantId: req.user.merchantId, status: 'pending_price' }).sort({ occurredAt: -1 }).lean();
  const customers = await Customer.find({ _id: { $in: entries.map((e) => e.partyId) } }).select('name').lean();
  const names = Object.fromEntries(customers.map((c) => [String(c._id), c.name]));
  res.json(entries.map((e) => ({ ...e, partyName: names[String(e.partyId)] })));
}));

router.get('/recent', ah(async (req, res) => {
  const entries = await Entry.find({ merchantId: req.user.merchantId, status: { $ne: 'voided' } }).sort({ createdAt: -1 }).limit(20).populate('createdBy', 'name').lean();
  const customers = await Customer.find({ _id: { $in: entries.map((e) => e.partyId) } }).select('name').lean();
  const names = Object.fromEntries(customers.map((c) => [String(c._id), c.name]));
  res.json(entries.map((e) => ({ ...e, partyName: names[String(e.partyId)] })));
}));

router.post('/:id/price', can('addEntries'), ah(async (req, res) => {
  const entry = await ledger.completePrice(req.params.id, req.body, req.user);
  notifyCustomer(req.user, entry).catch((e) => console.error('notify', e.message));
  res.json(entry);
}));

router.patch('/:id', can('editEntries'), ah(async (req, res) => {
  res.json(await ledger.editEntry(req.params.id, req.body, req.user));
}));

router.post('/:id/void', can('editEntries'), ah(async (req, res) => {
  res.json(await ledger.voidEntry(req.params.id, req.body.reason, req.user));
}));

// Audit log: whole shop or one entry. Read only.
router.get('/audit/log', ah(async (req, res) => {
  if (req.user.role !== 'owner') throw new HttpError(403, 'هذا للمالك فقط');
  const q = { merchantId: req.user.merchantId };
  if (req.query.entryId) q.entryId = req.query.entryId;
  res.json(await AuditLog.find(q).sort({ createdAt: -1 }).limit(200).populate('userId', 'name'));
}));

module.exports = router;
