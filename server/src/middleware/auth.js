const jwt = require('jsonwebtoken');
const config = require('../config');
const { User } = require('../models');
const { HttpError } = require('./errors');

function sign(user) {
  return jwt.sign({ sub: String(user._id), m: String(user.merchantId) }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'سجّل الدخول أولاً');
    const payload = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(payload.sub);
    if (!user || !user.active) throw new HttpError(401, 'الحساب غير نشط');
    req.user = user;
    next();
  } catch (err) {
    next(err.status ? err : new HttpError(401, 'انتهت الجلسة، سجّل الدخول من جديد'));
  }
}

// The owner can do everything. A worker needs the named permission.
const can = (permission) => (req, _res, next) => {
  if (req.user.role === 'owner' || req.user.permissions?.[permission]) return next();
  next(new HttpError(403, 'ليست لديك صلاحية لهذا'));
};

const ownerOnly = (req, _res, next) => (req.user.role === 'owner' ? next() : next(new HttpError(403, 'هذا للمالك فقط')));

module.exports = { sign, requireAuth, can, ownerOnly };
