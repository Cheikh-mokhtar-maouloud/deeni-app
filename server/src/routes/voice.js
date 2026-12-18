const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const config = require('../config');
const { Customer, Dictionary, Merchant } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const ai = require('../services/ai');

fs.mkdirSync(path.join(config.uploadsDir, 'audio'), { recursive: true });
const upload = multer({ dest: path.join(config.uploadsDir, 'tmp'), limits: { fileSize: 15 * 1024 * 1024 } });

async function context(merchantId) {
  const [customers, dict, merchant] = await Promise.all([
    Customer.find({ merchantId }).select('name nicknames').lean(),
    Dictionary.find({ merchantId }).lean(),
    Merchant.findById(merchantId).lean(),
  ]);
  const dictionary = dict.map((d) => ({ phrase: d.phrase, kind: d.kind, customerId: d.customerId && String(d.customerId), meaning: d.meaning }));
  // Nicknames from the dictionary are added to the customer they belong to.
  for (const d of dict) {
    if (d.kind === 'nickname' && d.customerId) {
      const c = customers.find((x) => String(x._id) === String(d.customerId));
      if (c) c.nicknames = [...(c.nicknames || []), d.phrase];
    }
  }
  return { customers, dictionary, currencyDisplay: merchant.currencyDisplay };
}

/**
 * Voice -> text -> proposed entries. NOTHING is saved here: the app shows the
 * confirmation screen and the merchant confirms, then the app calls POST /entries.
 */
router.post('/', upload.single('audio'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'لا يوجد تسجيل');
  const keep = path.join(config.uploadsDir, 'audio', `${req.file.filename}.m4a`);
  fs.renameSync(req.file.path, keep);
  const transcript = await ai.transcribe(keep, req.file.mimetype);
  const parsed = await ai.parseUtterance({ transcript, ...(await context(req.user.merchantId)) });
  res.json({ transcript, audioUrl: `/api/voice/audio/${path.basename(keep)}`, ...parsed });
}));

// Same thing from typed text (useful offline-later processing and for testing).
router.post('/text', ah(async (req, res) => {
  const transcript = String(req.body.text || '').trim();
  if (!transcript) throw new HttpError(400, 'لا يوجد نص');
  res.json({ transcript, ...(await ai.parseUtterance({ transcript, ...(await context(req.user.merchantId)) })) });
}));

// Photo of the old paper notebook -> lines to confirm one by one in the app.
router.post('/notebook', upload.single('image'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'لا توجد صورة');
  const data = fs.readFileSync(req.file.path).toString('base64');
  fs.unlinkSync(req.file.path);
  const mediaType = ['image/png', 'image/webp'].includes(req.file.mimetype) ? req.file.mimetype : 'image/jpeg';
  res.json({ lines: await ai.readNotebookPage(data, mediaType) });
}));

// Voice recordings stay with the merchant: only his own logged-in users can play them.
router.get('/audio/:name', ah(async (req, res) => {
  const name = path.basename(req.params.name);
  const { Entry } = require('../models');
  const owned = await Entry.exists({ merchantId: req.user.merchantId, audioUrl: `/api/voice/audio/${name}` });
  if (!owned) throw new HttpError(404, 'غير موجود');
  res.sendFile(path.resolve(config.uploadsDir, 'audio', name));
}));

module.exports = router;
