const router = require('express').Router();
const { Customer, Entry, Merchant, Statement } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const { can } = require('../middleware/auth');
const { balanceAt } = require('../services/ledger');
const { sendToCustomer } = require('../services/whatsapp');
const { formatAmount } = require('../services/format');
const config = require('../config');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function dueState(c, today = new Date()) {
  if (!c.dueDay || c.balance <= 0) return null;
  const d = today.getDate();
  if (d > c.dueDay) return 'late';
  if (c.dueDay - d <= 3) return 'soon';
  return null;
}

// List with search and the filters of the customers screen.
router.get('/', ah(async (req, res) => {
  const q = { merchantId: req.user.merchantId, status: req.query.status === 'bad_debt' ? 'bad_debt' : 'active' };
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    q.$or = [{ name: rx }, { nicknames: rx }, { phone: rx }];
  }
  let customers = await Customer.find(q).sort({ balance: -1 }).lean();
  customers = customers.map((c) => ({
    ...c,
    due: dueState(c),
    overLimit: c.creditLimit > 0 && c.balance > c.creditLimit,
  }));
  const f = req.query.filter;
  if (f === 'soon') customers = customers.filter((c) => c.due === 'soon');
  if (f === 'late') customers = customers.filter((c) => c.due === 'late');
  if (f === 'over_limit') customers = customers.filter((c) => c.overLimit);
  if (req.user.role !== 'owner' && !req.user.permissions.seeTotals) customers.forEach((c) => delete c.balance);
  res.json(customers);
}));

router.post('/', can('manageCustomers'), ah(async (req, res) => {
  const { name, nicknames, phone, creditLimit, dueDay, familyId, photoUrl } = req.body;
  if (!name) throw new HttpError(400, 'اكتب اسم الزبون');
  // Same name in the same shop is allowed (three "محمد"), but we tell the app so it can ask for a nickname.
  const sameName = await Customer.countDocuments({ merchantId: req.user.merchantId, name });
  const customer = await Customer.create({ merchantId: req.user.merchantId, name, nicknames, phone, creditLimit, dueDay, familyId, photoUrl });
  res.status(201).json({ customer, sameNameCount: sameName });
}));

router.get('/:id', ah(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, merchantId: req.user.merchantId });
  if (!customer) throw new HttpError(404, 'الزبون غير موجود');
  const entries = await Entry.find({ merchantId: req.user.merchantId, partyId: customer._id })
    .sort({ occurredAt: -1 })
    .limit(Number(req.query.limit) || 200)
    .populate('createdBy', 'name');
  res.json({ customer, entries, portalUrl: `${config.publicBaseUrl}/p/${customer.portalToken}` });
}));

router.patch('/:id', can('manageCustomers'), ah(async (req, res) => {
  const allowed = ['name', 'nicknames', 'phone', 'creditLimit', 'dueDay', 'familyId', 'photoUrl'];
  const update = Object.fromEntries(allowed.filter((k) => req.body[k] !== undefined).map((k) => [k, req.body[k]]));
  const customer = await Customer.findOneAndUpdate({ _id: req.params.id, merchantId: req.user.merchantId }, update, { returnDocument: 'after', runValidators: true });
  if (!customer) throw new HttpError(404, 'الزبون غير موجود');
  res.json(customer);
}));

// ----- Bad debts: moved aside, never deleted -----
router.post('/:id/bad-debt', can('manageCustomers'), ah(async (req, res) => {
  const c = await Customer.findOneAndUpdate({ _id: req.params.id, merchantId: req.user.merchantId }, { status: 'bad_debt', badDebtAt: new Date() }, { returnDocument: 'after' });
  if (!c) throw new HttpError(404, 'الزبون غير موجود');
  res.json(c);
}));
router.post('/:id/restore', can('manageCustomers'), ah(async (req, res) => {
  const c = await Customer.findOneAndUpdate({ _id: req.params.id, merchantId: req.user.merchantId }, { status: 'active', $unset: { badDebtAt: 1 } }, { returnDocument: 'after' });
  if (!c) throw new HttpError(404, 'الزبون غير موجود');
  res.json(c);
}));

// ----- Monthly statement (balance carried over from the previous month) -----
async function buildStatement(merchantId, customer, month) {
  const [y, m] = month.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));
  const openingBalance = await balanceAt(merchantId, customer._id, start);
  const entries = await Entry.find({ merchantId, partyId: customer._id, status: 'confirmed', occurredAt: { $gte: start, $lt: end } }).sort({ occurredAt: 1 });
  const totalDebts = entries.filter((e) => e.type === 'debt').reduce((s, e) => s + e.amount, 0);
  const totalPayments = entries.filter((e) => e.type === 'payment').reduce((s, e) => s + e.amount, 0);
  const closingBalance = openingBalance + totalDebts - totalPayments;
  await Statement.updateOne(
    { merchantId, customerId: customer._id, month },
    { openingBalance, totalDebts, totalPayments, closingBalance },
    { upsert: true }
  );
  return { month, openingBalance, totalDebts, totalPayments, closingBalance, entries };
}

function statementText(merchant, customer, st) {
  const cur = merchant.currencyDisplay;
  const lines = st.entries.map((e) => {
    const d = e.occurredAt.toISOString().slice(5, 10);
    return `${d}  ${e.type === 'payment' ? 'تسديد' : e.description}  ${e.type === 'payment' ? '-' : ''}${formatAmount(e.amount, cur)}`;
  });
  return [
    `كشف حساب ${customer.name} — ${merchant.shopName || ''} — ${st.month}`,
    `الباقي من الشهر السابق: ${formatAmount(st.openingBalance, cur)}`,
    ...lines,
    `المجموع عليك الآن: ${formatAmount(st.closingBalance, cur)}`,
  ].join('\n');
}

router.get('/:id/statement', ah(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, merchantId: req.user.merchantId });
  if (!customer) throw new HttpError(404, 'الزبون غير موجود');
  const merchant = await Merchant.findById(req.user.merchantId);
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const st = await buildStatement(req.user.merchantId, customer, month);
  res.json({ ...st, text: statementText(merchant, customer, st) });
}));

// ----- WhatsApp -----
router.post('/:id/whatsapp/:type', ah(async (req, res) => {
  const customer = await Customer.findOne({ _id: req.params.id, merchantId: req.user.merchantId });
  if (!customer) throw new HttpError(404, 'الزبون غير موجود');
  const merchant = await Merchant.findById(req.user.merchantId);
  const cur = merchant.currencyDisplay;
  const shop = merchant.shopName || 'الدكان';
  let body;
  switch (req.params.type) {
    case 'consent_request':
      body = `${shop} يريد أن يرسل لك حسابك على واتساب. هل توافق؟ أجب بـ "نعم" أو "لا".`;
      break;
    case 'reminder':
      body = `السلام عليكم ${customer.name}، عليك عند ${shop} ${formatAmount(customer.balance, cur)}. تفاصيل دينك: ${config.publicBaseUrl}/p/${customer.portalToken}`;
      break;
    case 'statement': {
      const month = req.body.month || new Date().toISOString().slice(0, 7);
      body = statementText(merchant, customer, await buildStatement(req.user.merchantId, customer, month));
      break;
    }
    default:
      throw new HttpError(400, 'نوع الرسالة غير معروف');
  }
  const msg = await sendToCustomer({ merchantId: req.user.merchantId, customer, type: req.params.type, body });
  res.json(msg);
}));

module.exports = router;
module.exports.buildStatement = buildStatement;
module.exports.statementText = statementText;
