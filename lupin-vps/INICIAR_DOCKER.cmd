@echo off
setlocal
cd /d "%~dp0"
docker info >nul 2>nul
if errorlevel 1 goto need
docker compose -f compose.local.yaml up --build -d --wait
if errorlevel 1 goto fail
echo.
echo Copia la clave privada de administrador y pegala en el panel.
docker compose -f compose.local.yaml exec -T prueba cat /tmp/clave
if errorlevel 1 goto fail
echo.
start "" "http://127.0.0.1:3276/"
echo Selecciona una ciudad, Primer ensayo y Crear equipo de prueba.
echo Para detener el piloto usa DETENER_DOCKER.cmd. Cierra esta ventana para ocultar la clave.
pause
exit /b
:need
echo Abre Docker Desktop con contenedores Linux y Compose v2 y vuelve a intentarlo.
pause
exit /b 1
:fail
echo Comprueba Docker, Internet, espacio de disco y que 3276 este libre.
pause
exit /b 1
