@echo off
cd /d "%~dp0"
title Forma Live Canvas

echo ==========================================
echo   Forma Live Canvas - keep this window open
echo ==========================================
echo.

rem If the dev server is already running, just open the browser.
netstat -ano | findstr /C:"127.0.0.1:5173" | findstr /C:"LISTENING" >nul
if not errorlevel 1 (
  echo Service already running on port 5173.
  echo Opening browser...
  start "" http://127.0.0.1:5173
  timeout /t 5 /nobreak >nul
  exit /b
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 22.12 or newer.
  pause
  exit /b
)

rem Install dependencies on first run (node_modules missing).
if not exist "node_modules" (
  echo First run: installing dependencies with npm ci...
  npm ci
  if errorlevel 1 (
    echo [ERROR] npm ci failed. Check your network and retry.
    pause
    exit /b
  )
)

echo Starting Forma dev server...
echo Browser will open automatically in 3 seconds.
echo Press Ctrl+C in this window to stop the service.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:5173"

npm run dev

echo.
echo Service stopped.
pause
