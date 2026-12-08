@echo off
setlocal
echo ====================================================
echo   PRAGMA - Starting Local Development Server
echo ====================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Run setup.bat first.
  exit /b 1
)

if not exist "node_modules" (
  echo [ERROR] node_modules not found. Please run setup.bat first.
  exit /b 1
)

if not exist "wasm\pragma_core.wasm" (
  where clang >nul 2>nul
  if not errorlevel 1 (
    echo Building wasm\pragma_core.wasm...
    clang --target=wasm32 -O2 -nostdlib -Wl,--no-entry -Wl,--export-dynamic -o wasm\pragma_core.wasm c-core\validation.c c-core\tasks.c c-core\statistics.c c-core\sorting.c
  ) else (
    echo [ERROR] wasm\pragma_core.wasm is missing and clang is not installed.
    exit /b 1
  )
)

echo Starting PRAGMA at http://localhost:8787
echo Press Ctrl+C or run stop.bat to stop the server.
echo.
call npx wrangler dev --local --port 8787
endlocal
