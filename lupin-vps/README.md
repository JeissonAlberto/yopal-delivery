# LUPIN Express · VPS y Android 0.8

**[Empezar en PC o VPS, instalar la APK y probar la caja POS](INICIO.md)** · [Seguridad y validación de uso](CALIDAD.md)

La caja está en el panel del proveedor. Incluye inventario opcional compartido con domicilios, cambio, recibos de prueba, resumen diario, arqueo por turno y anulaciones. No emite facturas ni documentos equivalentes ante la DIAN.

Este paquete prepara el piloto privado para un VPS Linux con Docker Engine y el complemento Compose v2. Incluye un servidor Rust, SQLite, una APK unificada compilable con Android SDK y el panel web de administración y proveedores. El servicio no procesa dinero, no contacta a comercios y no publica aplicaciones en Google Play.

Para una máquina virtual gratuita consulta la [guía de Oracle Cloud Always Free](ORACLE.md). El mismo servicio se puede instalar en un VPS de Hostinger.

## 1. Preparar el subdominio

En Hostinger selecciona un VPS Linux con Docker y acceso SSH. La aplicación necesita un servidor que permita ejecutar contenedores y mantener datos persistentes. Si ya tienes hosting para otra página, consérvalo. Elige un subdominio disponible, por ejemplo `pedidos.tudominio.co`.

- Crea el registro A de `pedidos` hacia la IP pública del VPS en el servicio que controla el DNS. Si existe un AAAA de ese subdominio, comprueba que llegue al mismo servidor por IPv6.
- Usa puertos TCP 80 y 443 disponibles en el VPS. Si tienes otro proxy, adapta su configuración para compartir esos puertos antes de iniciar este paquete. El servidor Rust y SQLite quedan detrás de Caddy. No expongas el 8080 en Internet.
- Mantén el acceso SSH autorizado. El instalador conserva el cortafuegos, el DNS, las cuentas del sistema y los otros proyectos.
- Una vez que el DNS resuelva al VPS, copia allí el archivo y entra por SSH. Los comandos siguientes requieren Git, OpenSSL, curl y Docker con Compose v2.

```bash
git clone https://github.com/JeissonAlberto/yopal-delivery.git lupin
cd lupin/lupin-vps
bash ops/instalar.sh pedidos.tudominio.co
```

Sustituye el dominio de ejemplo. Si ya tienes el repositorio, haz copia con `bash ops/backup.sh` desde `lupin-vps` antes de actualizar un servicio activo. Revisa los cambios locales, actualiza con `git pull --ff-only` desde la rama principal y repite el comando de instalación en el mismo directorio. El primer inicio descarga las imágenes y compila Rust. El archivo `.env` se crea en el VPS con permisos privados y una clave aleatoria. En una actualización se conservan esa clave y el volumen de datos. No subas ese archivo a Git ni lo envíes por chat.

```bash
docker compose ps
curl -fsS "https://pedidos.tudominio.co/salud" -o /dev/null -w '%{http_code}\n'
sed -n 's/^LUPIN_ADMIN_KEY=//p' .env
```

Espera HTTP 200. Abre la raíz HTTPS en tu navegador. Usa la última orden únicamente desde una terminal privada para consultar la clave del administrador. El inicio web crea una sesión de ocho horas. Las operaciones web comprueban el token del formulario. Los cuatro perfiles pueden entrar por navegador. El administrador genera invitaciones de un solo uso para los teléfonos.

### Un teléfono, dos modos

