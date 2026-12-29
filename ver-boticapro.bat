@echo off
chcp 65001 >nul
title BoticaPro
cd /d "%~dp0"
if not exist "herramientas\demo.mjs" (
  echo Primero extrae el zip: clic derecho, Extraer todo. Luego abre este archivo desde la carpeta extraida.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Falta instalar Node.js 26. Se abrira la pagina para descargarlo.
  echo Cuando termines de instalarlo, vuelve a abrir este archivo.
  start "" https://nodejs.org/es/download
  pause
  exit /b 1
)
node "herramientas\demo.mjs"
pause
