const mongoose = require('mongoose');
const { Customer, Supplier, Entry, AuditLog } = require('../models');
const { HttpError } = require('../middleware/errors');

const partyModel = (partyType) => (partyType === 'supplier' ? Supplier : Customer);

// Debt raises what is owed, payment lowers it (for customers and suppliers alike).
const signed = (type, amount) => (type === 'payment' ? -amount : amount);

/**
 * THE RULE: an amount only comes from the merchant. If any item has no amount and the
 * merchant gave no total, the entry is saved as "pending_price" and does NOT touch the balance.
 */
function resolveAmount({ amount, items }) {
  const list = (items || []).map((i) => ({ text: String(i.text || '').trim(), amount: i.amount ?? null }));
  if (amount !== undefined && amount !== null) {
    assertMoney(amount);
    return { amount, items: list, pending: false };
  }
  if (list.length === 0) return { amount: null, items: list, pending: true };
  if (list.some((i) => i.amount === null)) return { amount: null, items: list, pending: true };
  list.forEach((i) => assertMoney(i.amount));
  return { amount: list.reduce((s, i) => s + i.amount, 0), items: list, pending: false };
}

function assertMoney(n) {
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'المبلغ يجب أن يكون رقماً صحيحاً أكبر من صفر');
}

async function withTxn(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/** Warnings shown on the confirmation screen. They never block, the merchant decides. */
async function checkWarnings({ merchantId, partyType, partyId, type, amount }) {
  const warnings = [];
  if (!amount || partyType !== 'customer') return warnings;
  const customer = await Customer.findOne({ _id: partyId, merchantId });
  if (!customer) return warnings;

  if (type === 'debt') {
    const recent = await Entry.find({ merchantId, partyId, type: 'debt', status: 'confirmed' })
      .sort({ occurredAt: -1 })
      .limit(20)
      .select('amount');
    if (recent.length >= 3) {
      const sorted = recent.map((e) => e.amount).sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      if (amount >= median * 5) warnings.push({ code: 'unusual_amount', usual: median, amount });
    }
    if (customer.creditLimit > 0 && customer.balance + amount > customer.creditLimit) {
      warnings.push({ code: 'over_limit', limit: customer.creditLimit, balanceAfter: customer.balance + amount });
    }
    if (customer.status === 'bad_debt') warnings.push({ code: 'bad_debt_customer' });
  }
  if (type === 'payment' && amount > customer.balance) {
    warnings.push({ code: 'payment_exceeds_balance', balance: customer.balance });
  }
  return warnings;
}

async function createEntry(input, user) {
  const { merchantId } = user;
  const partyType = input.partyType || 'customer';
  const Model = partyModel(partyType);

  if (input.clientId) {
    const existing = await Entry.findOne({ merchantId, clientId: input.clientId });
    if (existing) return { entry: existing, warnings: [], duplicate: true };
  }

  const party = await Model.findOne({ _id: input.partyId, merchantId });
  if (!party) throw new HttpError(404, 'الزبون غير موجود');
  if (!['debt', 'payment'].includes(input.type)) throw new HttpError(400, 'نوع القيد غير صحيح');

  const { amount, items, pending } = resolveAmount(input);
  if (pending && input.type === 'payment') throw new HttpError(400, 'التسديد يحتاج مبلغاً');

  const base = {
    merchantId,
    partyType,
    partyId: party._id,
    type: input.type,
    description: input.description || items.map((i) => i.text).join('، '),
    items,
    source: input.source || 'manual',
    audioUrl: input.audioUrl,
    transcript: input.transcript,
    createdBy: user._id,
    clientId: input.clientId,
    occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
  };

  if (pending) {
    const entry = await Entry.create({ ...base, amount: null, status: 'pending_price' });
    await AuditLog.create({ merchantId, entryId: entry._id, userId: user._id, action: 'create_pending', after: entry.toObject() });
    return { entry, warnings: [], pending: true };
  }

  const warnings = await checkWarnings({ merchantId, partyType, partyId: party._id, type: input.type, amount });

  const entry = await withTxn(async (session) => {
    const updated = await Model.findOneAndUpdate(
      { _id: party._id, merchantId },
      {
        $inc: { balance: signed(input.type, amount) },
        $set: input.type === 'payment' ? { lastPaymentAt: base.occurredAt } : { lastEntryAt: base.occurredAt },
      },
      { returnDocument: 'after', session }
    );
    const [created] = await Entry.create([{ ...base, amount, status: 'confirmed', balanceAfter: updated.balance }], { session });
    await AuditLog.create([{ merchantId, entryId: created._id, userId: user._id, action: 'create', after: created.toObject() }], { session });
    return created;
  });

  return { entry, warnings };
}

/** Fill in the price of an entry from the "no price" list. */
async function completePrice(entryId, input, user) {
  const { merchantId } = user;
  const entry = await Entry.findOne({ _id: entryId, merchantId });
  if (!entry) throw new HttpError(404, 'القيد غير موجود');
  if (entry.status !== 'pending_price') throw new HttpError(409, 'هذا القيد له سعر بالفعل');

  const { amount, items, pending } = resolveAmount({ amount: input.amount, items: input.items || entry.items });
  if (pending) throw new HttpError(400, 'بكم؟ يجب أن يعطي التاجر المبلغ');

  const Model = partyModel(entry.partyType);
  return withTxn(async (session) => {
    const party = await Model.findOneAndUpdate(
      { _id: entry.partyId, merchantId },
      { $inc: { balance: signed(entry.type, amount) }, $set: { lastEntryAt: new Date() } },
      { returnDocument: 'after', session }
    );
    const before = entry.toObject();
    entry.set({ amount, items, status: 'confirmed', balanceAfter: party.balance });
    await entry.save({ session });
    await AuditLog.create([{ merchantId, entryId: entry._id, userId: user._id, action: 'complete_price', before, after: entry.toObject() }], { session });
    return entry;
  });
}

/** Change a confirmed entry. A reason is required and the change is kept in the audit log. */
async function editEntry(entryId, input, user) {
  const { merchantId } = user;
  if (!input.reason || !String(input.reason).trim()) throw new HttpError(400, 'اكتب سبب التعديل');
  const entry = await Entry.findOne({ _id: entryId, merchantId });
  if (!entry) throw new HttpError(404, 'القيد غير موجود');
  if (entry.status !== 'confirmed') throw new HttpError(409, 'لا يمكن تعديل هذا القيد');

  const { amount, items } = resolveAmount({
    amount: input.amount ?? (input.items ? undefined : entry.amount),
    items: input.items || entry.items,
  });
  if (amount === null) throw new HttpError(400, 'بكم؟ يجب أن يعطي التاجر المبلغ');
  const delta = signed(entry.type, amount) - signed(entry.type, entry.amount);
  const Model = partyModel(entry.partyType);

  return withTxn(async (session) => {
    const before = entry.toObject();
    if (delta !== 0) {
      await Model.updateOne({ _id: entry.partyId, merchantId }, { $inc: { balance: delta } }, { session });
      // Keep the running balance shown on later entries correct.
      await Entry.updateMany(
        { merchantId, partyId: entry.partyId, status: 'confirmed', occurredAt: { $gt: entry.occurredAt } },
        { $inc: { balanceAfter: delta } },
        { session }
      );
    }
    entry.set({
      amount,
      items,
      description: input.description ?? entry.description,
      balanceAfter: entry.balanceAfter + delta,
    });
    await entry.save({ session });
    await AuditLog.create([{ merchantId, entryId: entry._id, userId: user._id, action: 'edit', before, after: entry.toObject(), reason: input.reason }], { session });
    return entry;
  });
}

/** Cancel an entry. It is never deleted: it stays visible as "voided". */
async function voidEntry(entryId, reason, user) {
  const { merchantId } = user;
  if (!reason || !String(reason).trim()) throw new HttpError(400, 'اكتب سبب الإلغاء');
  const entry = await Entry.findOne({ _id: entryId, merchantId });
  if (!entry) throw new HttpError(404, 'القيد غير موجود');
  if (entry.status === 'voided') throw new HttpError(409, 'القيد ملغى بالفعل');
  const Model = partyModel(entry.partyType);

  return withTxn(async (session) => {
    const before = entry.toObject();
    if (entry.status === 'confirmed') {
      const delta = -signed(entry.type, entry.amount);
      await Model.updateOne({ _id: entry.partyId, merchantId }, { $inc: { balance: delta } }, { session });
      await Entry.updateMany(
        { merchantId, partyId: entry.partyId, status: 'confirmed', occurredAt: { $gt: entry.occurredAt } },
        { $inc: { balanceAfter: delta } },
        { session }
      );
    }
    entry.status = 'voided';
    await entry.save({ session });
    await AuditLog.create([{ merchantId, entryId: entry._id, userId: user._id, action: 'void', before, after: entry.toObject(), reason }], { session });
    return entry;
  });
}

/** A family payment is spread over the members, oldest debt first. */
async function payForFamily(familyId, amount, user, clientId) {
  assertMoney(amount);
  const members = await Customer.find({ merchantId: user.merchantId, familyId, balance: { $gt: 0 } }).sort({ lastEntryAt: 1 });
  let left = amount;
  const entries = [];
  for (const [i, m] of members.entries()) {
    if (left <= 0) break;
    const part = Math.min(left, m.balance);
    const { entry } = await createEntry(
      { partyId: m._id, type: 'payment', amount: part, description: 'تسديد العائلة', clientId: clientId ? `${clientId}:${i}` : undefined },
      user
    );
    entries.push(entry);
    left -= part;
  }
  return { entries, leftOver: left };
}

/** Balance of a customer at a point in time, computed from the ledger. */
async function balanceAt(merchantId, partyId, date) {
  const [row] = await Entry.aggregate([
    { $match: { merchantId: new mongoose.Types.ObjectId(String(merchantId)), partyId: new mongoose.Types.ObjectId(String(partyId)), status: 'confirmed', occurredAt: { $lt: date } } },
    { $group: { _id: null, total: { $sum: { $cond: [{ $eq: ['$type', 'payment'] }, { $multiply: ['$amount', -1] }, '$amount'] } } } },
  ]);
  return row ? row.total : 0;
}

module.exports = { resolveAmount, checkWarnings, createEntry, completePrice, editEntry, voidEntry, payForFamily, balanceAt, signed };
