const express = require('express');
const jwt = require('jsonwebtoken');
const { randomUUID, randomInt, createHash } = require('node:crypto');
const { db } = require('../db/database');
const config = require('../config');
const { authenticated, roles, orderFor, guard } = require('../middleware/access');
const { calculateDistanceKm, calculateDeliveryFare, detectYopalZone } = require('../services/geo');
const { autoDispatchOrder } = require('../services/dispatch');
const router = express.Router();
router.use(authenticated);

const notFound = res => res.status(404).json({ error: 'Pedido no encontrado.' });
const checksum = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const view = (row, actor) => {
  if (!row) return null;
  const out = { ...row };
  if (row.client_id !== actor.id || row.status === 'delivered' || row.status === 'cancelled') delete out.otp_code;
  if (row.status === 'delivered' || row.status === 'cancelled') {
    delete out.driver_lat;
    delete out.driver_lng;
  }
  out.items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(row.id);
  return out;
};
function checkout(payload, actor) {
  const { merchant_id, items, delivery_address, delivery_lat, delivery_lng } = payload;
  const reference = payload.delivery_reference ?? '';
  const coupon = payload.coupon_code ?? '';
  const tip = payload.tip_amount ?? 0;
  const cash = payload.cash_amount_to_pay_with || null;
  if (typeof merchant_id !== 'string' ||
      typeof delivery_address !== 'string' || !delivery_address.trim() || delivery_address.length > 250 ||
      typeof reference !== 'string' || reference.length > 250 || typeof coupon !== 'string' || coupon.length > 40 ||
      !Array.isArray(items) || !items.length || items.length > 30 ||
      !Number.isSafeInteger(tip) || tip < 0 || tip > 50000 ||
      (cash !== null && (!Number.isSafeInteger(cash) || cash < 0 || cash > 2000000)) ||
      (payload.payment_method && payload.payment_method !== 'cash')) {
    return { error: 'Datos de pedido inválidos. El piloto no recibe pagos.' };
  }
  const merchant = db.prepare('SELECT id, name, lat, lng, is_open FROM merchants WHERE id = ?').get(merchant_id);
  if (!merchant || !merchant.is_open) return { error: 'El comercio no está disponible.' };
  if (!config.COVERAGE.contains(merchant.lat, merchant.lng) || !config.COVERAGE.contains(delivery_lat, delivery_lng)) {
    return { error: 'El comercio o la dirección está fuera de la cobertura piloto.' };
  }
  const lines = [];
  for (const row of items) {
    if (!row || typeof row.product_id !== 'string' || !Number.isSafeInteger(row.quantity) || row.quantity < 1 || row.quantity > 20) {
      return { error: 'Producto o cantidad inválidos.' };
    }
    // El piloto cobra solo productos base; los extras de precio variable quedan desactivados.
    if (row.selected_options && (!Array.isArray(row.selected_options) || row.selected_options.length)) {
      return { error: 'Los extras de productos aún no se admiten en el piloto.' };
    }
    const product = db.prepare('SELECT id, name, price FROM products WHERE id = ? AND merchant_id = ? AND is_available = 1')
      .get(row.product_id, merchant_id);
    if (!product || !Number.isSafeInteger(product.price) || product.price < 1 || product.price > 1000000) {
      return { error: 'Uno de los productos no está disponible.' };
    }
    lines.push({ product, quantity: row.quantity, total: product.price * row.quantity });
  }
  const subtotal = lines.reduce((sum, row) => sum + row.total, 0);
  if (subtotal > 1000000) return { error: 'El pedido supera el máximo del piloto.' };
  let discount = 0;
  const code = coupon.trim().toUpperCase();
  if (code) {
    const record = db.prepare('SELECT * FROM coupons WHERE upper(code) = ? AND is_active = 1').get(code);
    if (!record || subtotal < record.min_order_amount || !(record.discount_percent >= 0 && record.discount_percent <= 100)) {
      return { error: 'Cupón no aplicable.' };
    }
    discount = Math.max(0, Math.min(subtotal, Math.floor(subtotal * record.discount_percent / 100),
      Number.isFinite(record.max_discount) ? Math.floor(record.max_discount) : subtotal));
  }
  const zone = config.COVERAGE.city === 'yopal' ? detectYopalZone(delivery_lat, delivery_lng) : config.COVERAGE.label;
  const distance = calculateDistanceKm(merchant.lat, merchant.lng, delivery_lat, delivery_lng);
  const fee = calculateDeliveryFare(distance, zone);
  const service = config.PRICING.SERVICE_FEE;
  const total = subtotal - discount + fee + service + tip;
  if (cash !== null && cash < total) return { error: 'El efectivo simulado es menor al total.' };
  const fingerprint = checksum({ client: actor.id, merchant_id, lines, delivery_address, reference, delivery_lat, delivery_lng,
    zone, fee, service, discount, tip, total, cash });
  return { merchant, merchant_id, lines, delivery_address, reference, delivery_lat, delivery_lng, zone,
    discount, subtotal, fee, service, tip, total, cash, fingerprint };
}

