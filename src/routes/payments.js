const express = require('express');
const { pilotDisabled } = require('../middleware/access');
const router = express.Router();

router.get('/methods', (req, res) => res.json({
  mode: 'simulation_only',
  methods: [{ id: 'cash', name: 'Simulación sin cobro', active: true }]
}));
router.post('/generate', pilotDisabled);
router.post('/confirm', pilotDisabled);
module.exports = router;
