@echo off
title BlockTicket - Prepare LMS Code ZIP
cd /d "%~dp0"
echo ============================================================
echo   BlockTicket: Creating Clean Source Code ZIP for LMS
echo   (Excludes node_modules, cache, and artifacts)
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path 'contracts','frontend','scripts','test','.gitignore','hardhat.config.js','package.json','package-lock.json','requirements.txt','README.md','REPORT.md','run_server.bat','server.ps1' -DestinationPath 'BlockTicket-Code.zip' -Force"
if exist BlockTicket-Code.zip (
    echo [OK] Created BlockTicket-Code.zip successfully!
    for %%I in (BlockTicket-Code.zip) do echo File Size: %%~zI bytes
) else (
    echo [ERROR] Could not create BlockTicket-Code.zip.
)
echo.
echo Next steps for GitHub ^& LMS:
echo 1. Open https://github.com/FatimaRana77?tab=repositories
echo 2. Create a Public repository named: BlockTicket
echo 3. Click "uploading an existing file" and upload:
echo    contracts, frontend, scripts, test, .gitignore,
echo    hardhat.config.js, package.json, package-lock.json, requirements.txt,
echo    README.md, REPORT.md, run_server.bat, server.ps1
echo    (Do NOT upload node_modules, cache, artifacts, or the .zip)
echo 4. Copy the repo link into REPORT.md and submit on LMS.
echo.
pause