router.post('/quote', roles('client'), (req, res) => {
  const q = checkout(req.body || {}, req.actor);
  if (q.error) return res.status(422).json(q);
  const quote_token = jwt.sign({ fingerprint: q.fingerprint }, config.JWT_SECRET, { expiresIn: '10m', audience: 'lupin-checkout', subject: req.actor.id });
  res.json({ quote_token, subtotal: q.subtotal, discount_amount: q.discount, delivery_fee: q.fee, service_fee: q.service,
    tip_amount: q.tip, total_amount: q.total, payment_mode: 'simulation_only' });
});

router.post('/', roles('client'), (req, res) => {
  const payload = req.body || {};
  const key = payload.checkout_key;
  if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key)) return res.status(400).json({ error: 'Identificador de confirmación inválido.' });
  const { quote_token, checkout_key, ...inputs } = payload;
  const requestFingerprint = checksum(inputs);
  const prev = db.prepare('SELECT fingerprint, order_id FROM checkout_requests WHERE client_id = ? AND request_key = ?').get(req.actor.id, key);
  if (prev) {
    if (prev.fingerprint !== requestFingerprint) return res.status(409).json({ error: 'La confirmación ya corresponde a otro pedido.' });
    return res.json({ order: view(db.prepare('SELECT * FROM orders WHERE id = ?').get(prev.order_id), req.actor) });
  }
  const q = checkout(payload, req.actor);
  if (q.error) return res.status(422).json(q);
  try {
    const quote = jwt.verify(quote_token, config.JWT_SECRET, { algorithms: ['HS256'], audience: 'lupin-checkout', subject: req.actor.id });
    if (quote.fingerprint !== q.fingerprint) throw new Error();
  } catch {
    return res.status(409).json({ error: 'Cotización vencida o modificada. Confirma el nuevo total.' });
  }
  const id = randomUUID();
  const create = db.transaction(() => {
    db.prepare(`INSERT INTO orders
      (id, order_number, client_id, client_name, client_phone, merchant_id, merchant_name, status, subtotal,
       delivery_fee, service_fee, tip_amount, discount_amount, total_amount, payment_method, payment_status, cash_amount_to_pay_with,
       cash_change_due, delivery_address, delivery_reference, delivery_lat, delivery_lng, delivery_zone, otp_code)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?, ?, ?, 'cash', 'simulated', ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, 'LUP-' + id.toUpperCase(), req.actor.id, req.actor.name, req.actor.phone, q.merchant_id, q.merchant.name,
        q.subtotal, q.fee, q.service, q.tip, q.discount, q.total, q.cash, q.cash === null ? null : q.cash - q.total,
        q.delivery_address.trim(), q.reference.trim(), q.delivery_lat, q.delivery_lng, q.zone, String(randomInt(1000, 10000)));
    const add = db.prepare(`INSERT INTO order_items
      (id, order_id, product_id, product_name, quantity, unit_price, total_price) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const row of q.lines) add.run(randomUUID(), id, row.product.id, row.product.name, row.quantity, row.product.price, row.total);
    db.prepare('INSERT INTO checkout_requests (client_id, request_key, fingerprint, order_id) VALUES (?, ?, ?, ?)')
      .run(req.actor.id, key, requestFingerprint, id);
  });
  create.immediate();
  const order = view(db.prepare('SELECT * FROM orders WHERE id = ?').get(id), req.actor);
  const { otp_code, ...notification } = order;
  const io = req.app.get('io');
  io?.to(`merchant:${q.merchant_id}`).emit('order:new', { order: notification });
  io?.to('admin_channel').emit('admin:order_created', { order: notification });
  res.status(201).json({ order });
});

