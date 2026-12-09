@echo off
title BlockTicket Local Server
cd /d "%~dp0"
echo ========================================================
echo   BlockTicket: Fair Anti-Scalping Concert Ticketing
echo   Serving at: http://localhost:3000
echo ========================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File .\server.ps1
pause
