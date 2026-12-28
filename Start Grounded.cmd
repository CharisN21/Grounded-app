@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
echo.
echo Open http://localhost:5173 in the browser you always use for Grounded.
echo Keep this window open while you use it.
call npm run dev -- --port 5173 --strictPort
pause
