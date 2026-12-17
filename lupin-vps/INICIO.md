# LUPIN Express 0.7 · Primera prueba

Usa datos ficticios. La caja registra operaciones simuladas. El sistema no procesa pagos ni emite documentos fiscales. Los comercios del directorio siguen deshabilitados de forma predeterminada.

## Prueba en Android sin cuenta

Instala la app de tu perfil en Android 8 o superior y elige tu ciudad. Usa una APK de confianza. Si el sistema pide permiso para instalar desde esa fuente, retíralo después. Dos APK con firmas distintas no se pueden instalar una encima de otra. Al desinstalar se pierden el acceso y los ensayos locales.

- **Comprador**. Toca **Probar un pedido**, agrega algo a la bolsa y revisa el total con envío. Confirma, mira el pedido en camino, marca la recepción y elige estrellas para el comercio y el reparto. También puedes consultar el directorio desde el inicio.
- **Repartidor**. Toca **Practicar una entrega**, acepta, confirma la recogida y escribe **4321** al entregar. La app te muestra este número de ejemplo durante la práctica.
- **Practicar otra vez** reinicia el ejemplo. **Salir de práctica** vuelve al inicio. Si sales tras confirmar un pedido o aceptar una entrega, puedes continuar en esa misma ciudad.

Cada celular simula su propio pedido. Las estrellas de práctica quedan en el teléfono. Puedes completar ambos ejercicios sin Internet, VPS ni cuenta. Para compartir un mismo pedido usa el piloto conectado.

## Prueba rápida en Windows x64

