@echo off
setlocal
echo Stopping PRAGMA local development server (port 8787)...

set "FOUND=0"
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8787" ^| findstr "LISTENING"') do (
  set "FOUND=1"
  echo Terminating PRAGMA Wrangler process PID %%a...
  taskkill /PID %%a /T /F >nul 2>nul
)

if "%FOUND%"=="0" (
  echo No PRAGMA server was listening on port 8787.
) else (
  echo PRAGMA server stopped.
)
endlocal