[Pasos para activar los dos perfiles](INICIO.md#una-cuenta-para-comprar-y-repartir). La misma APK permite comprar y repartir. En el piloto conectado el comprador puede solicitar acceso a reparto en su propia ciudad. El panel de administración admite aprobar o rechazar y desactivar el permiso. El servidor comprueba en cada solicitud la sesión móvil, el permiso, la ciudad y el estado de ambas cuentas. Las invitaciones de reparto independientes siguen siendo compatibles.

## 2. Incorporar un comercio y hacer una prueba

1. Elige la ciudad. Busca por nombre, categoría o dirección. Abre **Gestionar** y contrasta el enlace de origen con el negocio. Comprueba autorización, identidad, tarifas, productos y disponibilidad por un canal acordado con el establecimiento. Al importar el directorio todos los negocios quedan deshabilitados por defecto.
2. Solo con el acuerdo confirmado, escribe el valor de envío por pedido en pesos, marca la confirmación y guarda. En esta versión se usa una tarifa fija por negocio. Mantén los servicios informativos, financieros, de salud y los productos sujetos a restricciones fuera de la venta durante el piloto.
3. En la ficha crea el acceso del proveedor. El proveedor entra en la misma URL con su clave. Carga productos con precios autorizados, cambia existencias y abre el negocio para la prueba. Para actualizar precios conserva el nombre exacto del producto.
4. En **Accesos por ciudad** crea un comprador y dos repartidores con alias de prueba. Cada clave se muestra una sola vez. Guárdala en un gestor seguro. Usa una cuenta distinta por participante y revócala al terminar.
5. Instala LUPIN Express en Android 8 o posterior. Para una práctica independiente no hace falta conexión. Para compartir pedidos, [configura el dominio una vez](INICIO.md#primer-domicilio-con-dos-android). En **Accesos por ciudad**, abre cada cuenta, elige **Generar código para la app** y envía solo los ocho números a su titular. Este toca **Tengo un código**, escribe los números y entra.
6. El comprador agrega productos de un mismo local, indica un punto ficticio y confirma. El proveedor acepta, prepara y marca listo. El administrador puede asignar el pedido o el repartidor aceptarlo. Tras recogerlo, el repartidor confirma la entrega con el PIN que el comprador ve en **Pedidos**. No uses datos privados de clientes en esta fase.
7. Actualiza el panel para revisar el cierre. El precio y el total se recalculan en Rust. Un repartidor no puede tener dos entregas en curso. El historial visible incluye hasta 250 pedidos con prioridad a los activos. Las cifras del administrador se calculan sobre todos los registros. La aplicación de reparto muestra los envíos completados, sin liquidaciones bancarias.

### Reseñas y calificaciones en la versión 0.4.0

- **Comprador**. Abre **Pedidos** después de entregar el PIN. Selecciona de 1 a 5 estrellas para el negocio y el repartidor por separado. El comentario del comercio es opcional y admite hasta 400 caracteres. Revisa la opinión antes de enviarla. Se registra una vez por pedido completado. Un reintento idéntico devuelve la misma referencia. Puedes consultar el estado del texto en ese mismo pedido.
- **Exploración**. En **Locales** selecciona **Mejor calificados**. El promedio aritmético de las entregas calificadas se redondea a una décima. En caso de empate se prioriza el mayor número de votos. El detalle muestra la distribución y los cinco comentarios publicados más recientes. No se asignan estrellas iniciales a las fichas del directorio.
- **Proveedor**. Ve los resultados de su negocio y puede reportar un comentario una sola vez. El reporte no lo retira automáticamente. Los compradores pueden reportar opiniones ajenas. El administrador recibe el motivo.
- **Administrador**. En **Moderación de reseñas** revisa la cola de cada ciudad. Atiende primero los reportes y después los textos pendientes, en lotes de hasta 50. Publica o mantén el comentario si corresponde. Ocúltalo por datos personales, maltrato o publicidad. Las valoraciones críticas son válidas. Ni el administrador ni el proveedor pueden cambiar las estrellas desde la interfaz o la API. El servidor registra las decisiones.
- **Repartidor**. En **Repartos** consulta su media de todas las entregas calificadas y el número de votos. No recibe el texto ni una valoración vinculada a una persona. Una muestra pequeña puede permitir inferencias.

El piloto filtra patrones de contacto habituales, pero se requiere revisión humana antes de publicar. No uses nombres reales, direcciones particulares ni información de terceros. Las reseñas publicadas omiten autor, pedido, PIN y destino. La base de datos conserva el vínculo con el pedido para impedir duplicados. Ocultar el texto impide su visualización pública y conserva el voto.

### Accesos y seguimiento

El PIN solo se entrega al comprador durante la etapa en camino. El servidor decide el perfil y la ciudad desde la clave. El proveedor no recibe el destino. El repartidor solo lo recibe mientras tenga el viaje asignado o en ruta. Al finalizar o cancelar se borra el PIN de la tabla operativa. La base y los respaldos requieren protección adicional y una política de retención antes de usar datos reales.

En **Accesos por ciudad**, **Cambiar clave y cerrar sesiones** invalida la clave y sesiones anteriores sin interrumpir pedidos. **Revocar acceso** retira la cuenta cuando ya no tiene viajes ni pedidos pendientes. El inicio web admite cinco sesiones simultáneas por cuenta. Se comprueban origen y token de formulario, y se aplican límites de 20 inicios por minuto y 480 solicitudes restantes por IP en una ventana de un minuto por proceso. Los clientes de una misma red pueden compartir ese límite.

Conserva el puerto de la aplicación privado. Compose habilita `LUPIN_CADDY=1` porque Caddy sustituye la cabecera de IP del cliente. Para un servidor directo omite esa variable. Limita `LUPIN_LOCAL_HTTP=1` a las pruebas en bucle local. El sondeo automático de Android solicita `/api/state?view=orders` para evitar descargar de nuevo el catálogo. La actualización manual vuelve a consultar el estado completo.

## 3. Origen y mantenimiento de los datos

El archivo `data/comercios.json` reúne 1.260 fichas de 29 categorías. Yopal aporta 507, Saravena 254, Arauca 274 y Puerto Carreño 225. Hay 907 referencias a fichas locales de Google Maps consultadas el 15 y 16 de diciembre de 2026 y 353 referencias al [Registro Nacional de Turismo](https://www.datos.gov.co/d/thwd-ivmp) con corte de octubre de 2026. Las fichas no constituyen un censo, una lista de aliados ni una certificación de actividad actual. Pueden existir sucursales, nombres alternativos, ubicaciones parciales y establecimientos que hayan cerrado. Faltan puestos informales sin presencia pública. No se importaron teléfonos particulares, documentos ni correos.

Cada registro tiene identificador estable, ciudad, nombre, categoría, dirección pública de referencia, enlace de procedencia, origen y periodo. Para corregirlo verifica primero la fuente, conserva el identificador y actualiza los campos. Al reiniciar, el servidor actualiza el directorio y mantiene autorizaciones y precios de identificadores existentes. Retirar una ficha del archivo la excluye del catálogo activo sin borrar pedidos históricos. No reutilices identificadores para otros negocios. Vuelve a compilar la APK para actualizar la copia sin conexión. La versión conectada consulta la base del VPS.

## 4. Operación, respaldo y recuperación

```bash
docker compose logs --tail 60 app proxy
bash ops/backup.sh
docker compose stop
docker compose up -d --wait
```

Guarda fuera del VPS las copias SQLite y sus comprobantes SHA-256, con acceso limitado y cifrado. Antes de restaurar, programa una ventana y detén las pruebas de usuario. Para recuperar una copia ejecuta `bash ops/restaurar.sh backups/lupin-ARCHIVO.sqlite --confirmar` usando su nombre real. Se valida el comprobante y se toma una copia del estado previo. La restauración reemplaza el contenido de la base. El respaldo omite sesiones web y el proceso de restauración las invalida también para copias anteriores. Revisa las claves y cuentas tras recuperar una copia antigua, porque los permisos vuelven a su estado de aquella fecha. El comprobante SHA-256 detecta errores de integridad. Custodia una copia protegida fuera del servidor para poder comprobar su procedencia. Conserva los volúmenes al actualizar. Para rotar la clave de administración genera otra con `openssl rand -hex 32`, actualiza `.env` y ejecuta `docker compose up -d --force-recreate app`.

## 5. Pruebas técnicas

El entorno de desarrollo necesita Rust estable, un compilador de C, Python 3 y el directorio de datos. La comprobación de extremo a extremo crea una base temporal, agrega cuatro negocios ficticios, recorre la operación completa y comprueba que las fichas públicas siguen deshabilitadas.

```bash
cargo test --locked
cargo build --locked --release
python3 tests/e2e.py target/release/lupin
```

La APK se construye con JDK 21, Android SDK 36, Build Tools 36.0.0, OpenSSL y zip. Define `ANDROID_HOME` y ejecuta `bash android/build.sh`. El resultado está en `android/out/LUPIN_Express.apk`. Por defecto se genera una firma temporal para pruebas. Para mantener la continuidad de instalación usa un almacén PKCS12 privado con alias `piloto` y configura `PILOT_KEYSTORE` y `PILOT_PASSWORD` fuera del repositorio. Una compilación de prueba con otra firma exige desinstalar la anterior. La firma de prueba no es una clave de publicación de Google Play.

## Alcance pendiente

Antes de operar comercialmente se necesitan convenios confirmados, autorización de uso de catálogos, inventario y tarifas vigentes, pruebas de campo en teléfonos, políticas de privacidad y tratamiento de datos, recuperación verificada, gestión de incidentes y evaluación de seguridad y capacidad. No hay cobro electrónico, seguimiento GPS continuo, notificaciones en segundo plano ni facturación. El piloto web de demostración alojado por separado usa pedidos ficticios y no comparte usuarios ni operaciones con este VPS.

[Administrar Docker en Hostinger](https://www.hostinger.com/support/hostinger-vps-how-to-manage-your-docker-projects/) · [Apuntar el dominio al VPS](https://www.hostinger.com/co/tutoriales/apuntar-dominio-vps) · [Proxy HTTPS con Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy)
