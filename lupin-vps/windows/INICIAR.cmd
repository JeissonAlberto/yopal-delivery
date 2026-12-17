@echo off
setlocal
cd /d "%~dp0"
if not exist ".\LUPIN.exe" (
  echo Extrae todos los archivos del ZIP antes de abrir LUPIN.
  pause
  exit /b 1
)
".\LUPIN.exe" --escritorio
set "resultado=%errorlevel%"
if not "%resultado%"=="0" pause
exit /b %resultado%
