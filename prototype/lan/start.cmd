@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Can cai Node.js 22 LTS de chay lab. & pause & exit /b 1)
if "%~1"=="" (node server.mjs) else (node server.mjs --host "%~1")
pause
