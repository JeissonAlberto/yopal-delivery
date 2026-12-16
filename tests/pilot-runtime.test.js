const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { once } = require('node:events');

test('pedido privado completa cotización, despacho, PIN, reintento y copia SQLite', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'lupin-pilot-'));
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.PORT = '0';
  process.env.HOST = '127.0.0.1';
  process.env.DB_FILE = join(folder, 'pilot.sqlite');
  let server, db;
  try {
    const bcrypt = require('bcryptjs');
    const SQLite = require('better-sqlite3');
    db = require('../src/db/database').db;
    require('../src/db/database').initDatabase();
    const uid = role => 'test-' + role;
    const password = randomBytes(16).toString('hex');
    const hash = await bcrypt.hash(password, 10);
    const actor = db.prepare('INSERT INTO users (id, name, email, phone, role, password_hash) VALUES (?, ?, ?, ?, ?, ?)');
    for (const [i, role] of ['client', 'merchant_admin', 'driver'].entries()) {
      actor.run(uid(role), role, role + '@example.invalid', '300000000' + i, role, hash);
    }
    db.prepare(`INSERT INTO merchants (id, user_id, name, slug, category, address, lat, lng)
      VALUES ('test-shop', 'test-merchant_admin', 'Laboratorio', 'lab', 'Prueba', 'Dirección ficticia', 5.3377, -72.3958)`).run();
    db.prepare(`INSERT INTO products (id, merchant_id, name, price)
      VALUES ('test-item', 'test-shop', 'Producto de prueba', 18000)`).run();
    db.prepare(`INSERT INTO drivers (id, user_id, name, phone, lat, lng, is_online)
      VALUES ('test-driver-record', 'test-driver', 'Repartidor de prueba', '3000000002', 5.3377, -72.3958, 1)`).run();
    ({ server } = require('../src/server'));
    if (!server.listening) await once(server, 'listening');
    const http = 'http://127.0.0.1:' + server.address().port;
    async function api(path, method, body, token, expected = 200) {
      const response = await fetch(http + '/api' + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
      });
      const content = await response.json();
      assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(content));
      return content;
    }
    assert.equal((await api('/health', 'GET')).payments, 'simulation_only');
    const [client, merchant, driver] = await Promise.all(['client', 'merchant_admin', 'driver'].map(async role =>
      (await api('/auth/login', 'POST', { email: role + '@example.invalid', password })).token));
    const payload = { merchant_id: 'test-shop', items: [{ product_id: 'test-item', quantity: 1 }],
      payment_method: 'cash', delivery_address: 'Otra dirección ficticia', delivery_lat: 5.338, delivery_lng: -72.397 };
    const quote = await api('/orders/quote', 'POST', payload, client);
    assert.equal(quote.payment_mode, 'simulation_only');
    const orderInput = { ...payload, checkout_key: randomUUID(), quote_token: quote.quote_token };
    const ordered = (await api('/orders', 'POST', orderInput, client, 201)).order;
    assert.equal(ordered.total_amount, quote.total_amount);
    assert.equal(ordered.payment_status, 'simulated');
    const repeat = (await api('/orders', 'POST', orderInput, client)).order;
    assert.equal(repeat.id, ordered.id);
    const orderPath = '/orders/' + ordered.id;
    const marketList = await api('/orders', 'GET', undefined, merchant);
    assert.equal(marketList.orders[0].id, ordered.id);
    assert.equal(marketList.orders[0].otp_code, undefined);
    await api(orderPath + '/status', 'PATCH', { status: 'preparing' }, merchant);
    const dispatched = await api(orderPath + '/status', 'PATCH', { status: 'ready_for_pickup' }, merchant);
    assert.equal(dispatched.order.status, 'driver_assigned');
    await api(orderPath + '/accept-driver', 'POST', {}, driver);
    await api(orderPath + '/status', 'PATCH', { status: 'on_the_way' }, driver);
    await api(orderPath + '/verify-otp', 'POST', { otp_code: ordered.otp_code }, driver);
    const delivered = (await api(orderPath, 'GET', undefined, client)).order;
    assert.equal(delivered.status, 'delivered');
    assert.equal(delivered.payment_status, 'simulated');
    assert.equal(delivered.otp_code, undefined);
    const destination = join(folder, 'backup.sqlite');
    const copy = spawnSync(process.execPath, ['scripts/backup-sqlite.js', destination], { encoding: 'utf8' });
    assert.equal(copy.status, 0, copy.stderr);
    const restored = new SQLite(destination, { readonly: true, fileMustExist: true });
    try {
      assert.deepEqual(restored.prepare('SELECT status, payment_status FROM orders').all(), [{ status: 'delivered', payment_status: 'simulated' }]);
    } finally { restored.close(); }
  } finally {
    if (server?.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    if (db?.open) db.close();
    await rm(folder, { recursive: true, force: true });
  }
});
