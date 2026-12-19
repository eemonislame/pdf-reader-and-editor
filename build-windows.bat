@echo off
setlocal
echo ============================================
echo   Building Folio PDF Reader for Windows
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  echo Download Node.js LTS from https://nodejs.org and run this script again.
  pause
  exit /b 1
)

echo [1/3] Installing dependencies...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :fail

echo [2/3] Installing Electron packager...
call npm install --no-save --legacy-peer-deps --no-audit --no-fund electron electron-builder
if errorlevel 1 goto :fail

echo [3/3] Building Windows installer (.exe) and portable (.exe)...
call npm run dist:win
if errorlevel 1 goto :fail

echo.
echo ============================================
echo   DONE! Find your Windows installers in:
echo   release\Folio-PDF-Reader-Setup-1.0.0.exe
echo   release\Folio-PDF-Reader-Portable-1.0.0.exe
echo ============================================
explorer release
pause
exit /b 0

:fail
echo.
echo [ERROR] Build failed. Check the messages above.
pause
exit /b 1
