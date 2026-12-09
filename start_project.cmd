@echo off
setlocal
cd /d "%~dp0"
echo Starting the project at http://localhost:3000

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js LTS, then click this file again.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js LTS, then click this file again.
  pause
  exit /b 1
)

echo Checking and installing missing project dependencies...
call npm exec --yes --package=pnpm@12.3.4 -- pnpm install --frozen-lockfile
if errorlevel 1 (
  echo Dependency installation failed. Check your internet connection and try again.
  pause
  exit /b 1
)

echo Starting Transport ERP...
call npm exec --yes --package=pnpm@12.3.4 -- pnpm dev
if errorlevel 1 (
  echo The project stopped with an error.
  pause
)

endlocal
