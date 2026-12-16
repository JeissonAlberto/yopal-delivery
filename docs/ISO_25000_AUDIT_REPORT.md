# Revisión interna de calidad de Lupin Expres

Este documento no es una certificación ni acredita cumplimiento completo de ISO/IEC 25010. Los resultados de laboratorio históricos no validan la seguridad en producción, la interoperabilidad bancaria, la entrega real ni el rendimiento bajo carga comercial.

## Qué verificar antes de publicar

- Permisos por rol, pedido y comercio, tanto en la API como en el seguimiento.
- Cotización única, operaciones idempotentes y conciliación de cobros con el proveedor antes de activar pagos reales.
- Copia consistente y restauración probada de la base que usa el piloto.
- Flujo completo en Windows y Android, reconexión con señal intermitente y recuperación sin pedidos duplicados.
- Cobertura y despacho medidos por ciudad, con un registro de resultados, fecha, entorno y versión.
