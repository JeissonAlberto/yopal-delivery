# Despliegue de Lupin Expres

El despliegue público no está habilitado. Usa un entorno aislado, datos de prueba y ningún cobro. Consulta el [README](../README.md) para el alcance del piloto.

## Antes de habilitar un despliegue público

1. Identidades por rol y comercio, con acceso al seguimiento limitado a los participantes del pedido.
2. Secretos únicos por entorno, administración privada y HTTPS.
3. Volumen persistente para SQLite, copia consistente fuera del servidor y restauración probada.
4. Pedido completo y reconexión verificados en Windows y Android reales.
5. Conciliación del proveedor antes de habilitar cobros reales y validación local de cobertura, precios y tiempos.

PostgreSQL/PostGIS y Redis son opciones futuras, no requisitos del piloto SQLite.
