const { describe, test, before: beforeAll, after: afterAll } = require('node:test');
const { expect } = require('expect');
process.env.MONGO_URI = process.env.TEST_MONGO_URI || 'mongodb://localhost:27017/kredi_test?replicaSet=rs0';
process.env.PAYMENTS_WEBHOOK_SECRET = 'test-secret';

const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { AuditLog } = require('../src/models');
const { enforceNoInventedAmounts } = require('../src/services/ai');
const config = require('../src/config');
config.paymentsWebhookSecret = 'test-secret';

let token;
const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function login(phone) {
  const r1 = await request(app).post('/api/auth/request-code').send({ phone });
  const r2 = await request(app).post('/api/auth/verify').send({ phone, code: r1.body.devCode, shopName: 'دكان النور' });
  return r2.body;
}

describe('Kredi API', () => {
  let customer;

  test('login with phone code creates the shop', async () => {
    const r = await login('22334455');
    expect(r.isNew).toBe(true);
    expect(r.user.role).toBe('owner');
    token = r.token;
    const again = await login('22334455');
    expect(again.isNew).toBe(false); // same number on a new phone gets the same shop back
  });

  test('wrong code is refused', async () => {
    await request(app).post('/api/auth/request-code').send({ phone: '11112222' });
    const r = await request(app).post('/api/auth/verify').send({ phone: '11112222', code: '000000' });
    expect(r.status).toBe(400);
  });

  test('create customer', async () => {
    const r = await request(app).post('/api/customers').set(auth()).send({ name: 'محمد', nicknames: ['الشيباني'], phone: '44556677', creditLimit: 5000, dueDay: 28 });
    expect(r.status).toBe(201);
    customer = r.body.customer;
  });

  test('debt with items adds up only the amounts the merchant said', async () => {
    const r = await request(app).post('/api/entries').set(auth()).send({
      partyId: customer._id, type: 'debt', items: [{ text: 'نص خبزة', amount: 50 }, { text: 'جبن', amount: 75 }], clientId: 'c1',
    });
    expect(r.status).toBe(201);
    expect(r.body.entry.amount).toBe(125);
    expect(r.body.entry.balanceAfter).toBe(125);
  });

  test('item without price goes to the "no price" list and does not touch the balance', async () => {
    const r = await request(app).post('/api/entries').set(auth()).send({ partyId: customer._id, type: 'debt', items: [{ text: 'خبز بالجبن', amount: null }] });
    expect(r.body.pending).toBe(true);
    expect(r.body.entry.status).toBe('pending_price');
    const c = await request(app).get(`/api/customers/${customer._id}`).set(auth());
    expect(c.body.customer.balance).toBe(125);
    const p = await request(app).get('/api/entries/pending').set(auth());
    expect(p.body).toHaveLength(1);

    const done = await request(app).post(`/api/entries/${r.body.entry._id}/price`).set(auth()).send({ amount: 200 });
    expect(done.body.status).toBe('confirmed');
    expect(done.body.balanceAfter).toBe(325);
  });

  test('completing a price without an amount is refused', async () => {
    const r = await request(app).post('/api/entries').set(auth()).send({ partyId: customer._id, type: 'debt', items: [{ text: 'زيت' }] });
    const done = await request(app).post(`/api/entries/${r.body.entry._id}/price`).set(auth()).send({});
    expect(done.status).toBe(400);
  });

  test('sending the same offline entry twice records it once', async () => {
    const body = { entries: [{ clientId: 'off-1', partyId: customer._id, type: 'debt', amount: 100, description: 'أتاي' }] };
    await request(app).post('/api/sync/push').set(auth()).send(body);
    await request(app).post('/api/sync/push').set(auth()).send(body);
    const c = await request(app).get(`/api/customers/${customer._id}`).set(auth());
    expect(c.body.customer.balance).toBe(425);
  });

  test('unusual amount and over limit warnings', async () => {
    const r = await request(app).post('/api/entries/check').set(auth()).send({ partyId: customer._id, type: 'debt', amount: 5000 });
    const codes = r.body.warnings.map((w) => w.code);
    expect(codes).toContain('unusual_amount');
    expect(codes).toContain('over_limit');
  });

  test('payment, edit with reason, void, and the audit log', async () => {
    const pay = await request(app).post('/api/entries').set(auth()).send({ partyId: customer._id, type: 'payment', amount: 200 });
    expect(pay.body.entry.balanceAfter).toBe(225);

    const noReason = await request(app).patch(`/api/entries/${pay.body.entry._id}`).set(auth()).send({ amount: 300 });
    expect(noReason.status).toBe(400);

    const edited = await request(app).patch(`/api/entries/${pay.body.entry._id}`).set(auth()).send({ amount: 300, reason: 'خطأ في الكتابة' });
    expect(edited.body.balanceAfter).toBe(125);

    const voided = await request(app).post(`/api/entries/${pay.body.entry._id}/void`).set(auth()).send({ reason: 'لم يدفع' });
    expect(voided.body.status).toBe('voided');
    const c = await request(app).get(`/api/customers/${customer._id}`).set(auth());
    expect(c.body.customer.balance).toBe(425);

    const log = await request(app).get(`/api/entries/audit/log?entryId=${pay.body.entry._id}`).set(auth());
    expect(log.body.map((l) => l.action)).toEqual(['void', 'edit', 'create']);
    expect(log.body[1].before.amount).toBe(200);
    expect(log.body[1].after.amount).toBe(300);
  });

  test('audit log cannot be deleted', async () => {
    await expect(AuditLog.deleteMany({})).rejects.toThrow();
  });

  test('worker without permission cannot edit and cannot see totals', async () => {
    const w = await request(app).post('/api/account/users').set(auth()).send({ name: 'العامل', permissions: { addEntries: true } });
    const ownerToken = token;
    await request(app).post('/api/auth/pin').set(auth()).send({ pin: '1234' }); // owner pin
    // the worker sets a PIN through the owner token is not allowed, so sign in as worker via switch after setting his pin directly
    const { User } = require('../src/models');
    const bcrypt = require('bcryptjs');
    await User.updateOne({ _id: w.body._id }, { pinHash: await bcrypt.hash('5555', 10) });
    const sw = await request(app).post('/api/auth/switch-user').set(auth()).send({ userId: w.body._id, pin: '5555' });
    token = sw.body.token;
    const list = await request(app).get('/api/customers').set(auth());
    expect(list.body[0].balance).toBeUndefined();
    const anyEntry = await request(app).get('/api/entries/recent').set(auth());
    const edit = await request(app).patch(`/api/entries/${anyEntry.body[0]._id}`).set(auth()).send({ amount: 1, reason: 'x' });
    expect(edit.status).toBe(403);
    const add = await request(app).post('/api/entries').set(auth()).send({ partyId: customer._id, type: 'debt', amount: 50 });
    expect(add.status).toBe(201);
    expect(add.body.entry.createdBy).toBe(w.body._id); // we know who recorded it
    token = ownerToken;
  });

  test('monthly statement carries the balance', async () => {
    const r = await request(app).get(`/api/customers/${customer._id}/statement`).set(auth());
    expect(r.body.closingBalance).toBe(475);
    expect(r.body.text).toContain('محمد');
  });

  test('WhatsApp is blocked until the customer agrees', async () => {
    const r = await request(app).post(`/api/customers/${customer._id}/whatsapp/reminder`).set(auth());
    expect(r.body.status).toBe('blocked_no_consent');
  });

  test('customer page shows only his account, and he can report a mistake', async () => {
    const c = await request(app).get(`/api/customers/${customer._id}`).set(auth());
    const t = c.body.customer.portalToken;
    const p = await request(app).get(`/api/portal/${t}`);
    expect(p.body.balance).toBe(475);
    expect(p.body.entries[0].audioUrl).toBeUndefined();
    expect(p.body.entries[0].createdBy).toBeUndefined();
    const d = await request(app).post(`/api/portal/${t}/dispute`).send({ message: 'لم آخذ الأتاي' });
    expect(d.status).toBe(201);
    expect((await request(app).get('/api/portal/wrong')).status).toBe(404);
  });

  test('mobile payment: known phone is recorded, unknown phone asks the merchant', async () => {
    const hook = (body) => request(app).post('/api/payments/webhook').set('x-kredi-secret', 'test-secret').send({ merchantPhone: '22334455', provider: 'bankily', ...body });
    const known = await hook({ providerRef: 'B1', senderPhone: '+222 44556677', amount: 75 });
    expect(known.body.status).toBe('matched');
    const unknown = await hook({ providerRef: 'B2', senderPhone: '99999999', amount: 100 });
    const list = await request(app).get('/api/payments').set(auth());
    const byRef = Object.fromEntries(list.body.map((p) => [p.providerRef, p.status]));
    expect(byRef.B1).toBe('matched');
    expect(byRef.B2).toBe('needs_merchant');
    const assigned = await request(app).post(`/api/payments/${unknown.body._id}/assign`).set(auth()).send({ customerId: customer._id });
    expect(assigned.body.status).toBe('matched');
    const c = await request(app).get(`/api/customers/${customer._id}`).set(auth());
    expect(c.body.customer.balance).toBe(300);
    const bad = await request(app).post('/api/payments/webhook').send({ merchantPhone: '22334455', provider: 'bankily', providerRef: 'X', amount: 1 });
    expect(bad.status).toBe(401);
  });

  test('family: father pays for everyone', async () => {
    const son = (await request(app).post('/api/customers').set(auth()).send({ name: 'أحمد ولد محمد' })).body.customer;
    await request(app).post('/api/entries').set(auth()).send({ partyId: son._id, type: 'debt', amount: 100 });
    const fam = await request(app).post('/api/families').set(auth()).send({ name: 'عائلة محمد', payerCustomerId: customer._id, memberIds: [son._id] });
    let list = await request(app).get('/api/families').set(auth());
    expect(list.body[0].total).toBe(400);
    await request(app).post(`/api/families/${fam.body._id}/pay`).set(auth()).send({ amount: 400 });
    list = await request(app).get('/api/families').set(auth());
    expect(list.body[0].total).toBe(0);
  });

  test('bad debt is moved aside and can come back', async () => {
    const x = (await request(app).post('/api/customers').set(auth()).send({ name: 'سافر' })).body.customer;
    await request(app).post('/api/entries').set(auth()).send({ partyId: x._id, type: 'debt', amount: 900 });
    await request(app).post(`/api/customers/${x._id}/bad-debt`).set(auth());
    let d = await request(app).get('/api/dashboard').set(auth());
    expect(d.body.badDebtTotal).toBe(900);
    expect(d.body.totalOwed).toBe(0);
    await request(app).post(`/api/customers/${x._id}/restore`).set(auth());
    d = await request(app).get('/api/dashboard').set(auth());
    expect(d.body.totalOwed).toBe(900);
  });

  test('suppliers: what I owe and the net', async () => {
    const s = await request(app).post('/api/suppliers').set(auth()).send({ name: 'تاجر الجملة' });
    await request(app).post('/api/entries').set(auth()).send({ partyType: 'supplier', partyId: s.body._id, type: 'debt', amount: 600 });
    const r = await request(app).get('/api/suppliers').set(auth());
    expect(r.body.iOwe).toBe(600);
    expect(r.body.net).toBe(r.body.owedToMe - 600);
  });
});

