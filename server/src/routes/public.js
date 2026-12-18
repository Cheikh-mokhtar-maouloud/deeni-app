// Routes that need no login: the customer page and the WhatsApp webhook.
const express = require('express');
const path = require('path');
const { Customer, Entry, Merchant, Dispute } = require('../models');
const { ah, HttpError } = require('../middleware/errors');
const { handleIncomingReply } = require('../services/whatsapp');

const router = express.Router();

router.use('/brand', express.static(path.join(__dirname, '../../public/brand'), { maxAge: '7d' }));
router.get('/icon-192.png', (_req, res) => res.sendFile(path.join(__dirname, '../../public/icon-192.png')));

// The customer sees only his own account, from his private link.
router.get('/p/:token', (_req, res) => res.sendFile(path.join(__dirname, '../../public/portal.html')));

router.get('/api/portal/:token', ah(async (req, res) => {
  const customer = await Customer.findOne({ portalToken: req.params.token });
  if (!customer) throw new HttpError(404, 'الرابط غير صحيح');
  const merchant = await Merchant.findById(customer.merchantId).select('shopName currencyDisplay');
  const entries = await Entry.find({ partyId: customer._id, status: 'confirmed' })
    .sort({ occurredAt: -1 })
    .limit(300)
    .select('type description items amount balanceAfter occurredAt'); // never the audio or who typed it
  res.json({ shopName: merchant.shopName, currency: merchant.currencyDisplay, name: customer.name, balance: customer.balance, dueDay: customer.dueDay, entries });
}));

router.post('/api/portal/:token/dispute', express.json(), ah(async (req, res) => {
  const customer = await Customer.findOne({ portalToken: req.params.token });
  if (!customer) throw new HttpError(404, 'الرابط غير صحيح');
  const message = String(req.body.message || '').slice(0, 500);
  let entryId;
  if (req.body.entryId && (await Entry.exists({ _id: req.body.entryId, partyId: customer._id }))) entryId = req.body.entryId;
  const open = await Dispute.countDocuments({ customerId: customer._id, status: 'open' });
  if (open >= 5) throw new HttpError(429, 'لديك بلاغات مفتوحة كثيرة');
  await Dispute.create({ merchantId: customer.merchantId, customerId: customer._id, entryId, message });
  res.status(201).json({ ok: true });
}));

// Meta WhatsApp webhook: verification + customer replies to the consent request.
router.get('/webhooks/whatsapp', (req, res) => {
  if (req.query['hub.verify_token'] && req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});
router.post('/webhooks/whatsapp', express.json(), ah(async (req, res) => {
  const changes = req.body?.entry?.flatMap((e) => e.changes || []) || [];
  for (const ch of changes) {
    for (const m of ch.value?.messages || []) {
      const text = m.text?.body || m.button?.text || m.interactive?.button_reply?.title;
      if (m.from && text) await handleIncomingReply(m.from, text);
    }
  }
  res.sendStatus(200);
}));

module.exports = router;
