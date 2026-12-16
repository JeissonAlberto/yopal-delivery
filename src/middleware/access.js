const jwt = require('jsonwebtoken');
const { db } = require('../db/database');
const config = require('../config');

function actorForToken(token) {
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
    return typeof decoded.id === 'string'
      ? db.prepare('SELECT id, role, name, phone FROM users WHERE id = ? AND is_active = 1').get(decoded.id) || null
      : null;
  } catch { return null; }
}

function authenticated(req, res, next) {
  const token = /^Bearer ([^ ]+)$/.exec(req.headers.authorization || '')?.[1];
  const actor = token && actorForToken(token);
  if (!actor) return res.status(401).json({ error: 'Inicia sesión para continuar.' });
  req.actor = actor;
  next();
}

function roles(...allowed) {
  return (req, res, next) => allowed.includes(req.actor.role)
    ? next() : res.status(403).json({ error: 'No tienes permiso para esta operación.' });
}

function merchantFor(actor, id) {
  const merchant = db.prepare('SELECT id, user_id FROM merchants WHERE id = ?').get(id || '');
  return merchant && (actor.role === 'superadmin' || (actor.role === 'merchant_admin' && merchant.user_id === actor.id));
}

function driverFor(actor, id) {
  const driver = db.prepare('SELECT id, user_id, current_order_id FROM drivers WHERE id = ? OR user_id = ?').get(id || '', id || '');
  return driver && (actor.role === 'superadmin' || (actor.role === 'driver' && driver.user_id === actor.id)) ? driver : null;
}

function orderFor(actor, id) {
  const order = db.prepare('SELECT id, client_id, merchant_id, driver_id, status FROM orders WHERE id = ? OR order_number = ?')
    .get(id || '', id || '');
  if (!order) return null;
  if (actor.role === 'superadmin' ||
      (actor.role === 'client' && order.client_id === actor.id) ||
      (actor.role === 'merchant_admin' && merchantFor(actor, order.merchant_id)) ||
      (actor.role === 'driver' && order.driver_id && driverFor(actor, order.driver_id))) return order;
  return null;
}

function guard(check) {
  return (req, res, next) => check(req)
    ? next() : res.status(404).json({ error: 'Registro no encontrado.' });
}

const pilotDisabled = (req, res) => res.status(403).json({ error: 'No disponible en el piloto sin cobros.' });
module.exports = { actorForToken, authenticated, roles, merchantFor, driverFor, orderFor, guard, pilotDisabled };
