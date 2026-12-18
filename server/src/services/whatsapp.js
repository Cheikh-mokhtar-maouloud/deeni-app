const config = require('../config');
const { Message, Customer } = require('../models');

const toIntl = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length === 8 ? `222${digits}` : digits; // Mauritanian numbers have 8 digits
};

async function sendRaw(to, payload) {
  const { token, phoneNumberId, apiVersion } = config.whatsapp;
  if (!token || !phoneNumberId) return { ok: false, error: 'whatsapp_not_configured' };
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: toIntl(to), ...payload }),
  });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

/**
 * Sends a message to a customer. Everything except the consent request needs the customer's
 * consent first, so the merchant's number is not reported as spam.
 * Business-initiated messages must use templates approved by Meta: create templates named
 * kredi_consent, kredi_statement, kredi_reminder and kredi_entry_notice with one {{1}} body variable.
 */
async function sendToCustomer({ merchantId, customer, type, body }) {
  const c = customer.whatsappConsent || {};
  if (type !== 'consent_request' && c.status !== 'accepted') {
    return Message.create({ merchantId, customerId: customer._id, type, body, status: 'blocked_no_consent' });
  }
  if (!customer.phone) return Message.create({ merchantId, customerId: customer._id, type, body, status: 'failed', error: 'no_phone' });

  const result = await sendRaw(customer.phone, {
    type: 'template',
    template: {
      name: `kredi_${type}`,
      language: { code: 'ar' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: body }] }],
    },
  });
  if (type === 'consent_request' && result.ok) {
    await Customer.updateOne({ _id: customer._id }, { 'whatsappConsent.status': 'pending', 'whatsappConsent.updatedAt': new Date() });
  }
  return Message.create({
    merchantId,
    customerId: customer._id,
    type,
    body,
    status: result.ok ? 'sent' : 'failed',
    error: result.error,
    sentAt: result.ok ? new Date() : undefined,
  });
}

/** Incoming replies: "نعم" accepts, "لا" refuses. Called from the Meta webhook. */
async function handleIncomingReply(fromPhone, text) {
  const digits = String(fromPhone).replace(/\D/g, '').slice(-8);
  const answer = String(text || '').trim();
  const accepted = /^(نعم|ايه|إيه|oui|yes|1)$/i.test(answer);
  const refused = /^(لا|non|no|2)$/i.test(answer);
  if (!accepted && !refused) return 0;
  const res = await Customer.updateMany(
    { phone: { $regex: `${digits}$` }, 'whatsappConsent.status': 'pending' },
    { 'whatsappConsent.status': accepted ? 'accepted' : 'refused', 'whatsappConsent.updatedAt': new Date() }
  );
  return res.modifiedCount;
}

module.exports = { sendToCustomer, handleIncomingReply, toIntl };
