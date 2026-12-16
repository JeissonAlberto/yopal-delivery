const express = require('express');
const router = express.Router();
const { authenticated, roles, driverFor, guard, pilotDisabled } = require('../middleware/access');
const { db } = require('../db/database');

// Listar repartidores activos y online (para Torre de Control y Despacho)
router.use(authenticated);
router.get('/active', roles('superadmin'), (req, res) => {
  try {
    const drivers = db.prepare(`
      SELECT id, user_id, name, phone, vehicle_type, plate_number, lat, lng, heading, speed,
             is_online, is_busy, balance_cash_collected, balance_earnings, rating, total_deliveries, current_order_id, last_ping_at
      FROM drivers
      WHERE is_online = 1
    `).all();

    res.json({ drivers });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando repartidores activos' });
  }
});

// Detalle de un repartidor
const ownDriver = guard(req => driverFor(req.actor, req.params.id));
router.get('/:id', ownDriver, (req, res) => {
  try {
    const { id } = req.params;
    const driver = db.prepare('SELECT * FROM drivers WHERE id = ? OR user_id = ?').get(id, id);
    if (!driver) return res.status(404).json({ error: 'Repartidor no encontrado' });

    // Historial de transacciones de billetera
    const ledger = db.prepare('SELECT * FROM driver_wallet_ledger WHERE driver_id = ? ORDER BY created_at DESC LIMIT 20').all(driver.id);

    // Pedido actual si existe
    let currentOrder = null;
    if (driver.current_order_id) {
      currentOrder = db.prepare(`
        SELECT o.id, o.order_number, o.client_name, o.client_phone, o.delivery_lat, o.delivery_lng, o.delivery_address, o.delivery_reference, o.status, o.payment_method, o.total_amount, o.cash_change_due, m.name as merchant_name, m.address as merchant_address, m.lat as merchant_lat, m.lng as merchant_lng, m.phone as merchant_phone
        FROM orders o
        JOIN merchants m ON o.merchant_id = m.id
        WHERE o.id = ?
      `).get(driver.current_order_id);
    }

    res.json({ driver, ledger, currentOrder });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando datos de repartidor' });
  }
});

// Cambiar estado Online / Offline
router.patch('/:id/toggle-online', ownDriver, (req, res) => {
  try {
    const { id } = req.params;
    const driver = db.prepare('SELECT is_online FROM drivers WHERE id = ? OR user_id = ?').get(id, id);
    if (!driver) return res.status(404).json({ error: 'Repartidor no encontrado' });

    const newStatus = driver.is_online ? 0 : 1;
    db.prepare('UPDATE drivers SET is_online = ? WHERE id = ? OR user_id = ?').run(newStatus, id, id);

    const io = req.app.get('io');
    if (io) {
      io.to('admin_channel').emit('admin:driver_status_changed', { driverId: id, is_online: newStatus });
    }

    res.json({ success: true, is_online: newStatus });
  } catch (err) {
    res.status(500).json({ error: 'Error al cambiar estado' });
  }
});

// Actualizar coordenadas GPS
router.post('/:id/location', ownDriver, roles('driver'), (req, res) => {
  try {
    const { id } = req.params;
    const { lat, lng, heading = 0, speed = 0, order_id } = req.body;

    const parsedLat = parseFloat(lat);
    const parsedLng = parseFloat(lng);

    if (isNaN(parsedLat) || isNaN(parsedLng) || parsedLat < -90 || parsedLat > 90 || parsedLng < -180 || parsedLng > 180) {
      return res.status(400).json({ error: 'Coordenadas GPS de telemetría inválidas o fuera de rango' });
    }

    db.prepare(`
      UPDATE drivers
      SET lat = ?, lng = ?, heading = ?, speed = ?, last_ping_at = CURRENT_TIMESTAMP
      WHERE id = ? OR user_id = ?
    `).run(parsedLat, parsedLng, parseFloat(heading) || 0, parseFloat(speed) || 0, id, id);

    const driver = db.prepare('SELECT id, current_order_id FROM drivers WHERE id = ? OR user_id = ?').get(id, id);

    const activeOrder = driver.current_order_id && db.prepare('SELECT status FROM orders WHERE id = ? AND driver_id = ?').get(driver.current_order_id, driver.id);
    const activeOrderId = activeOrder?.status === 'on_the_way' ? driver.current_order_id : null;
    const io = req.app.get('io');
    if (io) {
      if (activeOrderId) {
        io.to(`order:${activeOrderId}`).emit('driver:location_changed', {
          driverId: driver.id,
          lat,
          lng,
          heading,
          speed
        });
      }
      io.to('admin_channel').emit('admin:driver_moved', {
        driverId: driver.id,
        lat,
        lng,
        heading,
        speed
      });
    }

    res.json({ success: true, lat, lng });
  } catch (err) {
    res.status(500).json({ error: 'Error actualizando ubicación' });
  }
});

// ==============================================================================
// SOLICITUD DE RETIRO DE GANANCIAS A NEQUI / BRE-B
// ==============================================================================
router.post('/:id/withdraw', ownDriver, pilotDisabled);

module.exports = router;
