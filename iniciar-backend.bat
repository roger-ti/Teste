@echo off
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao esta instalado.
  echo Instale em: https://nodejs.org
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm nao foi encontrado. Reinstale o Node.js marcando a opcao npm.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias...
  npm install
)

echo Iniciando backend em http://localhost:3000
npm run dev
pause
