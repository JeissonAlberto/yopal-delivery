const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');
const { db, initDatabase } = require('../src/db/database');

async function provision() {
  const [role, email, phone, name, merchantId] = process.argv.slice(2);
  const password = process.env.LUPIN_NEW_USER_PASSWORD;
  if (!['client', 'merchant_admin', 'driver', 'superadmin'].includes(role) ||
      !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[0-9]{10,15}$/.test(phone || '') ||
      !name || name.length > 100 || !password || password.length < 14 || Buffer.byteLength(password) > 72 ||
      (role === 'merchant_admin' && !merchantId)) {
    throw new Error('Indica rol, correo, teléfono, nombre y comercio opcional; clave única vía LUPIN_NEW_USER_PASSWORD.');
  }
  initDatabase();
  const hash = await bcrypt.hash(password, 12);
  const create = db.transaction(() => {
    const id = randomUUID();
    db.prepare('INSERT INTO users (id, name, email, phone, role, password_hash) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), email.toLowerCase(), phone, role, hash);
    if (role === 'driver') {
      db.prepare(`INSERT INTO drivers (id, user_id, name, phone, vehicle_type, is_online, is_busy)
        VALUES (?, ?, ?, ?, 'moto', 0, 0)`).run(randomUUID(), id, name.trim(), phone);
    }
    if (role === 'merchant_admin') {
      const updated = db.prepare('UPDATE merchants SET user_id = ? WHERE id = ? AND user_id IS NULL').run(id, merchantId);
      if (!updated.changes) throw new Error('Comercio inexistente o ya asignado.');
    }
  });
  create.immediate();
  console.log('Usuario piloto creado.');
}

provision().catch(error => { console.error(error.message); process.exitCode = 1; });