describe('AI safety net: no invented amounts', () => {
  const customers = [{ id: 'a1', name: 'فاطمة', nicknames: [] }];
  test('amount not present in the transcript is removed', () => {
    const out = enforceNoInventedAmounts(
      {
        entries: [{ customer_said: 'فاطمة', customer_id: 'a1', type: 'debt', items: [{ text: 'خبز بالجبن', amount: 200, amount_words: 'بـ200' }], total_stated: null, total_words: null }],
        unknown_names: [],
      },
      'فاطمة خذات خبز بالجبن',
      customers
    );
    expect(out.entries[0].items[0].amount).toBeNull();
    expect(out.entries[0].needsPrice).toBe(true);
  });
  test('amounts that were said are kept and added', () => {
    const out = enforceNoInventedAmounts(
      {
        entries: [{ customer_said: 'فاطمة', customer_id: 'a1', type: 'debt', items: [{ text: 'نص خبزة', amount: 50, amount_words: 'بـ50' }, { text: 'جبن', amount: 75, amount_words: 'بـ75' }], total_stated: null, total_words: null }],
        unknown_names: [],
      },
      'فاطمة خذات نص خبزة بـ50 وجبن بـ75',
      customers
    );
    expect(out.entries[0].amount).toBe(125);
  });
  test('unknown customer id is dropped', () => {
    const out = enforceNoInventedAmounts(
      { entries: [{ customer_said: 'x', customer_id: 'zzz', type: 'debt', items: [], total_stated: null, total_words: null }], unknown_names: ['x'] },
      'x',
      customers
    );
    expect(out.entries[0].customerId).toBeNull();
  });
});
