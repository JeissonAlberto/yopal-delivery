const express = require('express');
const http = require('http');
const socketIo = require('socket.io');

const compression = require('compression');
const path = require('path');
const config = require('./config');
const { seedData } = require('./db/seed');
const { setupSocketIO } = require('./services/socket');
const { startAutomationScheduler } = require('./services/automation');

// Iniciar aplicación Express
const app = express();
const server = http.createServer(app);
const pilotOnly = process.env.NODE_ENV === "production" || process.env.PILOT_ONLY === "1";
// Las cuatro vistas de laboratorio se reservan al equipo que ejecuta el proceso.
function localRequest(req) {
  const host = req.headers.host;
  return /^(localhost|127\.0\.0\.1|10\.0\.2\.2)(:[0-9]{1,5})?$/.test(host || '') &&
    (!req.headers.origin || req.headers.origin === 'http://' + host);
}
const io = pilotOnly ? null : socketIo(server, {
  allowRequest: (req, done) => done(null, localRequest(req))
});

// Guardar instancia de io en app para su uso en rutas
app.set('io', io);

// Middlewares de Alto Rendimiento & Seguridad
app.use(compression()); // Compresión Gzip/Deflate para reducir uso de red 75%
if (!pilotOnly) app.use((req,res,next) => {
  if (!localRequest(req)) return res.sendStatus(403);
  next();
});

// Cabeceras HTTP de Seguridad
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Middleware Sanitizador de URL (corrige automáticamente corchetes de markdown al copiar/pegar)
app.use((req, res, next) => {
  if (req.url && (req.url.includes('%5D') || req.url.includes(']') || req.url.includes('%29') || req.url.includes(')'))) {
    const cleanUrl = req.url.replace(/(%5D|\]|%29|\))+/g, '');
    return res.redirect(301, cleanUrl);
  }
  next();
});

// Rate Limiter en Memoria para Protección contra Ataques de Fuerza Bruta
const ipRequestHits = new Map();
app.use('/api/auth/login', (req, res, next) => {
  const ip = req.headers['x-forwarded-for'] || req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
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

// Piloto sin pagos, registros ni acceso a las API internas.
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '../public/piloto/index.html')));
app.get('/piloto/comercios.json', (req,res) => res.sendFile(path.join(__dirname,'../lupin-vps/data/comercios.json')));
app.use('/piloto', express.static(path.join(__dirname, '../public/piloto'), {maxAge: 0}));
app.use('/api/piloto', require('./routes/pilot'));
if (!pilotOnly) {
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: 0, etag: true }));
  setupSocketIO(io);
  // Rutas de API
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/merchants', require('./routes/merchants'));
  app.use('/api/products', require('./routes/products'));
  app.use('/api/zones', require('./routes/zones'));
  app.use('/api/orders', require('./routes/orders'));
  app.use('/api/drivers', require('./routes/drivers'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api/errands', require('./routes/errands'));
  app.use('/api/coupons', require('./routes/coupons'));
  app.use('/api/reviews', require('./routes/reviews'));
  app.use('/api/subscriptions', require('./routes/subscriptions'));
  app.use('/api/search', require('./routes/search'));
  app.use('/api/promotions', require('./routes/promotions'));
  app.use('/api/payments', require('./routes/payments'));
  app.use('/api/favorites', require('./routes/favorites'));

}

// Fallback de salud
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    app: 'LUPIN Express Backend',
    city: 'Yopal, Casanare, Colombia',
    cities: ['Yopal','Saravena','Arauca','Puerto Carreño'],
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

// Middleware Global de Manejo de Errores
app.use((err, req, res, next) => {
  console.error('⚠️ Error no controlado:', err.stack || err.message);
  res.status(err.status || 500).json({
    error: pilotOnly ? 'Solicitud incorrecta' : err.message || 'Error interno del servidor',
    timestamp: new Date().toISOString()
  });
});

// La primera petición encuentra el catálogo completo, también en una instalación nueva.
const ready = seedData().then(() => new Promise((resolve, reject) => {
  if (!pilotOnly && process.env.NODE_ENV!=='test') startAutomationScheduler();
  server.once('error', reject);
  server.listen(config.PORT, pilotOnly && process.env.BIND_HOST || '127.0.0.1', () => {
    console.log('LUPIN Express en el puerto', server.address().port, pilotOnly ? '· Piloto aislado' : '· Laboratorio local');
    resolve(server);
  });
}));
ready.catch(error => {
  console.error('No se pudo iniciar LUPIN Express:', error.message);
  process.exit(1);
});
module.exports = { app, server, ready };
