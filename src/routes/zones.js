const express = require('express');
const router = express.Router();
const config = require('../config');
const { db } = require('../db/database');
const { calculateDistanceKm, calculateDeliveryFare, detectYopalZone, estimateDeliveryTimeMinutes } = require('../services/geo');

// Listar zonas configuradas en Yopal
router.get('/', (req, res) => {
  try {
    const zones = db.prepare('SELECT * FROM delivery_zones WHERE is_active = 1').all();
    res.json({ city: config.COVERAGE.city, coverage: config.COVERAGE.bounds, zones: config.COVERAGE.city === 'yopal' ? zones : [] });
  } catch (err) {
    res.status(500).json({ error: 'Error consultando zonas' });
  }
});

// Cotizar tarifa de envío y tiempo estimado en Yopal
router.post('/calculate-fare', (req, res) => {
  try {
    const { originLat, originLng, destLat, destLng } = req.body;

    if (originLat == null || originLng == null || destLat == null || destLng == null) {
      return res.status(400).json({ error: 'Coordenadas de origen y destino son requeridas' });
    }

    if (!config.COVERAGE.contains(originLat, originLng) || !config.COVERAGE.contains(destLat, destLng)) return res.status(422).json({ error: 'Fuera de la cobertura piloto.' });
    const distanceKm = calculateDistanceKm(originLat, originLng, destLat, destLng);
    const zoneName = config.COVERAGE.city === 'yopal' ? detectYopalZone(destLat, destLng) : config.COVERAGE.label;
    const deliveryFare = calculateDeliveryFare(distanceKm, zoneName);
    const estimatedMinutes = estimateDeliveryTimeMinutes(20, distanceKm);

    res.json({
      distanceKm,
      zoneName,
      deliveryFare,
      estimatedMinutes,
      serviceFee: config.PRICING.SERVICE_FEE,
      currency: 'COP'
    });
  } catch (err) {
    console.error('Error calculando tarifa:', err);
    res.status(500).json({ error: 'Error calculando tarifa' });
  }
});

module.exports = router;
