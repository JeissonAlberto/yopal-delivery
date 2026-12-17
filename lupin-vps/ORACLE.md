# Alternativa de prueba en Oracle Cloud Always Free

Consulta de las cuotas el 16 de diciembre de 2026. El servicio de LUPIN usa Rust, una base SQLite persistente y Caddy como proxy HTTPS. Se construye desde el código fuente con Docker para la arquitectura del servidor.

1. En [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/) revisa la región de origen, la disponibilidad y la verificación de identidad antes de crear la cuenta.
2. En **Compute → Instances**, revisa que la configuración de la instancia esté marcada como **Always Free**. Usa una única VM Linux ARM `VM.Standard.A1.Flex` con 2 OCPU y 12 GB de memoria como máximo entre todas tus A1 gratuitas. Si la cuenta ya usa recursos, descuéntalos. Para el piloto basta inicialmente un volumen de 50 GB. Usa una imagen de Ubuntu compatible con ARM64 sin licencia de pago. Si la consola muestra un cargo, revisa la configuración antes de crear nada. Los créditos temporales de la prueba no garantizan gratuidad posterior.
3. Si no hay capacidad, espera o prueba otro dominio de disponibilidad de la misma región. Oracle puede recuperar instancias gratuitas inactivas. Guarda copias fuera del VPS.
4. Configura el acceso SSH mediante clave y limita su origen a tu IP de administración. Para el acceso por HTTPS comprueba que tengas una IP accesible y que las reglas de red de Oracle y del sistema permitan TCP 80 y 443. Mantén la base y el puerto 8080 fuera de Internet. Usa un subdominio que controles y apunta su registro A al VPS.
5. Instala [Docker Engine y el complemento Compose para Ubuntu](https://docs.docker.com/engine/install/ubuntu/) si no están instalados. Verifica que el usuario de despliegue pueda usar `docker info` y `docker compose version`. La instalación requiere también Git, curl y OpenSSL.
6. En la terminal del VPS, sustituye el dominio de ejemplo y ejecuta estas órdenes una sola vez.

```bash
git clone --depth 1 https://github.com/JeissonAlberto/yopal-delivery.git lupin
cd lupin/lupin-vps
bash ops/instalar.sh pedidos.tudominio.co
```

Si ya descargaste el ZIP, extráelo y entra en la carpeta `lupin-vps`. Ejecuta solo la última orden. El instalador funciona igualmente en un VPS de Hostinger con Docker. No necesitas contratar un hosting compartido adicional para el panel.

## Probar el servicio

```bash
docker compose ps
curl -fsS "https://pedidos.tudominio.co/salud" -o /dev/null -w '%{http_code}\n'
```

Espera HTTP 200. Consulta el [manual de operación](README.md) para recuperar el acceso inicial en una terminal privada, crear perfiles, verificar cada negocio y realizar las copias. Las aplicaciones permiten practicar sin cuenta. Para compartir pedidos [configura el dominio y genera un código por teléfono](INICIO.md#primer-domicilio-con-dos-android).


## Alcance de la gratuidad

El cómputo y el volumen se sujetan a las cuotas de la cuenta en la región de origen. Dominio, servicios adicionales, uso fuera de cuota y recursos de pago pueden generar cargos. Las pruebas de integración se ejecutan con datos temporales en equipos de GitHub Actions. No crean un VPS ni una cuenta a tu nombre.

[Cuotas e inactividad en Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) · [Preguntas de registro](https://www.oracle.com/cloud/free/faq/) · [Requisitos de Docker en Hostinger](https://www.hostinger.com/support/hostinger-vps-how-to-manage-your-docker-projects/)
