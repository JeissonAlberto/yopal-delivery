const express = require('express');
const { pilotDisabled } = require('../middleware/access');
const router = express.Router();
// Fuera del alcance del piloto: solo pedidos de comercio y sin cobros.
router.use(pilotDisabled);
module.exports = router;
