# Piloto de Lupin Expres: privado y sin cobros

El despliegue público y las integraciones de cobro, mandados, membresías pagadas,
retiros y webhooks permanecen apagados. No hay un proveedor integrado ni pagos
aprobados de verdad. No uses datos reales en laboratorio. No abras puertos para
hacer el primer piloto ni uses las APK de emulador como si fueran de producción.

1. Usa Node.js 22 actualizado. Copia `.env.example` a `.env` local y coloca un
   secreto generado con `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
   Nunca publiques ese valor ni reutilices el secreto de despliegues anteriores.
2. Instala dependencias y arranca con `npm start`. Por defecto escucha en
   `127.0.0.1:3000` y usa `data/lupin.sqlite`. Alternativa:
   `docker compose up -d --build`, con volumen SQLite y publicación en loopback.
3. Provisiona usuarios desde la consola con `node scripts/provision-pilot-user.js
   ROL CORREO TELÉFONO NOMBRE [ID_COMERCIO]`, suministrando el secreto único de
   esa cuenta por `LUPIN_NEW_USER_PASSWORD` sin grabarlo en scripts o historial.
   El registro web se mantiene cerrado salvo que habilites `LUPIN_PILOT_REGISTER=1`.
   Para una práctica local con tiendas de demostración, usa una base vacía y
   exclusiva y el comando `npm run seed` con `LUPIN_ENABLE_DEMO_SEED=1` y un
   `LUPIN_DEMO_PASSWORD` privado; no está habilitado con NODE_ENV=production.
4. Haz un pedido simulado y valida total, preparación, despacho, reconexión,
   confirmación con PIN y ausencia de duplicados. No se incluyen extras de
   precio variable; quedan pendientes de modelado y verificación.
5. `node scripts/backup-sqlite.js backups/piloto.sqlite` genera una copia
   consistente con el motor SQLite y comprueba su integridad; el comando debe
   usar el mismo `DB_FILE` que el servidor. Para Docker, ejecutar el script
   dentro de la instancia con un destino bajo `/app/data/`, exportar la copia
   y comprobar el arranque en una base nueva sin alterar la original.

Una instancia atiende una ciudad piloto. `LUPIN_PILOT_CITY` acepta `yopal`,
`saravena`, `arauca` y `puerto-carreno`. Yopal tiene un rectángulo de
laboratorio; para las otras ciudades debes configurar `LUPIN_PILOT_BOUNDS`
como sur,oeste,norte,este. No se ha comprobado el perímetro operativo de
ninguna ciudad. Usa bases separadas si ejecutas instancias simultáneas.
No es todavía una operación multiciudad en una sola base; queda pendiente
definir polígonos reales, repartir tarifas y horarios por ciudad y medir
las entregas en dispositivos físicos.
