# Pruebas y criterios para el piloto 0.8.1

La referencia a una norma indica el criterio que orienta el trabajo. No existe certificación, evaluación formal de conformidad ni resultado medido con usuarios reales. La prueba histórica `test_iso_25000_compliance.js` de la raíz evalúa aspectos técnicos del simulador Node. No valida la facilidad de uso de esta APK ni acredita a la organización.

| Referencia | Criterio para LUPIN | Evidencia y trabajo pendiente |
|---|---|---|
| [ISO 9241-11:2018](https://www.iso.org/standard/63500.html) | Eficacia, eficiencia y satisfacción en contexto | Medir las tareas que siguen con participantes por perfil. Un navegador automatizado no mide satisfacción. |
| [ISO 9241-210:2019](https://www.iso.org/standard/77520.html) | Diseño centrado en las personas | Se separaron tareas por rol. Faltan observación de usuarios, entrevistas y otra iteración después de las pruebas. |
| [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html) | Calidad del producto, interacción, fiabilidad y seguridad | Pruebas de recorridos, concurrencia, saldos, límites y recuperación tras reinicio. Faltan carga sostenida y dispositivos físicos. |
| [ISO/IEC 27001:2022](https://www.iso.org/standard/27001) | Gestión de riesgos de información | Existen controles de aplicación. Faltan alcance organizacional, responsables, evaluación de riesgos, plan de tratamiento, evidencias y auditorías del sistema de gestión. |

## Ensayo con personas

Invita a participantes de las cuatro ciudades. Incluye personas con poca experiencia digital, lectores de pantalla y distintos tamaños de letra. Usa solo alias y datos ficticios. Antes de cronometrar comprueba acceso y conectividad. Mide el alta inicial por separado para no ocultar la dificultad de introducir los ocho números de la invitación. El observador lee la tarea sin indicar dónde pulsar.

| Perfil | Tarea | Criterio de éxito | Meta inicial propuesta |
|---|---|---|---|
| Cliente | Pedir un café de prueba en su ciudad | Ver total y envío antes de confirmar, terminar con un solo pedido | 90 s |
| Repartidor | Aceptar, recoger y confirmar con PIN | Completar el pedido correcto, sin revelar el PIN a terceros | 60 s de interacción sin desplazamientos |
| Comercio | Vender dos cafés y un pan, recibir $10.000 y anular | Cambio $2.500 y reposición exacta del inventario | 90 s |
| Comercio | Tramitar un domicilio | Pasar un pedido de nuevo a listo sin cobrarlo por segunda vez | 45 s sin preparación |
| Administración | Preparar tienda de ensayo, crear perfiles y rotar una clave | Identificar los roles, aislar ciudad y comprobar el rechazo de la clave anterior | 4 min |

Registra por intento ciudad, rol, dispositivo, tarea, éxito sin ayuda, segundos, errores, ayudas, facilidad de 1 a 5 y obstáculo principal. No grabes claves ni PIN. Calcula la proporción de éxitos sin ayuda, la mediana de tiempo entre éxitos y la mediana de facilidad por tarea. Como meta propia propone 90 % de éxito, facilidad de al menos 4/5 y cero exposiciones de datos o duplicados. No son umbrales ISO. Investiga los abandonos y vuelve a medir tras cada cambio. Para afirmar superioridad compara en condiciones y tareas equivalentes.

## Controles reproducibles

Desde `lupin-vps` usa Rust estable, compilador C, Python 3 y un entorno aislado. Para la prueba opcional de interfaz instala Playwright y su Chromium o indica el ejecutable mediante `CHROMIUM`.

```bash
cargo fmt --check
cargo test --release --locked
cargo clippy --release --all-targets --locked -- -D warnings
cargo build --release --locked
python3 tests/e2e.py target/release/lupin
python3 tests/pos_ui.py target/release/lupin
python3 tests/journey_ui.py target/release/lupin
python3 tests/local.py target/release/lupin
python3 tests/desktop.py target/release/lupin
python3 tests/desktop_ui.py target/release/lupin
```

- [Escritorio](tests/desktop.py) y [recorrido del PC](tests/desktop_ui.py). Puerto privado, inicio de un solo uso, formularios de sesión, cuatro perfiles, compra hasta reseña, reinicio y recuperación de datos con rechazo de copias dañadas. El ejecutable de Windows se comprueba por consola con apertura automática del navegador desactivada. Verificar también la apertura del navegador predeterminado en el PC de destino.
- [Prueba de VPS](../.github/workflows/vps.yml). Docker en x86 y ARM, acceso local por Caddy, exclusión de las rutas del escritorio, respaldo, recuperación sin sesiones, cancelación y rechazo de un archivo ajeno con hash correcto. Comprobar DNS, TLS público y horario de copias en el VPS elegido.

- [Prueba local](tests/local.py). Arranque en 127.0.0.1 con clave temporal, cuatro ciudades y catálogo desactivado. Detén otras pruebas del puerto 3276 antes de ejecutarla.
- [Recorrido por ciudad](tests/journey_ui.py). Alta de tres accesos, sesiones independientes, precio con envío, privacidad de dirección, PIN, reseñas y moderación en las cuatro ciudades.
- [Pruebas de operación](tests/e2e.py). Controles por perfil y tienda, CSRF, claves revocadas, sesión, límites por IP, reclamo simultáneo de repartos, PIN limitado, evaluación tras entrega, moderación, inventario y competencia entre venta de mostrador y domicilio. Se comprueba que un reintento no descuente dos veces y que una anulación no reponga dos veces.
- [Prueba de navegador](tests/pos_ui.py). Acceso, directorio paginado, alta de tienda ficticia, búsqueda sin tildes, escape de nombres, cambio, recibo, ensayo de exportación local y anulación, apertura y cierre de turnos con cuadre y diferencia. Comprueba anchos de 320, 360, 768 y 1280 px en la caja.
- [Recorrido en emulador Android](tests/phones.py). En un emulador nuevo de pruebas, con `android/out/LUPIN_Express.apk`, ejecuta `python3 tests/phones.py`. Esta prueba modifica la pantalla y desactiva los datos y el Wi-Fi del emulador. Comprueba los dos modos en la misma instalación, su persistencia al reiniciar, prácticas separadas, directorio, invitación con un campo, compra, estrellas, reparto, reinicio de proceso y PIN de ejemplo. Es independiente de los ensayos del servidor. No certifica la conexión en un dispositivo físico.
- [Autorización de reparto](src/profiles.rs). Verificar solicitudes repetidas, decisiones antiguas, permisos de administrador, aislamiento por ciudad, bloqueo de entregas propias, cambio de modo y revocación. En el panel se comprueba el acceso antes y después de aprobar la solicitud. Las pruebas de API no sustituyen un ensayo conectado con un dispositivo físico.
- [Acceso móvil](src/mobile.rs). Pruebas de invitación de un solo uso, perfil, revocación y caducidad. [Panel y API](tests/journey_ui.py) comprueba dos activaciones simultáneas, lectura de cuenta y cierre de sesión.
- [Android](android/build.sh). Compilación, firma, permisos y alineación. La [guía de accesibilidad de Android](https://developer.android.com/guide/topics/ui/accessibility/views/apps-views) orienta los objetivos táctiles. Validar TalkBack, giro de pantalla, escalado de texto, teclado, pérdida de conexión y proceso terminado en dispositivos físicos.
- [Seguridad de sesión](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). En VPS comprobar HTTPS, cookies seguras, rechazo de formularios de otro origen, rotación y revocación. Confirmar aislamiento del puerto de aplicación, custodia de claves, restauración con copias cifradas e incidentes. El modo local usa HTTP solo en la misma máquina.

## Antes de abrir al público

No uses clientes reales hasta definir tratamiento y borrado de datos, permisos, autenticación reforzada de administración, custodia de claves de firma de la APK, monitoreo, recuperación y respuesta a incidentes. El piloto usa una conexión SQLite compartida y un único VPS. Mide capacidad, latencia y errores con carga representativa. No hay alta disponibilidad, mensajería en segundo plano ni garantía de atención sin conexión. Los comentarios requieren supervisión y los comprobantes del piloto carecen de validez fiscal.
