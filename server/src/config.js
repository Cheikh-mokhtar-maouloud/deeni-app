require('dotenv').config();

const config = {
  port: Number(process.env.PORT || 4000),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/kredi?replicaSet=rs0',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
  // In development the OTP code is returned in the API response instead of sent by SMS.
  devOtp: process.env.NODE_ENV !== 'production',
  publicBaseUrl: process.env.PUBLIC_BASE_URL || 'http://localhost:4000',

  anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
  transcribeModel: process.env.TRANSCRIBE_MODEL || 'gpt-transcribe',
  // Optional: URL of a self-hosted Whisper fine-tuned on Hassaniya. Takes priority when set.
  transcribeUrl: process.env.TRANSCRIBE_URL || '',

  whatsapp: {
    token: process.env.WHATSAPP_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
  },
  sms: {
    twilioSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFrom: process.env.TWILIO_FROM || '',
  },
  paymentsWebhookSecret: process.env.PAYMENTS_WEBHOOK_SECRET || '',
  uploadsDir: process.env.UPLOADS_DIR || 'uploads',
};

module.exports = config;
