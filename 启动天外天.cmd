@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 22 or newer.
  pause
  exit /b 1
)
echo Beyond Sky: http://localhost:3000
if not exist "node_modules\three\package.json" (
  call npm.cmd install --cache .npm-cache
  if errorlevel 1 exit /b 1
)
node scripts/prepare-assets.mjs
if errorlevel 1 exit /b 1
start "" http://localhost:3000
node server.mjs
pause
