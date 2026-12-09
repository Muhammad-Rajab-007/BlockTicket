@echo off
title ChainPass Web3 Local Server
cd /d "%~dp0"
echo ========================================================
echo   ChainPass: Anti-Scalping Concert Ticketing System
echo   Serving at: http://localhost:3000
echo ========================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File .\server.ps1
pause