- **Paquete portátil**. Si descargaste el artefacto de Windows con `lupin.exe`, extrae el ZIP completo y abre `INICIAR.cmd`. Usa la clave que aparece en la consola. El navegador del mismo PC abre [el panel privado](http://127.0.0.1:3276). Deja la consola abierta. Ctrl+C detiene el servidor. Cada inicio cambia la clave del administrador. Tu base local se conserva en `%LOCALAPPDATA%\LupinExpressPiloto\privado.sqlite`. La carpeta del programa debe contener `data/comercios.json`. Usa solo binarios de una compilación de confianza.
- **Código fuente**. Si descargaste el repositorio de GitHub y tienes Docker Desktop abierto, entra en `lupin-vps` y ejecuta `INICIAR_DOCKER.cmd`. La primera ejecución necesita Internet para compilar. Copia la clave de la consola. Al terminar, ejecuta `DETENER_DOCKER.cmd`. Los datos se guardan en un volumen distinto al portátil. Ejecuta solo una opción a la vez.

### Probar los cuatro perfiles en el PC

1. Entra con la clave de administración. Elige la ciudad y abre **Primer ensayo → Crear equipo de prueba**. Se crea una tienda ficticia si no existía y se generan tres claves nuevas. Guárdalas en privado. La tienda conserva existencias y precios al repetir. Cada equipo tiene cuentas independientes y comparte la misma operación de ciudad.
2. Inicia sesión con cada clave en un perfil diferente del navegador. También puedes cerrar sesión y cambiar la clave en una sola ventana. Las pestañas de un mismo perfil comparten la sesión.
3. Como comprador selecciona **Elegir local → Ver productos → Café de prueba**. Escribe un destino ficticio y confirma el total inicial de $6.500. En **Directorio local** también puedes consultar comercios reales y abrir su fuente. No envíes pedidos reales.
4. Como proveedor, actualiza, acepta y marca listo. Como repartidor, acepta la entrega y confirma la recogida. El comprador actualiza **Pedidos** y facilita el PIN al recibir. Tras confirmar la entrega, el comprador califica y administración revisa el texto.
5. Cuando termines, cierra las sesiones. Revoca los accesos que ya no necesites. Los totales y reseñas del piloto incluyen las simulaciones.

## Opción A · Instalar desde consola en Windows

Necesitas Git y Docker Desktop con contenedores Linux y Compose v2. Abre Docker Desktop y ejecuta estas órdenes en PowerShell desde una carpeta donde puedas guardar el proyecto. Si ya tienes el repositorio actualizado, entra en su carpeta `lupin-vps` y omite la descarga.

```powershell
git clone https://github.com/JeissonAlberto/yopal-delivery.git lupin
cd lupin/lupin-vps
docker compose -f compose.local.yaml up --build -d --wait
docker compose -f compose.local.yaml exec -T prueba cat /tmp/clave
```

Abre [el panel local](http://127.0.0.1:3276) y pega la clave que apareció en tu terminal. No la compartas. Al reiniciar el contenedor vuelve a consultar la clave. El inventario y los pedidos se conservan en un volumen local independiente del VPS. Para parar, ejecuta `docker compose -f compose.local.yaml down`. Para volver, ejecuta las dos últimas órdenes del bloque.

Esta opción funciona en el navegador del mismo PC. Para sincronizar las aplicaciones Android se requiere un servidor HTTPS accesible desde el teléfono. No publiques el puerto local ni reutilices este archivo de Compose en Internet.

## Opción B · Conectar los teléfonos al mismo pedido

Usa un VPS Linux con SSH, Git, Docker Engine, Compose v2 con soporte de `--wait`, OpenSSL y curl. Necesitas un subdominio con registro A hacia la IP pública, puertos TCP 80 y 443 libres y respaldo fuera del servidor. Elige un subdominio distinto al de tu página existente. Para un primer ensayo propongo 2 vCPU, 4 GB de RAM y 30 GB de SSD como punto de partida. Mide el uso durante la compilación y la prueba. No es un dimensionamiento validado bajo carga.

Desde una terminal SSH privada del VPS, sustituye el dominio de ejemplo.

```bash
git clone https://github.com/JeissonAlberto/yopal-delivery.git lupin
cd lupin/lupin-vps
bash ops/instalar.sh pedidos.tudominio.co
curl -fsS -o /dev/null -w '%{http_code}\n' https://pedidos.tudominio.co/salud
sed -n 's/^LUPIN_ADMIN_KEY=//p' .env
```

Espera HTTP 200 y abre la raíz HTTPS. Guarda la clave en un gestor de contraseñas. El instalador conserva el cortafuegos existente. Limita SSH a administradores, no publiques el puerto interno 8080 y verifica DNS, HTTPS y copias antes del ensayo. Si ya tenías el VPS, conserva la carpeta, el nombre del proyecto, el volumen y `.env`. [Actualización, copias y recuperación](README.md).

```mermaid
flowchart TD
    A["Comprador y repartidor · Android"] -->|HTTPS 443| P["Caddy · VPS"]
    W["Administrador y comercio · navegador"] -->|HTTPS 443| P
    P -->|red privada 8080| R["Rust · API, panel y POS"]
    R --> D[("SQLite · volumen persistente")]
    D -->|copia manual del operador| B["Respaldo externo protegido"]
```

La aplicación Rust sirve los dos paneles web. El POS comparte base con los domicilios y requiere conexión. Caddy usa el puerto 80 para redirección y gestión de HTTPS. El servidor Node de la raíz es un simulador distinto. No hace falta instalarlo para esta prueba. El diagrama no incluye conexión automática con la DIAN.

## Primera venta de mostrador

Si ya creaste el equipo, usa la clave del proveedor y empieza en el paso 3.

1. Entra como administrador y elige una ciudad. Abre **Primer ensayo** y pulsa **Preparar o ver tienda ficticia**. Se crean café y pan con 20 unidades de cada uno. Repetir el paso conserva los cambios. Las pruebas cuentan en las cifras del piloto.
2. En la ficha, escribe un alias en **Alias del proveedor** y pulsa **Crear acceso de proveedor**. Guarda la clave individual antes de salir. Abre otra ventana privada para iniciar sesión como proveedor.
3. Selecciona **Abrir caja POS**. Agrega dos cafés de $3.000 y un pan de $1.500. Escribe 10000 en efectivo. Debes ver $7.500 de total y $2.500 de cambio. Confirma **Registrar prueba** una sola vez.
4. Imprime el recibo si lo necesitas. Verifica que quedan 18 cafés y 19 panes. En **Ver historial**, abre el recibo, pulsa **Anular esta prueba** y confirma. El inventario vuelve a 20 y 20. Ante un corte de red revisa primero el historial.
5. Para productos propios entra en **Catálogo e inventario**. Al crearlos la disponibilidad es manual. Elige **Activar conteo** para descontar automáticamente en ambos canales. Contabiliza unidades libres, sin sumar las reservadas. Una venta o pedido nuevo descuenta stock. Una anulación o cancelación lo devuelve una sola vez. Un pedido anterior a la activación no cambia existencias retroactivamente.

Los domicilios cerrados permiten seguir usando el mostrador de un negocio validado. Pausar un producto lo retira de ambos canales. El resumen diario usa hora de Colombia y excluye domicilios y anulaciones. Muestra los últimos 30 movimientos. El POS no maneja devoluciones parciales, contabilidad ni conciliación bancaria.

En **Turno y arqueo de caja** puedes indicar el fondo inicial. Si no lo haces, la primera venta abre el turno con base cero. El cierre compara el efectivo contado con la base más las ventas netas de mostrador de esa cuenta. Registra el faltante o sobrante y bloquea anulaciones posteriores en el turno cerrado. Las ventas de versiones anteriores sin turno quedan fuera del arqueo. No ingreses dinero real.

## Primer domicilio con dos Android

### Configuración única para quien administra

Despliega el servidor de esta versión en un dominio HTTPS válido (opción B) y comprueba la ruta `/salud`. En [android/servidor.txt](android/servidor.txt) sustituye `PENDIENTE` por el nombre de tu servidor, por ejemplo `pedidos.tudominio.co`, en una sola línea. Omite el protocolo, puerto, rutas y credenciales. Publica ese cambio en `main` de `JeissonAlberto/yopal-delivery` y comprueba que la [copia pública](https://raw.githubusercontent.com/JeissonAlberto/yopal-delivery/main/lupin-vps/android/servidor.txt) refleja tu dominio. Protege los permisos de escritura en ese repositorio. Las APK distribuidas con `PENDIENTE` consultan esa ruta únicamente al intentar entrar con un código. La disponibilidad de esa ruta y su caché afectan al primer acceso.

Para una distribución con dominio fijo, compila con `LUPIN_MOBILE_HOST=pedidos.tudominio.co bash android/build.sh` o después de cambiar el archivo. Así las apps ignoran la configuración remota. Si migras una sesión existente a otra dirección, cierra la sesión y activa otra vez en la versión que apunte al nuevo servidor.

### Prueba entre personas

1. En **Primer ensayo → Crear equipo de prueba** prepara el comercio y las cuentas de una ciudad. El proveedor usa la clave de navegador. En **Accesos por ciudad**, abre el comprador y pulsa **Generar código para la app**. Haz lo mismo con el repartidor.
2. Envía a cada persona solo sus ocho números por un canal privado. Cada código sirve para un perfil, funciona una vez y vence en diez minutos. Generar otro anula el anterior. Reiniciar el servidor invalida los códigos pendientes.
3. Cada persona abre su app y toca **Tengo un código → Entrar** tras escribir sus ocho números. La cuenta establece la ciudad. Se conserva una sesión por cuenta en el teléfono durante un máximo de 30 días, cifrada con una clave de Android Keystore. Activar otro celular invalida el acceso móvil anterior. Puedes cerrar desde **Cuenta**. Si pierdes el teléfono, pide al administrador que revoque o rote el acceso.
4. **Comprador**. Busca la tienda ficticia, añade un café, escribe un punto de entrega ficticio y confirma. Con la tarifa inicial el total es $6.500. El pedido ya descuenta una unidad. No lo registres otra vez en caja.
5. **Comercio**. Abre **Pedidos activos**, pulsa **Actualizar**, acepta, prepara y marca **Listo para recoger**.
6. **Repartidor**. Abre **Repartos**, acepta, revisa la dirección y confirma la recogida. El pedido activo tiene prioridad. El seguimiento se actualiza en primer plano. Si no ves cambios, pulsa **Actualizar**.
7. **Comprador**. En **Pedidos**, revela el PIN solo al recibir el pedido. **Repartidor**. Introduce los cuatro dígitos y confirma. El comprador puede calificar comercio y reparto por separado. El administrador modera el texto.

Si la entrada falla, comprueba tu conexión y que abriste la app correcta. Pide otro código si el anterior venció o fue usado. Si persiste, administración debe comprobar la configuración del servicio. El administrador puede cambiar una clave perdida en **Accesos por ciudad**. El acceso anterior se invalida. Al terminar, cierra los domicilios de prueba, revoca los accesos que ya no uses y conserva las copias necesarias.

## Facturación en Colombia

El recibo interno carece de valor fiscal. La factura electrónica de venta y el documento equivalente electrónico POS son documentos diferentes. Verifica con cada comercio su situación, quién factura cada concepto, los impuestos, la numeración y el procedimiento de contingencia. Consulta [documentos equivalentes](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documento-equivalente-electronico/), [habilitación](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/requerimientos-para-ser-facturador-electronico/) y [documentación técnica](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/).

- Para empezar por fuera de LUPIN, evalúa el [servicio gratuito de la DIAN](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/facturacion-gratuita-dian/) con cada titular. No subas recibos simulados a producción.
- Para explorar automatización, únicamente en un recibo vigente de una tienda ficticia, abre **Ensayar facturación electrónica** y descarga el JSON de ejemplo. Tiene una referencia estable, productos genéricos, precios y cantidades del ensayo, consumidor final e impuestos simulados. No modela el régimen tributario de un comercio. Es un ejemplo de factura para la [API de pruebas Factus v2](https://developers.factus.com.co/facturas/crear-y-validar). No es XML DIAN ni un documento equivalente.
- Desde `lupin-vps` usa `python3 ops/probar_factus.py /ruta/lupin-sandbox.json` para comprobar el formato sin conexión. En Windows puedes usar `py`. Si decides utilizar el servicio externo, necesitas tu propio acceso de pruebas y un solo rango activo compatible. Solo al añadir `--enviar-sandbox` el programa solicita el token en la terminal y transmite el ejemplo al entorno de pruebas de Factus. No envíes credenciales por chat. El ensayo local no verifica aceptación externa. Anular una venta en el piloto no anula documentos externos.
- Para emisión real faltan el alta de cada emisor, configuración y pruebas del modo de operación, firma, gestión de rangos, tratamiento fiscal por artículo, envío y respuesta verificable, entrega al adquirente, conservación, notas de ajuste y conciliación de fallos. No se eligió proveedor de producción.

## Procedencia del POS

[In-memory POS System](https://github.com/charakamihiranga/In-memory-POS-System/blob/aa49e361fe3517d2bc8a2f4edd50039f69de2d58/controller/OrderController.js) de Charaka V Mihiranga, [licencia MIT](src/POS-LICENSE.txt). En [caja.js](src/caja.js) se adaptaron las funciones de agrupación de artículos, suma y cambio. Se sustituyeron las lecturas de HTML por objetos y texto seguro. Rust valida precios, permisos, existencias, anulaciones y totales en una transacción. La licencia del componente se conserva. No se incorporaron sus campos de salario ni sus datos personales.

[Pruebas, criterios de calidad y limitaciones](CALIDAD.md)
