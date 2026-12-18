const config = require('../config');
const { toIntl } = require('./whatsapp');

async function sendSms(phone, text) {
  const { twilioSid, twilioToken, twilioFrom } = config.sms;
  if (!twilioSid) {
    console.log(`[sms:dev] to ${phone}: ${text}`);
    return;
  }
  const body = new URLSearchParams({ To: `+${toIntl(phone)}`, From: twilioFrom, Body: text });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}` },
    body,
  });
  if (!res.ok) throw new Error(`SMS failed: ${await res.text()}`);
}

module.exports = { sendSms };
