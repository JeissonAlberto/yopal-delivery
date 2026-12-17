# Lupin Expres · Instalación y piloto privado

Usa datos ficticios. La caja registra operaciones simuladas. El sistema no procesa pagos ni emite documentos fiscales. La distribución no incluye el directorio importado. La práctica usa datos ficticios y separados. Solo incorpora fichas operativas que autorice cada comercio.

## Prueba en Android sin cuenta

Instala **Lupin Expres** en Android 8 o superior. Abre la aplicación y elige lo que quieres hacer. La próxima vez volverás al último modo que usaste.

- **Quiero comprar**. Selecciona tu ciudad y toca **Ver negocios de mi ciudad** para buscar los comercios del piloto cuando estén habilitados. Para ensayar, pulsa **Probar un pedido**. Agrega un producto, confirma el total, sigue el envío y califica el comercio y el reparto.
- **Quiero repartir**. Toca **Practicar una entrega**. Acepta el pedido, confirma la recogida y escribe **4321** al entregar. La app muestra ese número solo durante el ensayo.
- Para cambiar de modo toca **Ir a repartir** o **Ir a comprar** en la parte superior. También puedes cambiar desde **Cuenta**. Si estás practicando, primero pulsa **Salir de práctica**. Cada modo guarda su propio avance por ciudad.

Puedes completar ambos ejercicios en un único teléfono sin internet ni cuenta. Cada ejercicio tiene su propio pedido ficticio. Las estrellas de práctica se guardan en el teléfono. Para compartir un mismo pedido necesitas el servicio conectado y dos participantes.

### Actualizar desde 0.7

La app unificada conserva el identificador de LUPIN Comprador. Si ambas versiones tienen la misma firma, Android permite actualizar sobre la aplicación de comprador y conservar sus preferencias. Si el teléfono solo tiene la aplicación anterior de reparto, LUPIN Express se instala por separado. Las sesiones no pasan de un paquete a otro. Completa las entregas anteriores y verifica tu acceso en la nueva app antes de retirar la antigua.

Usa una APK de confianza. Si habilitas el permiso para instalar desde una fuente concreta, revócalo después. Las compilaciones automáticas de GitHub usan firmas temporales que pueden impedir una actualización directa. Desinstalar borra los datos locales.

## Una cuenta para comprar y repartir

