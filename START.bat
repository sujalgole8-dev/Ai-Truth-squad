@echo off
echo.
echo  ╔══════════════════════════════════════════╗
echo  ║      VeritasAI - Starting Server...      ║
echo  ╚══════════════════════════════════════════╝
echo.

cd /d "%~dp0"

:: Check if node_modules exists
if not exist node_modules (
    echo  Installing dependencies...
    npm install
    echo.
)

echo  Starting VeritasAI backend...
echo  Open your browser at: http://localhost:3000
echo.
node server.js

pause
