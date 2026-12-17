# Lupin Expres: instalación y piloto privado

**Una APK, dos modos:** Quiero comprar y Quiero repartir. Cada participante solo necesita su código de invitación; no tiene que escribir una URL ni configurar el servidor. El servidor Rust, la APK y Windows deben corresponder a la misma revisión aprobada.

Este piloto no cobra, no emite documentos fiscales y no trae el catálogo importado. Para un ensayo utiliza solo datos ficticios claramente identificados o un comercio que haya autorizado su ficha. No ingreses información de clientes.

## 1. Instalar el servidor (una vez, por el administrador)

Antes de comprar otro VPS, verifica si la VM de Oracle Bogotá todavía está disponible y separada de producción. Necesitas Linux, Docker Engine con Compose v2, Git, curl, OpenSSL, Python 3 y flock. Usa un dominio HTTPS de pruebas y acceso limitado a los participantes. No expongas el puerto interno 8080.

Copia el SHA completo que se indicó para la revisión aprobada. Por SSH, desde una carpeta nueva:

```bash
read -rp 'Pega el SHA completo de la versión aprobada: ' revision
if [[ "$revision" =~ ^[0-9a-f]{40}$ ]]; then
  git clone --no-checkout https://github.com/JeissonAlberto/yopal-delivery.git lupin &&
    git -C lupin switch --detach "$revision" &&
    (cd lupin/lupin-vps && bash lupin.sh)
else
  echo 'No se instaló nada: se requiere el SHA completo.'
fi
```

El menú pide el dominio sin https://. Si HTTPS no responde, no actives teléfonos. Cuando responda, abre **7** y escribe **VER** para consultar la clave solo en una terminal privada. Guárdala en un gestor de contraseñas; no la envíes por chat.

## 2. Instalar la misma app en los dos teléfonos

El operador compila la APK con JDK 21, Android SDK 36 y un almacén de firma privado con alias **piloto**. Usa la firma autorizada de la app anterior si quieres actualizarla sin reinstalar. No subas el almacén a Git. Desde lupin-vps, en una terminal privada:

```bash
read -rp 'Dominio HTTPS del piloto, sin https://: ' LUPIN_MOBILE_HOST
read -rp 'Ruta absoluta del almacén de firma privado: ' PILOT_KEYSTORE
read -rsp 'Contraseña del almacén: ' PILOT_PASSWORD; printf '\n'
export LUPIN_MOBILE_HOST PILOT_KEYSTORE PILOT_PASSWORD
bash android/build.sh
unset LUPIN_MOBILE_HOST PILOT_KEYSTORE PILOT_PASSWORD
```

Verifica que la compilación terminó bien, la suma SHA-256 y la huella de la firma antes de entregar la APK por un canal privado. Cada persona instala la misma app (Android 8 o superior), elige su modalidad e ingresa los ocho números de su invitación. No sustituyas una app instalada con una firma diferente sin verificar qué datos locales se perderían. Para reparto vinculado, el administrador aprueba la solicitud; elegir el modo en la app no concede permiso.

## 3. Hacer un pedido sin cobrar

1. Elige una ciudad. Deja un comercio de ensayo en **Primer ensayo**, o [incorpora una ficha autorizada](README.md). El panel, el comprador y el repartidor deben usar el mismo servidor.
2. Confirma el total en el teléfono comprador. Acepta y prepara desde el panel; toma el pedido en el teléfono repartidor. Comprueba que reconectar los datos no duplica el pedido.
3. Entrega con el PIN. En el pedido completado, registra una opinión del comercio y del reparto. Si hay texto, revísalo desde moderación.
4. Guarda una copia y comprueba la restauración en una instancia aparte, nunca sobre la base en uso. Revoca los accesos de laboratorio cuando termines.

La compilación automática no reemplaza esta prueba en dos teléfonos. No habilites cobros ni uses cuentas de clientes hasta verificar la operación.

## Mantenimiento

En lupin-vps ejecuta **bash lupin.sh**. La opción **1** comprueba estado; **2** genera respaldo; **6** programa la copia diaria. Guarda fuera del servidor una copia privada con su SHA-256. La opción **3** solo admite un SHA posterior, exacto, con comprobaciones aprobadas en GitHub y tu confirmación escrita. Conserva las copias si falla una actualización. No usa git pull ni descarga main.

**Para probar en Windows sin conectar teléfonos:** usa únicamente el ejecutable privado que corresponda a la revisión verificada. Extrae todo y abre **INICIAR.cmd**. El panel abre en el mismo PC. Usa **MANTENIMIENTO.cmd** para verificar copias. Windows es una prueba local aparte o, si ya tienes Docker Desktop, usa el archivo **INICIAR_DOCKER.cmd** desde una copia fijada al SHA revisado. No se sincroniza con la APK.

[Operación, copias y catálogo autorizado](README.md) · [Criterios de calidad](CALIDAD.md)
