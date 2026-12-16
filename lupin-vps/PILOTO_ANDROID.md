# Prueba privada de Lupin Expres en Android

Esta guía es para un ensayo sin cobros ni despacho comercial. Una compilación en GitHub no cuenta como una prueba en un teléfono.

## Antes de empezar

- Usa las dos APK de la misma revisión y el servidor Rust de esa revisión. No uses las APK v0.4.0 ni el simulador Node para esta prueba. Verifica las sumas SHA-256 de las APK que se entreguen.
- Elige una sola ciudad y un comercio que ya haya autorizado el piloto y el uso de su ficha. No importes el directorio histórico ni uses datos de clientes. Crea alias de prueba para comprador, repartidor y proveedor.
- Deja el servidor accesible solo para los participantes y usa una URL HTTPS con certificado válido, alcanzable desde ambos roles Android. No abras el puerto interno ni desactives la verificación de TLS.
- Anota la revisión del servidor, la versión y la huella de cada APK y la versión de Android. No anotes claves, PIN, direcciones privadas ni nombres de clientes.

## Una entrega de principio a fin

| Paso | Qué debe verse |
| --- | --- |
| **1. Panel Rust** | El administrador habilita solo el comercio autorizado y confirma una tarifa de prueba. El proveedor carga el producto acordado. |
| **2. Comprador** | Entra en **Acceso** con su propia clave y la URL HTTPS. Confirma un pedido de prueba con dirección ficticia acordada. El total de la APK coincide con el del panel. |
| **3. Proveedor y reparto** | El proveedor acepta, prepara y marca listo. El repartidor toma el pedido. Comprueba que el panel y las dos APK muestran el mismo estado. |
| **4. Reconexión** | Interrumpe brevemente los datos antes o durante el seguimiento. Tras volver, la app conserva el pedido y no crea otro al reintentar la confirmación. |
| **5. PIN** | El comprador ve el PIN en **Pedidos** y el repartidor lo usa para cerrar la entrega. El panel queda en estado entregado. |
| **6. Reseña** | Desde el pedido completado, registra estrellas del comercio y del reparto por separado. Si hay comentario, revisa en el panel que quede pendiente hasta moderación. Confirma que aparece una sola reseña para el pedido. |
| **7. Respaldo** | Genera la copia y restáurala en una instancia aparte, nunca sobre producción. Comprueba que conserva el pedido entregado y la reseña y que no reactiva sesiones anteriores. |

Si falla un paso, registra la pantalla o el mensaje con datos sensibles ocultos y detén el piloto en ese punto. Cuando todo pase, revoca las claves de prueba. Habilitar cobros o abrir otra ciudad requiere una validación separada.
