const { randomUUID } = require('node:crypto');
const { db } = require('../db/database');
const { actorForToken, orderFor, merchantFor, driverFor } = require('../middleware/access');
const { coordinates } = require('./coverage');

function setupSocketIO(io) {
  io.use((socket, next) => {
    const actor = actorForToken(socket.handshake.auth?.token);
    if (!actor) return next(new Error('Inicia sesión para acceder al seguimiento.'));
    socket.data.token = socket.handshake.auth.token;
    next();
  });
  io.on('connection', socket => {
    let lastLocationAt = 0;
    let lastChatAt = 0;
    let adminJoined = false;
    let orderRoom = null;
    socket.use((packet, next) => {
      const actor = actorForToken(socket.data.token);
      if (!actor) { socket.disconnect(true); return; }
      socket.data.actor = actor;
      next();
    });
    socket.on('join:order', id => {
      if (typeof id !== 'string') return;
      const order = orderFor(socket.data.actor, id);
      if (!order || ['delivered', 'cancelled'].includes(order.status)) return;
      if (orderRoom) socket.leave(orderRoom);
      orderRoom = `order:${order.id}`;
      socket.join(orderRoom);
    });
    socket.on('join:merchant', id => {
      if (typeof id === 'string' && merchantFor(socket.data.actor, id)) socket.join(`merchant:${id}`);
    });
    socket.on('join:driver', id => {
      if (typeof id !== 'string') return;
      const driver = driverFor(socket.data.actor, id);
      if (driver) socket.join(`driver:${driver.id}`);
    });
    socket.on('join:admin', () => {
      if (!adminJoined && socket.data.actor.role === 'superadmin') {
        socket.join('admin_channel');
        adminJoined = true;
      }
    });
    socket.on('driver:update_location', data => {
      if (socket.data.actor.role !== 'driver' || !data || Date.now() - lastLocationAt < 1500) return;
      const driver = driverFor(socket.data.actor, socket.data.actor.id);
      if (!driver?.current_order_id || !coordinates(data.lat, data.lng)) return;
      const order = orderFor(socket.data.actor, driver.current_order_id);
      if (!order || order.status !== 'on_the_way') return;
      const heading = Number.isFinite(data.heading) && data.heading >= 0 && data.heading <= 360 ? data.heading : 0;
      const speed = Number.isFinite(data.speed) && data.speed >= 0 && data.speed <= 160 ? data.speed : 0;
      lastLocationAt = Date.now();
      db.prepare('UPDATE drivers SET lat = ?, lng = ?, heading = ?, speed = ?, last_ping_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(data.lat, data.lng, heading, speed, driver.id);
      const update = { driverId: driver.id, lat: data.lat, lng: data.lng, heading, speed };
      io.to(`order:${order.id}`).emit('driver:location_changed', update);
      io.to('admin_channel').emit('admin:driver_moved', update);
    });
    socket.on('chat:send_message', data => {
      if (!data || typeof data.message !== 'string' || typeof data.orderId !== 'string' || Date.now() - lastChatAt < 700) return;
      const actor = socket.data.actor;
      const order = orderFor(actor, data.orderId);
      const message = data.message.trim();
      if (!order || ['delivered', 'cancelled'].includes(order.status) || !message || message.length > 600) return;
      lastChatAt = Date.now();
      const id = randomUUID();
      db.prepare(`INSERT INTO order_chat_messages (id, order_id, sender_id, sender_role, message)
        VALUES (?, ?, ?, ?, ?)`).run(id, order.id, actor.id, actor.role, message);
      io.to(`order:${order.id}`).emit('chat:new_message', { id, orderId: order.id, senderId: actor.id, senderRole: actor.role,
        sender_id: actor.id, sender_role: actor.role, message, createdAt: new Date().toISOString() });
    });
  });
}

module.exports = { setupSocketIO };
