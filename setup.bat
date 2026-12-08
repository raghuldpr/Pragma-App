@echo off
setlocal enabledelayedexpansion
echo ====================================================
echo   PRAGMA - Local Setup (Cloudflare Workers + D1)
echo ====================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 20+ LTS from https://nodejs.org/
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found on PATH.
  exit /b 1
)

echo [1/4] Installing npm dependencies...
call npm install
if errorlevel 1 (
  echo [ERROR] npm install failed.
  exit /b 1
)

echo [2/4] Checking WebAssembly module...
if not exist "wasm\pragma_core.wasm" (
  where clang >nul 2>nul
  if not errorlevel 1 (
    echo Compiling c-core to wasm\pragma_core.wasm...
    clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry -Wl,--export-dynamic -o wasm\pragma_core.wasm c-core\validation.c c-core\tasks.c c-core\statistics.c c-core\sorting.c
  ) else (
    echo [WARN] clang not found; prebuilt wasm\pragma_core.wasm is missing.
  )
) else (
  echo Prebuilt wasm\pragma_core.wasm found.
)

echo [3/4] Creating .dev.vars from .dev.vars.example if missing...
if not exist ".dev.vars" (
  if exist ".dev.vars.example" copy ".dev.vars.example" ".dev.vars" >nul
)

echo [4/4] Applying local Cloudflare D1 database migrations...
echo y | call npx wrangler d1 migrations apply pragma-db --local
if errorlevel 1 (
  echo [ERROR] Local D1 migration failed.
  exit /b 1
)

echo.
echo Setup complete! Run start.bat to launch PRAGMA locally.
endlocal
