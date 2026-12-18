const router = require('express').Router();
const { Merchant, User } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const { ownerOnly } = require('../middleware/auth');

router.get('/me', ah(async (req, res) => {
  const merchant = await Merchant.findById(req.user.merchantId);
  res.json({ user: req.user, merchant });
}));

router.patch('/merchant', ownerOnly, ah(async (req, res) => {
  const allowed = {};
  if (req.body.shopName !== undefined) allowed.shopName = req.body.shopName;
  if (req.body.currencyDisplay !== undefined) allowed.currencyDisplay = req.body.currencyDisplay;
  for (const [k, v] of Object.entries(req.body.settings || {})) allowed[`settings.${k}`] = v;
  const merchant = await Merchant.findByIdAndUpdate(req.user.merchantId, { $set: allowed }, { returnDocument: 'after', runValidators: true });
  res.json(merchant);
}));

// ----- Workers and permissions (owner only) -----
router.get('/users', ah(async (req, res) => {
  res.json(await User.find({ merchantId: req.user.merchantId }).select('-pinHash'));
}));

router.post('/users', ownerOnly, ah(async (req, res) => {
  const user = await User.create({
    merchantId: req.user.merchantId,
    name: req.body.name,
    phone: req.body.phone,
    role: 'worker',
    permissions: req.body.permissions,
  });
  res.status(201).json(user);
}));

router.patch('/users/:id', ownerOnly, ah(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, merchantId: req.user.merchantId });
  if (!user) throw new HttpError(404, 'غير موجود');
  if (user.role === 'owner' && req.body.active === false) throw new HttpError(400, 'لا يمكن إيقاف المالك');
  ['name', 'phone', 'active'].forEach((k) => req.body[k] !== undefined && user.set(k, req.body[k]));
  if (req.body.permissions) user.set('permissions', { ...user.permissions.toObject(), ...req.body.permissions });
  await user.save();
  res.json(user);
}));

module.exports = router;