Una vez que el equipo haya [configurado el servidor](#primer-domicilio-con-dos-android), sigue estos pasos.

1. Toca **Quiero comprar → Tengo un código** y usa los ocho números de tu invitación de comprador. El servidor determina la ciudad.
2. Toca **Ir a repartir → Solicitar permiso para repartir**. La app te muestra una referencia. Puedes volver a comprar mientras esperas.
3. En el panel, el administrador selecciona la ciudad, entra en **Solicitudes de reparto**, verifica el alias y la referencia por un canal privado y pulsa **Aprobar reparto** o **Rechazar solicitud**.
4. Vuelve a **Ir a repartir** o toca **Consultar solicitud**. Cuando te aprueben, verás las entregas disponibles con la misma sesión. **Historial** muestra tu calificación y la suma de los envíos simulados completados. Termina la entrega activa antes de cambiar. Si tienes una bolsa, la app pide confirmación antes de vaciarla.

El servidor autoriza cada cambio y evita que un repartidor vinculado reciba sus propios pedidos, incluso cuando los asigna el administrador. Dar de baja el permiso de reparto conserva la cuenta de compras. Dar de baja la cuenta principal desactiva también el reparto vinculado. Si ya tienes una invitación independiente de repartidor, elige **Quiero repartir → Tengo un código**. Las cuentas independientes conservan su propio historial. Para cerrar una sesión vinculada se cierra también la de compras.

## Prueba rápida en Windows x64

1. Extrae todo el ZIP de Windows. Usa solo el paquete privado de la misma revisión verificada. No descargues una compilación anterior desde la última ejecución de `main`.
2. Haz doble clic en **LUPIN.exe**. No hay un directorio importado en el ejecutable. El panel abre en el navegador del mismo PC con un enlace de un solo uso, válido durante 90 segundos. Si lo cierras, pulsa **Enter** en la ventana de LUPIN.
3. Elige Yopal, Saravena, Arauca o Puerto Carreño. Pulsa **Comprar**. Se prepara un equipo ficticio para esa ciudad. Mantén la misma ciudad y usa **Cambiar perfil** para continuar.
4. Para detener el programa, escribe **S** en la ventana de LUPIN y pulsa **Enter**.

El modo de escritorio escucha únicamente en `127.0.0.1:3276`. Usa tu propio usuario de Windows, bloquea la pantalla al ausentarte y no compartas la sesión. Quien tenga acceso a ella puede administrar el piloto. La base local se guarda en `%LOCALAPPDATA%\LupinExpressPiloto\privado.sqlite` y es independiente del VPS y de las prácticas de Android.

### Un pedido completo en el PC

| Perfil | Qué hacer |
|---|---|
| Comprar | Abre los productos. Pide un café con dirección ficticia. |
| Tienda y POS | Acepta y prepara. Pulsa **Listo para recoger**. El domicilio ya descontó inventario. |
| Repartir | Acepta el reparto y confirma la recogida. |
| Comprar | Consulta el PIN de ese pedido al recibirlo. |
| Repartir | Escribe el PIN y confirma la entrega. |
| Comprar | Califica la tienda y el reparto. |
| Administrar | Comprueba la entrega y revisa el comentario. |

### Copiar, actualizar y recuperar en Windows

- En **Cambiar perfil** pulsa **Crear copia**. Se conserva una copia automática por día de uso y versión, hasta 14 automáticas. Las manuales y las previas a una recuperación se conservan aparte. Pulsa Windows + R, pega `%LOCALAPPDATA%\LupinExpressPiloto\Copias` y pulsa Enter. Guarda los dos archivos `.sqlite` y `.sqlite.sha256` en otra unidad privada. Las copias incluyen pedidos, cuentas y direcciones. No incluyen sesiones.
- Para actualizar crea una copia, cierra el programa con **S** y **Enter**, extrae la nueva versión en otra carpeta y abre el nuevo **LUPIN.exe** con el mismo usuario. Las versiones anteriores que usaban esa misma base conservan sus datos. El piloto de Docker usa otro almacenamiento.
- Para recuperar detén el programa. Abre **MANTENIMIENTO.cmd** en la misma carpeta del ejecutable. Elige **2** para verificar o **3** para recuperar. Selecciona el número del archivo. Escribe **RESTAURAR** solo si quieres reemplazar los datos actuales. Se comprueba la copia y se guarda una copia previa de la base existente. Si falla la verificación, conserva la carpeta y prueba otro respaldo.

## Opción A · Instalar desde consola en Windows

Necesitas Git y Docker Desktop con contenedores Linux y Compose v2. Abre Docker Desktop y ejecuta estas órdenes en PowerShell desde una carpeta donde puedas guardar el proyecto. Usa el SHA completo indicado en la entrega de la versión revisada, no la rama `main`.

```powershell
$Revision = Read-Host 'Pega el SHA completo de la versión revisada'
if ($Revision -cnotmatch '^[0-9a-f]{40} -f compose.local.yaml up --build -d --wait
docker compose -f compose.local.yaml exec -T prueba cat /tmp/clave
```

Abre [el panel local](http://127.0.0.1:3276) y pega la clave que apareció en tu terminal. No la compartas. Al reiniciar el contenedor vuelve a consultar la clave. El inventario y los pedidos se conservan en un volumen local independiente del VPS. Para parar, ejecuta `docker compose -f compose.local.yaml down`. Para volver, ejecuta las dos últimas órdenes del bloque.

Esta opción funciona en el navegador del mismo PC. Para sincronizar la aplicación Android se requiere un servidor HTTPS accesible desde el teléfono. No publiques el puerto local ni reutilices este archivo de Compose en Internet.

## Opción B · Conectar los teléfonos al mismo pedido

Usa un VPS Linux con SSH, Git, Docker Engine, Compose v2 con soporte de `--wait`, OpenSSL, curl, Python 3 y flock. Necesitas un subdominio con registro A hacia la IP pública, puertos TCP 80 y 443 libres y respaldo fuera del servidor. Elige un subdominio distinto al de tu página existente. Para un primer ensayo propongo 2 vCPU, 4 GB de RAM y 30 GB de SSD como punto de partida. Mide el uso durante la compilación y la prueba. No es un dimensionamiento validado bajo carga.

En un VPS separado de producción, ejecuta este bloque una sola vez. Usa el SHA de la versión que haya sido aprobada para el piloto.

```bash
read -rp 'Pega el SHA completo de la versión revisada: ' revision
if [[ "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  git clone --no-checkout https://github.com/JeissonAlberto/yopal-delivery.git lupin &&
    git -C lupin switch --detach "$revision" &&
    (cd lupin/lupin-vps && bash lupin.sh)
else
  echo 'No se instaló nada: se requiere el SHA completo.'
fi
```

Escribe tu subdominio real, sin `https://`. Espera a que aparezca **HTTPS verificado**. Vuelve a escribir `bash lupin.sh`. Con la opción **7** y la palabra **VER** consulta la clave en privado. Guárdala en un gestor de contraseñas y abre el panel en tu dominio HTTPS. Si la conexión falla, revisa las opciones **1** y **8**. Para conectar los teléfonos, sigue la [configuración de Android](#configuración-única-para-quien-administra).

La opción **3** pide el SHA completo de una revisión posterior, comprueba que no traiga el catálogo y que sus pruebas en GitHub estén aprobadas, y muestra el cambio antes de pedir confirmación. No descarga `main` ni actualiza por sí sola. Si no hay una nueva revisión revisada, no la uses.

La opción **6** guarda una copia inicial y configura el horario diario. Confirma que cron esté activo. Mantén una copia protegida fuera del servidor. Limita SSH a administradores y conserva cerrado el puerto interno 8080. Si ya tienes el VPS instalado, conserva la carpeta, el volumen y `.env`. [Menú de mantenimiento](README.md#4-operación-respaldo-y-recuperación).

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

El administrador prepara una única APK con el dominio HTTPS privado del servidor del piloto y verifica que esté en la misma revisión. El comprador o repartidor no escribe ninguna dirección: abre la app, elige su modo e ingresa solo el código de invitación. No se usa GitHub para configurar el teléfono.

Compilación de operador: `LUPIN_MOBILE_HOST=pedidos.tudominio.co bash android/build.sh` (sustituye el ejemplo por tu dominio válido, sin protocolo ni ruta). Verifica el SHA-256 de la APK y la huella del certificado. Para actualizar una instalación anterior, la firma debe coincidir; no pidas desinstalar sin comprobar la conservación de sus datos.

### Prueba entre personas

1. En **Primer ensayo → Crear equipo de prueba** prepara el comercio y las cuentas de una ciudad. El proveedor usa la clave de navegador. En **Accesos por ciudad**, abre el comprador y pulsa **Generar código para la app**. Haz lo mismo con el repartidor.
2. Envía a cada persona solo sus ocho números por un canal privado. Cada código sirve para un perfil, funciona una vez y vence en diez minutos. Generar otro anula el anterior. Reiniciar el servidor invalida los códigos pendientes.
3. Cada persona abre LUPIN Express, elige el modo correspondiente y toca **Tengo un código → Entrar** tras escribir sus ocho números. La cuenta establece la ciudad. Se conserva una sesión por cuenta en el teléfono durante un máximo de 30 días, cifrada con una clave de Android Keystore. Activar otro celular invalida el acceso móvil anterior. Puedes cerrar desde **Cuenta**. Si pierdes el teléfono, pide al administrador que revoque o rote el acceso.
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
) { throw 'Se requiere el SHA completo' }
git clone --no-checkout https://github.com/JeissonAlberto/yopal-delivery.git lupin
if ($LASTEXITCODE -ne 0) { throw 'No se descargó el repositorio' }
git -C lupin switch --detach $Revision
if ($LASTEXITCODE -ne 0) { throw 'No se pudo fijar la revisión' }
cd lupin/lupin-vps
docker compose -f compose.local.yaml up --build -d --wait
docker compose -f compose.local.yaml exec -T prueba cat /tmp/clave
```

Abre [el panel local](http://127.0.0.1:3276) y pega la clave que apareció en tu terminal. No la compartas. Al reiniciar el contenedor vuelve a consultar la clave. El inventario y los pedidos se conservan en un volumen local independiente del VPS. Para parar, ejecuta `docker compose -f compose.local.yaml down`. Para volver, ejecuta las dos últimas órdenes del bloque.

Esta opción funciona en el navegador del mismo PC. Para sincronizar la aplicación Android se requiere un servidor HTTPS accesible desde el teléfono. No publiques el puerto local ni reutilices este archivo de Compose en Internet.

## Opción B · Conectar los teléfonos al mismo pedido

Usa un VPS Linux con SSH, Git, Docker Engine, Compose v2 con soporte de `--wait`, OpenSSL y curl. Necesitas un subdominio con registro A hacia la IP pública, puertos TCP 80 y 443 libres y respaldo fuera del servidor. Elige un subdominio distinto al de tu página existente. Para un primer ensayo propongo 2 vCPU, 4 GB de RAM y 30 GB de SSD como punto de partida. Mide el uso durante la compilación y la prueba. No es un dimensionamiento validado bajo carga.

En la terminal SSH del VPS ejecuta estas tres líneas una sola vez.

```bash
git clone https://github.com/JeissonAlberto/yopal-delivery.git lupin
cd lupin/lupin-vps
bash lupin.sh
```

Escribe tu subdominio real, sin `https://`. Espera a que aparezca **HTTPS verificado**. Vuelve a escribir `bash lupin.sh`. Con la opción **7** y la palabra **VER** consulta la clave en privado. Guárdala en un gestor de contraseñas y abre el panel en tu dominio HTTPS. Si la conexión falla, revisa las opciones **1** y **8**. Para conectar los teléfonos, sigue la [configuración de Android](#configuración-única-para-quien-administra).

La opción **6** guarda una copia inicial y configura el horario diario. Confirma que cron esté activo. Mantén una copia protegida fuera del servidor. Limita SSH a administradores y conserva cerrado el puerto interno 8080. Si ya tienes el VPS instalado, conserva la carpeta, el volumen y `.env`. [Menú de mantenimiento](README.md#4-operación-respaldo-y-recuperación).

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

Para una distribución con dominio fijo, compila con `LUPIN_MOBILE_HOST=pedidos.tudominio.co bash android/build.sh` o después de cambiar el archivo. Así la app ignora la configuración remota. Si migras una sesión existente a otra dirección, cierra la sesión y activa otra vez en la versión que apunte al nuevo servidor.

### Prueba entre personas

1. En **Primer ensayo → Crear equipo de prueba** prepara el comercio y las cuentas de una ciudad. El proveedor usa la clave de navegador. En **Accesos por ciudad**, abre el comprador y pulsa **Generar código para la app**. Haz lo mismo con el repartidor.
2. Envía a cada persona solo sus ocho números por un canal privado. Cada código sirve para un perfil, funciona una vez y vence en diez minutos. Generar otro anula el anterior. Reiniciar el servidor invalida los códigos pendientes.
3. Cada persona abre LUPIN Express, elige el modo correspondiente y toca **Tengo un código → Entrar** tras escribir sus ocho números. La cuenta establece la ciudad. Se conserva una sesión por cuenta en el teléfono durante un máximo de 30 días, cifrada con una clave de Android Keystore. Activar otro celular invalida el acceso móvil anterior. Puedes cerrar desde **Cuenta**. Si pierdes el teléfono, pide al administrador que revoque o rote el acceso.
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
