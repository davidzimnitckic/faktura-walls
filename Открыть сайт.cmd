@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Для запуска нужен Node.js 24.
  pause
  exit /b 1
)
if not exist "node_modules\express" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "dist\server\ssr.js" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
node server/open-local.mjs
if errorlevel 1 goto failed
exit /b 0

:failed
echo Не удалось запустить сайт. Подробности выше.
pause
exit /b 1

