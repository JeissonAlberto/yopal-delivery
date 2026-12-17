# LUPIN Express

Piloto privado de Ing. Jeisson Alberto Sarmiento para Yopal, Saravena, Arauca capital y Puerto Carreño, Vichada.

## Arranque rápido · Versión 0.8.1

**[Prueba en tu PC, instalación en VPS y guía por perfil](lupin-vps/INICIO.md)** · [Pruebas y criterios de calidad](lupin-vps/CALIDAD.md)

En Android instala **LUPIN Express** y elige **Quiero comprar** o **Quiero repartir**. Puedes practicar sin cuenta ni internet. La misma aplicación recuerda el último modo. Para repartir con tu cuenta de comprador, solicita permiso y espera la aprobación del administrador. [Guía de la app](lupin-vps/INICIO.md#una-cuenta-para-comprar-y-repartir).

En **Windows x64**, descarga el ZIP de la última [compilación de Windows](https://github.com/JeissonAlberto/yopal-delivery/actions/workflows/piloto-windows.yml) que haya pasado las pruebas. Extrae todo y abre **LUPIN.exe**. Elige la ciudad y pulsa **Comprar**. Usa **Cambiar perfil** para preparar y entregar el mismo pedido. La base y sus copias quedan en tu PC. [Cómo actualizar y recuperar](lupin-vps/INICIO.md#prueba-rápida-en-windows-x64).

El servidor Rust incluye una tienda ficticia opcional por ciudad, caja POS del proveedor, inventario compartido, cambio, recibos de ensayo, turnos, arqueo y anulaciones. La app nativa conecta los dos perfiles con el mismo servidor. Para ensayar la facturación hay una exportación simulada con verificación local. El piloto no emite documentos fiscales ni cobra dinero.

## Piloto guiado de Saravena

Desde la tienda privada, selecciona **Saravena → Iniciar prueba guiada** o abre [el recorrido](public/piloto/saravena.html) en la ruta `/piloto/saravena.html` del servidor de laboratorio. La prueba necesita los perfiles de la simulación habilitados. La página no crea pedidos al abrirse.

1. Cambia el producto o la zona y comprueba el total en COP. El botón **Iniciar pedido de prueba** crea un recibo ficticio en la misma base del simulador web. No se hace un cobro ni un envío.
2. Acepta como proveedor, marca listo, asigna un repartidor y confirma la recogida. Despliega el PIN del comprador de prueba. El acceso a los cuatro perfiles en este recorrido está pensado para que una sola persona ensaye todo el proceso.
3. Confirma el PIN, califica ambas experiencias y modera el comentario si lo escribiste. Exporta el CSV del resultado. El tiempo de ensayo mide los pasos en pantalla, no el tránsito en la ciudad.
4. En **Comercios**, prepara una lista de posibles visitas y expórtala en CSV. Las marcas de seguimiento y la referencia para retomar la prueba se guardan en el navegador. Separa siempre las fichas públicas de los comercios con autorización. La selección no contacta a nadie ni habilita pedidos.

Los pedidos, las valoraciones y las cifras de este recorrido solo cuentan en el laboratorio web. No se sincronizan con la API Rust o la APK. Evita exponer el simulador con los perfiles habilitados en un servidor público.

## Reseñas del piloto 0.4.0

Cada entrega completada permite al comprador valorar por separado el comercio y el reparto. El texto es opcional y se revisa antes de mostrarse. Ocultar el texto mantiene las estrellas. Las fichas sin votos se identifican como tales. Se pueden consultar los [controles y límites del servicio](lupin-vps/README.md) y las [pruebas por ciudad](lupin-vps/tests/e2e.py).

En el laboratorio web, completa una entrega de prueba y abre **Mis pedidos**. Cambia al perfil **Administrador** y entra en **Reseñas**. Los perfiles del laboratorio se pueden intercambiar y sus valoraciones se mantienen separadas del servicio Rust.

## Android y VPS

[Instalación en Oracle Cloud Always Free](lupin-vps/ORACLE.md) · [Pruebas del VPS para x86 y ARM](.github/workflows/vps.yml)

**[Instalación en Hostinger y guía de operación](lupin-vps/README.md)**. El servicio de [Rust](lupin-vps/src/main.rs) sirve la API de pedidos y los paneles de administración y proveedor. La [aplicación Android](lupin-vps/android/src/co/lupin/app/MainActivity.java) usa controles nativos y se conecta por HTTPS. El directorio del comprador funciona sin iniciar sesión. El servidor valida el perfil y la ciudad en cada solicitud.

El [directorio](lupin-vps/data/comercios.json) contiene 1.260 fichas públicas en 29 categorías. Se incluye la procedencia de cada ficha. Ninguna se habilita para ventas por aparecer en el listado.

| Ciudad | Departamento | Fichas |
|---|---|---:|
| Yopal | Casanare | 507 |
| Saravena | Arauca | 254 |
| Arauca | Arauca | 274 |
| Puerto Carreño | Vichada | 225 |

Para compartir pedidos entre dispositivos, apunta un subdominio al VPS Linux. Con Git, Docker Compose v2, curl y OpenSSL listos, ejecuta lo siguiente desde SSH.

```bash
git clone https://github.com/JeissonAlberto/yopal-delivery.git lupin
cd lupin/lupin-vps
bash lupin.sh
```

Escribe el subdominio cuando se solicite. Para mantenimiento, vuelve a ejecutar `bash lupin.sh` en esa carpeta. Desde el menú puedes revisar el estado, actualizar, crear y recuperar copias o programarlas. [Vincula Android al servidor una sola vez](lupin-vps/INICIO.md#configuración-única-para-quien-administra).

La APK se genera con `bash lupin-vps/android/build.sh` y requiere Android 8 o posterior. No hay pasarela de pago ni despacho real. Para una prueba limpia no habilites negocios sin autorización. La suite del servidor usa registros ficticios temporales.

## Laboratorio web independiente

El simulador Node permite recorrer los perfiles con negocios ficticios, probar el presupuesto, cambiar precios y disponibilidad y comparar ofertas. Se ejecuta en el propio equipo y usa su propia base. Las cuentas y pedidos de ese simulador no se sincronizan con el servicio Android. El objetivo es mantener los pedidos simulados fuera de las cuentas de operación.

Instala Node.js 24. En la raíz del repositorio ejecuta lo siguiente.

```bash
npm ci
npm test
npm start
```

| Perfil | Acceso local | Funciones |
|---|---|---|
| Comprador | [Cliente](http://127.0.0.1:3000/client/) | Catálogo, favoritos, bolsa, presupuesto, seguimiento y PIN |
| Proveedor | [Comercio](http://127.0.0.1:3000/merchant/) | Aceptación, cocina, precios, agotados y horarios de apertura |
| Repartidor | [Entregas](http://127.0.0.1:3000/driver/) | Disponibilidad, recogida, entrega con PIN y ganancias simuladas |
| Administrador | [Panel](http://127.0.0.1:3000/admin/) | Indicadores regionales, asignación, cancelaciones, negocios y CSV |
| Directorio | [Fichas locales](http://127.0.0.1:3000/piloto/directorio.html) | Consulta por municipio, actividad, texto y procedencia |

En el laboratorio local deja `PILOT_ONLY=0`. Las entradas anteriores siguen disponibles como `clasico.html` dentro de cada carpeta de perfil. El entorno Node en modo producción y los archivos Docker Compose de la raíz sirven únicamente el simulador individual aislado. Para el VPS que atiende la app usa [lupin-vps/compose.yaml](lupin-vps/compose.yaml).

Las guías históricas de la carpeta `docs` y las carpetas Android de Capacitor describen prototipos anteriores basados en Yopal. La compilación nativa actual y su despliegue están en `lupin-vps`.