router.get('/', (req, res) => {
  const { actor } = req;
  const clauses = [], params = [];
  if (actor.role === 'client') { clauses.push('o.client_id = ?'); params.push(actor.id); }
  else if (actor.role === 'merchant_admin') { clauses.push('m.user_id = ?'); params.push(actor.id); }
  else if (actor.role === 'driver') { clauses.push('d.user_id = ?'); params.push(actor.id); }
  else if (actor.role !== 'superadmin') return res.sendStatus(403);
  if (typeof req.query.status === 'string') { clauses.push('o.status = ?'); params.push(req.query.status); }
  const sql = `SELECT o.*, m.logo_url AS merchant_logo, m.address AS merchant_address, m.lat AS merchant_lat, m.lng AS merchant_lng
    FROM orders o JOIN merchants m ON m.id = o.merchant_id LEFT JOIN drivers d ON d.id = o.driver_id
    ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''} ORDER BY o.created_at DESC LIMIT 50`;
  res.json({ orders: db.prepare(sql).all(...params).map(o => view(o, actor)) });
});

const own = guard(req => orderFor(req.actor, req.params.id));
router.get('/:id', own, (req, res) => {
  const id = orderFor(req.actor, req.params.id).id;
  const order = db.prepare(`SELECT o.*, m.logo_url AS merchant_logo, m.address AS merchant_address, m.lat AS merchant_lat,
    m.lng AS merchant_lng, m.phone AS merchant_phone, d.vehicle_type AS driver_vehicle, d.plate_number AS driver_plate,
    d.lat AS driver_lat, d.lng AS driver_lng, d.rating AS driver_rating
    FROM orders o JOIN merchants m ON m.id = o.merchant_id LEFT JOIN drivers d ON d.id = o.driver_id WHERE o.id = ?`).get(id);
  const chat = db.prepare('SELECT * FROM order_chat_messages WHERE order_id = ? ORDER BY created_at ASC LIMIT 250').all(id);
  res.json({ order: { ...view(order, req.actor), chat } });
});

router.post('/:id/accept-driver', roles('driver'), own, (req, res) => {
  const { id, status } = orderFor(req.actor, req.params.id);
  if (status !== 'driver_assigned') return res.status(409).json({ error: 'El pedido no está listo para aceptar.' });
  const row = db.prepare(`SELECT o.*, m.address AS merchant_address, m.lat AS merchant_lat, m.lng AS merchant_lng
    FROM orders o JOIN merchants m ON m.id = o.merchant_id WHERE o.id = ?`).get(id);
  res.json({ order: view(row, req.actor) });
});

function broadcast(io, order) {
  const update = { orderId: order.id, status: order.status };
  io?.to(`order:${order.id}`).to(`merchant:${order.merchant_id}`).emit('order:status_update', update);
  if (order.driver_id) io?.to(`driver:${order.driver_id}`).emit('order:status_update', update);
  io?.to('admin_channel').emit('admin:order_updated', update);
}

