@echo off
setlocal
cd /d "%~dp0"
if not exist "lupin.exe" goto missing
if not exist "data\comercios.json" goto missing
if not defined LOCALAPPDATA goto missing
set "LUPIN_BIND=127.0.0.1:3276"
set "LUPIN_LOCAL_HTTP=1"
set "LUPIN_CADDY=0"
set "LUPIN_CATALOG=data\comercios.json"
set "LUPIN_DB=%LOCALAPPDATA%\LupinExpressPiloto\privado.sqlite"
if not exist "%LOCALAPPDATA%\LupinExpressPiloto" mkdir "%LOCALAPPDATA%\LupinExpressPiloto"
title LUPIN Express - Prueba local
echo No compartas la clave que aparece en esta ventana.
echo Si el navegador no abre, visita http://127.0.0.1:3276
echo Para detener el piloto pulsa Ctrl+C.
".\lupin.exe" --prueba-local
if errorlevel 1 echo Revisa si hay otra instancia en el puerto 3276 o si falta permiso de escritura.
pause
exit /b
:missing
echo Extrae el ZIP completo antes de iniciar. Necesitas lupin.exe y la carpeta data.
pause
exit /b 1
