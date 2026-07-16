@echo off
cd /d %~dp0
start "Portfolio board server" cmd /k node portfolio-server.mjs
timeout /t 2 >nul
start "" http://localhost:4300
