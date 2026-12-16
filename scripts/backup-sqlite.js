const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
require('dotenv').config();
const Database = require('better-sqlite3');
const source = path.resolve(process.env.DB_FILE || 'data/lupin.sqlite');

async function backup(destination) {
  if (!destination) throw new Error('Indica el archivo de destino.');
  const output = path.resolve(destination);
  if (output === source || fs.existsSync(output)) throw new Error('El destino ya existe.');
  fs.mkdirSync(path.dirname(output), { recursive: true, mode: 0o700 });
  const temp = output + '.' + randomUUID() + '.tmp';
  const db = new Database(source, { readonly: true, fileMustExist: true });
  try {
    await db.backup(temp);
    const copy = new Database(temp, { readonly: true, fileMustExist: true });
    try {
      if (copy.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('La copia no está íntegra.');
    } finally { copy.close(); }
    fs.chmodSync(temp, 0o600);
    fs.linkSync(temp, output);
    console.log('Copia de SQLite verificada.');
  } finally {
    db.close();
    fs.rmSync(temp, { force: true });
  }
}

backup(process.argv[2]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
