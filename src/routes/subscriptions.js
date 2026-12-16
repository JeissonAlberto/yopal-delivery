const express = require('express');
const router = express.Router();
const { authenticated, roles, guard, pilotDisabled } = require('../middleware/access');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db/database');

// ==============================================================================
// 1. LISTAR PLANES DE SUSCRIPCIÓN ACTIVOS (B2C Y B2B)
// ==============================================================================
router.get('/plans', (req, res) => {
  try {
    const { audience } = req.query; // 'client' o 'merchant'
    let query = 'SELECT * FROM subscription_plans WHERE is_active = 1';
    const params = [];

    if (audience) {
      query += ' AND audience = ?';
      params.push(audience);
    }

    query += ' ORDER BY price_cop ASC';
    const plans = db.prepare(query).all(...params);

    const formattedPlans = plans.map(p => ({
      ...p,
      benefits: JSON.parse(p.benefits_json || '[]')
    }));

    return res.json({ plans: formattedPlans });
  } catch (err) {
    console.error('Error listando planes:', err);
    return res.status(500).json({ error: 'Error al consultar planes de suscripción' });
  }
});

// ==============================================================================
// 2. CONTRATAR / RENOVAR MEMBRESÍA (B2C O B2B)
// ==============================================================================
router.post('/subscribe', authenticated, pilotDisabled);

const own = guard(req => req.actor.id === req.params.userId);
router.get('/my-status/:userId', authenticated, own, (req, res) => {
  try {
    const { userId } = req.params;

    const sub = db.prepare(`
      SELECT 
        s.*,
        p.name as plan_name,
        p.audience,
        p.tier,
        p.price_cop,
        p.free_delivery_allowance,
        p.max_delivery_subsidy_cop,
        p.min_order_for_free_delivery,
        p.benefits_json
      FROM user_subscriptions s
      JOIN subscription_plans p ON s.plan_id = p.id
      WHERE s.user_id = ? AND s.status = 'active' AND datetime(s.current_period_end) > datetime('now')
      ORDER BY s.current_period_start DESC
      LIMIT 1
    `).get(userId);

    // Obtener balance de puntos
    const pointsRow = db.prepare('SELECT COALESCE(SUM(points_change), 0) as total_points FROM loyalty_points WHERE user_id = ?').get(userId);
    const totalPoints = pointsRow ? pointsRow.total_points : 0;

    if (!sub) {
      return res.json({
        is_active_member: false,
        plan: null,
        points: totalPoints,
        free_deliveries_remaining: 0
      });
    }

    const remainingDeliveries = Math.max(0, (sub.free_deliveries_quota || 0) - (sub.free_deliveries_used || 0));

    return res.json({
      is_active_member: true,
      subscription_id: sub.id,
      plan_name: sub.plan_name,
      tier: sub.tier,
      expires_at: sub.current_period_end,
      free_deliveries_remaining: remainingDeliveries,
      free_deliveries_used: sub.free_deliveries_used,
      free_deliveries_quota: sub.free_deliveries_quota,
      max_delivery_subsidy_cop: sub.max_delivery_subsidy_cop,
      min_order_for_free_delivery: sub.min_order_for_free_delivery,
      benefits: JSON.parse(sub.benefits_json || '[]'),
      points: totalPoints
    });
  } catch (err) {
    console.error('Error consultando membresía:', err);
    return res.status(500).json({ error: 'Error al consultar estado de membresía' });
  }
});

// ==============================================================================
// 4. HISTORIAL DE PUNTOS Y RECOMPENSAS
// ==============================================================================
router.get('/points-history/:userId', authenticated, own, (req, res) => {
  try {
    const { userId } = req.params;
    const history = db.prepare(`
      SELECT * FROM loyalty_points 
      WHERE user_id = ? 
      ORDER BY created_at DESC 
      LIMIT 20
    `).all(userId);

    const totalRow = db.prepare('SELECT COALESCE(SUM(points_change), 0) as total FROM loyalty_points WHERE user_id = ?').get(userId);
    res.json({
      total_points: totalRow ? totalRow.total : 0,
      history
    });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando historial de puntos' });
  }
});

// ==============================================================================
// 5. CANCELAR MEMBRESÍA
// ==============================================================================
router.post('/cancel', authenticated, guard(req => req.actor.id === req.body.user_id), (req, res) => {
  try {
    const { user_id } = req.body;
    if (!user_id) return res.status(400).json({ error: 'user_id es requerido' });

    const result = db.prepare(`
      UPDATE user_subscriptions
      SET status = 'cancelled'
      WHERE user_id = ? AND status = 'active'
    `).run(user_id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'No se encontró suscripción activa para cancelar' });
    }

    return res.json({ message: 'Membresía cancelada correctamente' });
  } catch (err) {
    console.error('Error cancelando membresía:', err);
    return res.status(500).json({ error: 'Error al cancelar membresía' });
  }
});

module.exports = router;
