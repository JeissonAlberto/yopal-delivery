# Lupin Expres

Plataforma de domicilios y mandados de proximidad. **Estado: piloto privado, sin cobros ni datos reales.** Yopal es el mercado de prueba; Arauca, Saravena y Puerto Carreño requieren validar operación y cobertura por separado.

## Empezar

Sigue la [guía de piloto privado](docs/PILOTO_PRIVADO.md) para configurar SQLite, usuarios de prueba, rutas de respaldo y cobertura sin activar cobros.

## Portales del piloto

- [Cliente](http://localhost:3000/client/)
- [Comercio](http://localhost:3000/merchant/)
- [Repartidor](http://localhost:3000/driver/)
- [Administración](http://localhost:3000/admin/)

Los enlaces apuntan a la máquina de pruebas, no a un servicio público. El backend utiliza SQLite. No expongas los portales, no uses credenciales de demostración ni conectes una pasarela real durante la prueba.

## Referencias

- [Manual de usuario](docs/USER_MANUAL.md)
- [Arquitectura de referencia](docs/ARCHITECTURE.md)
- [API de referencia](docs/API_REFERENCE.md)
- [Hipótesis comerciales para Yopal](docs/BUSINESS_MODEL_YOPAL.md)
- [Criterios de calidad antes de publicar](docs/ISO_25000_AUDIT_REPORT.md)

La aprobación del piloto requiere validar el pedido completo, el aislamiento de roles y comercios, el respaldo con restauración y una prueba en Android real. Una compilación o una simulación no reemplaza estas pruebas.