router.patch('/:id/status', own, (req, res) => {
  const previous = orderFor(req.actor, req.params.id);
  const { status } = req.body || {};
  const transitions = Object.freeze({
    created: ['confirmed', 'preparing', 'cancelled'], confirmed: ['preparing', 'ready_for_pickup', 'cancelled'],
    preparing: ['ready_for_pickup', 'cancelled'], ready_for_pickup: ['cancelled'],
    driver_assigned: ['driver_at_merchant', 'on_the_way', 'cancelled'], driver_at_merchant: ['on_the_way', 'cancelled'],
    on_the_way: ['cancelled'], delivered: [], cancelled: []
  });
  const allowedByRole = {
    client: ['cancelled'], merchant_admin: ['confirmed', 'preparing', 'ready_for_pickup', 'cancelled'],
    driver: ['driver_at_merchant', 'on_the_way'],
    superadmin: ['confirmed', 'preparing', 'ready_for_pickup', 'cancelled']
  };
  if (previous.status === status) return res.json({ order: view(db.prepare('SELECT * FROM orders WHERE id = ?').get(previous.id), req.actor) });
  if (!transitions[previous.status]?.includes(status) || !allowedByRole[req.actor.role]?.includes(status) ||
      (req.actor.role === 'client' && previous.status !== 'created')) {
    return res.status(409).json({ error: 'Cambio de estado no permitido.' });
  }
  const change = db.transaction(() => {
    const time = { confirmed: 'confirmed_at', preparing: 'prepared_at', on_the_way: 'picked_up_at', cancelled: 'cancelled_at' }[status];
    db.prepare(`UPDATE orders SET status = ?${time ? ', ' + time + ' = CURRENT_TIMESTAMP' : ''} WHERE id = ?`).run(status, previous.id);
    if (status === 'cancelled' && previous.driver_id) {
      db.prepare('UPDATE drivers SET is_busy = 0, current_order_id = NULL WHERE id = ? AND current_order_id = ?').run(previous.driver_id, previous.id);
    }
  });
  change.immediate();
  const io = req.app.get('io');
  if (status === 'ready_for_pickup') autoDispatchOrder(previous.id, io);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(previous.id);
  broadcast(io, order);
  res.json({ order: view(order, req.actor) });
});

function confirmDelivery(req, res) {
  const { id } = orderFor(req.actor, req.params.id);
  const pin = req.body?.otp_code;
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin.trim())) return res.status(400).json({ error: 'PIN inválido.' });
  const complete = db.transaction(() => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (order.status === 'delivered') return { order, repeated: true };
    if (order.status !== 'on_the_way') return { status: 409, error: 'El pedido todavía no está en reparto.' };
    const attempts = db.prepare('SELECT attempts FROM order_pin_attempts WHERE order_id = ?').get(id)?.attempts || 0;
    if (attempts >= 5) return { status: 429, error: 'Límite de intentos. Contacta al operador del piloto.' };
    if (order.otp_code !== pin.trim()) {
      db.prepare(`INSERT INTO order_pin_attempts (order_id, attempts) VALUES (?, 1)
        ON CONFLICT(order_id) DO UPDATE SET attempts = attempts + 1`).run(id);
      return { status: 400, error: 'PIN incorrecto.' };
    }
    db.prepare("UPDATE orders SET status = 'delivered', delivered_at = CURRENT_TIMESTAMP, otp_code = NULL WHERE id = ?").run(id);
    if (order.driver_id) db.prepare('UPDATE drivers SET is_busy = 0, current_order_id = NULL, total_deliveries = total_deliveries + 1 WHERE id = ? AND current_order_id = ?')
      .run(order.driver_id, id);
    return { order: { ...order, status: 'delivered' } };
  });
  const result = complete.immediate();
  if (result.error) return res.status(result.status).json({ error: result.error });
  if (!result.repeated) broadcast(req.app.get('io'), result.order);
  res.json({ success: true });
}
router.post('/:id/verify-otp', roles('driver'), own, confirmDelivery);
router.post('/:id/confirm-otp', roles('driver'), own, confirmDelivery);

router.get('/:id/chat', own, (req, res) => {
  const { id } = orderFor(req.actor, req.params.id);
  res.json({ messages: db.prepare('SELECT * FROM order_chat_messages WHERE order_id = ? ORDER BY created_at ASC LIMIT 250').all(id) });
});
module.exports = router;
