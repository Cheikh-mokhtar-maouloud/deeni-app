const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { requireAuth } = require('./middleware/auth');
const { errorHandler } = require('./middleware/errors');
const misc = require('./routes/misc');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/', require('./routes/public'));
app.use('/api/payments/webhook', misc.paymentsWebhook);
app.use('/api/auth', require('./routes/auth'));

// Everything below needs a logged-in user.
app.use('/api', requireAuth);
app.use('/api/account', require('./routes/account'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/entries', require('./routes/entries'));
app.use('/api/voice', require('./routes/voice'));
app.use('/api/dictionary', misc.dictionary);
app.use('/api/families', misc.families);
app.use('/api/suppliers', misc.suppliers);
app.use('/api/payments', misc.payments);
app.use('/api/disputes', misc.disputes);
app.use('/api/dashboard', misc.dashboard);
app.use('/api/sync', misc.sync);

app.use((_req, res) => res.status(404).json({ error: 'غير موجود' }));
app.use(errorHandler);

module.exports = app;
