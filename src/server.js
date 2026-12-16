const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const compression = require('compression');
const path = require('path');
const config = require('./config');
const { authenticated, roles, pilotDisabled } = require('./middleware/access');
const { initDatabase } = require('./db/database');
const { setupSocketIO } = require('./services/socket');

// Iniciar aplicación Express
const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Guardar instancia de io en app para su uso en rutas
app.set('io', io);

// Middlewares de Alto Rendimiento & Seguridad
app.use(compression()); // Compresión Gzip/Deflate para reducir uso de red 75%
app.disable('x-powered-by');

// Cabeceras HTTP de Seguridad
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Rate Limiter en Memoria para Protección contra Ataques de Fuerza Bruta
const ipRequestHits = new Map();
app.use('/api/auth/login', (req, res, next) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  if (ipRequestHits.size >= 1000) {
    for (const [key, hit] of ipRequestHits) {
      if (hit.resetAt <= now) ipRequestHits.delete(key);
    }
    if (!ipRequestHits.has(ip) && ipRequestHits.size >= 1000) return res.sendStatus(429);
  }
  const clientHits = ipRequestHits.get(ip) || { count: 0, resetAt: now + 30000 };

  if (now > clientHits.resetAt) {
    clientHits.count = 1;
    clientHits.resetAt = now + 30000;
  } else {
    clientHits.count++;
  }
  ipRequestHits.set(ip, clientHits);

  // Límite de 40 intentos de login por ventana de 30s
  if (clientHits.count > 40) {
    return res.status(429).json({ error: 'Demasiadas solicitudes de autenticación. Intenta de nuevo en un minuto.' });
  }
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Servir archivos estáticos del frontend con caché optimizado
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: '1d',
  etag: true
}));

// Inicializar base de datos y seed data
initDatabase();


// Configurar WebSockets
setupSocketIO(io);

// Rutas de API
app.use('/api/auth', require('./routes/auth'));
app.use('/api/merchants', require('./routes/merchants'));
app.use('/api/products', require('./routes/products'));
app.use('/api/zones', require('./routes/zones'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/drivers', require('./routes/drivers'));
app.use('/api/admin', authenticated, roles('superadmin'));
app.use(['/api/admin/webhooks', '/api/admin/simulate'], pilotDisabled);
app.use('/api/admin', require('./routes/admin'));
app.use('/api/errands', require('./routes/errands'));
app.use('/api/coupons', require('./routes/coupons'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/subscriptions', require('./routes/subscriptions'));
app.use('/api/search', require('./routes/search'));
app.use('/api/promotions', require('./routes/promotions'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/favorites', require('./routes/favorites'));

// Iniciar programador de tareas automáticas
// Piloto: no activar tareas automáticas externas.

// Fallback de salud
app.get('/api/health', (req, res) => {
  try { require('./db/database').db.prepare('SELECT 1').get(); }
  catch { return res.status(503).json({ status: 'database_unavailable' }); }
  res.json({
    status: 'online',
    app: 'LUPIN Express Backend',
    city: config.PILOT_CITY || 'Yopal',
    payments: 'simulation_only',
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

// Middleware Global de Manejo de Errores
app.use((err, req, res, next) => {
  console.error('⚠️ Error no controlado:', err.stack || err.message);
  res.status(err.status || 500).json({
    error: err.status && err.status < 500 ? 'Solicitud inválida' : 'Error interno del servidor',
    timestamp: new Date().toISOString()
  });
});

// Iniciar servidor HTTP
server.listen(config.PORT, config.HOST, () => {
  console.log(`=======================================================`);
  console.log(`🚀 LUPIN EXPRESS - PLATAFORMA DE DELIVERY INTEGRAL`);
  console.log(`📍 Piloto privado sin cobros`);
  console.log(`🌐 Servidor activo en: http://localhost:${config.PORT}`);
  console.log(`📱 Portal Switcher: http://localhost:${config.PORT}/index.html`);
  console.log(`🍔 App Cliente: http://localhost:${config.PORT}/client/`);
  console.log(`🏬 Portal Comercio: http://localhost:${config.PORT}/merchant/`);
  console.log(`🛵 App Repartidor: http://localhost:${config.PORT}/driver/`);
  console.log(`🛡️ Torre de Control Admin: http://localhost:${config.PORT}/admin/`);
  console.log(`=======================================================`);
});

module.exports = { app, server };
