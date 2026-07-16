@echo off
cd /d %~dp0
set PORT={{PORT}}
start "Planning board server" cmd /k node server.mjs %PORT%
timeout /t 2 >nul
start "" http://localhost:%PORT%
