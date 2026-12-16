// Entrada del paquete portátil. Los datos de laboratorio se quedan en el perfil local.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const {execFile} = require('node:child_process');
const home = path.join(process.env.LOCALAPPDATA || os.homedir(), 'LUPIN-Express-Pruebas');
fs.mkdirSync(home,{recursive:true});
Object.assign(process.env,{
  NODE_ENV:'development', PILOT_ONLY:'0', BIND_HOST:'127.0.0.1',
  PORT:'3275', DB_FILE:path.join(home,'laboratorio.sqlite')
});
const {ready}=require('../src/server');
ready.then(server=>{
  const address='http://127.0.0.1:'+server.address().port+'/pruebas.html';
  console.log('\n  LUPIN EXPRESS  |  LABORATORIO PRIVADO\n');
  console.log('  Abre '+address);
  console.log('  Usa solo datos ficticios. Las compras son simuladas.');
  console.log('  Para detener el servidor, pulsa Ctrl+C o cierra esta ventana.\n');
  if (process.platform==='win32') {
    const launcher=path.join(process.env.SystemRoot || 'C:\\Windows','System32','rundll32.exe');
    execFile(launcher, ['url.dll,FileProtocolHandler', address], (error)=>{
      if (error) console.log('  Copia la direccion en tu navegador.');
    });
  }
});
module.exports = {ready};
