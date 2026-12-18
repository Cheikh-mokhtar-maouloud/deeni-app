const router = require('express').Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { Otp, Merchant, User } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const { sign, requireAuth } = require('../middleware/auth');
const { sendSms } = require('../services/sms');

const cleanPhone = (p) => String(p || '').replace(/\D/g, '').slice(-8);
const hash = (code) => crypto.createHash('sha256').update(code).digest('hex');

// Step 1: send a 6-digit code to the phone (also used when moving to a new phone).
router.post('/request-code', ah(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  if (phone.length !== 8) throw new HttpError(400, 'رقم الهاتف يجب أن يكون 8 أرقام');
  const code = String(crypto.randomInt(100000, 1000000));
  await Otp.deleteMany({ phone });
  await Otp.create({ phone, codeHash: hash(code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
  await sendSms(phone, `رمز ديني: ${code}`);
  res.json({ ok: true, ...(config.devOtp ? { devCode: code } : {}) });
}));

// Step 2: check the code. Creates the shop on first login, restores everything on a new phone.
router.post('/verify', ah(async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const otp = await Otp.findOne({ phone });
  if (!otp || otp.expiresAt < new Date()) throw new HttpError(400, 'الرمز انتهى، اطلب رمزاً جديداً');
  if (otp.attempts >= 5) throw new HttpError(429, 'محاولات كثيرة، اطلب رمزاً جديداً');
  if (otp.codeHash !== hash(String(req.body.code || ''))) {
    await Otp.updateOne({ _id: otp._id }, { $inc: { attempts: 1 } });
    throw new HttpError(400, 'الرمز غير صحيح');
  }
  await Otp.deleteOne({ _id: otp._id });

  let merchant = await Merchant.findOne({ phone });
  let user;
  let isNew = false;
  if (!merchant) {
    isNew = true;
    merchant = await Merchant.create({ phone, shopName: req.body.shopName || '' });
    user = await User.create({ merchantId: merchant._id, name: req.body.name || 'المالك', phone, role: 'owner' });
  } else {
    user = await User.findOne({ merchantId: merchant._id, role: 'owner' });
  }
  res.json({ token: sign(user), user, merchant, isNew });
}));

// Switch seller on the shared shop phone: each seller has his own PIN (and his own face on the device).
router.post('/switch-user', requireAuth, ah(async (req, res) => {
  const target = await User.findOne({ _id: req.body.userId, merchantId: req.user.merchantId, active: true });
  if (!target || !target.pinHash) throw new HttpError(404, 'البائع غير موجود');
  if (!(await bcrypt.compare(String(req.body.pin || ''), target.pinHash))) throw new HttpError(400, 'الرمز غير صحيح');
  res.json({ token: sign(target), user: target });
}));

router.post('/pin', requireAuth, ah(async (req, res) => {
  const pin = String(req.body.pin || '');
  if (!/^\d{4,6}$/.test(pin)) throw new HttpError(400, 'الرمز من 4 إلى 6 أرقام');
  req.user.pinHash = await bcrypt.hash(pin, 10);
  if (req.body.faceEnabled !== undefined) req.user.faceEnabled = !!req.body.faceEnabled;
  await req.user.save();
  res.json({ ok: true });
}));

module.exports = router;
