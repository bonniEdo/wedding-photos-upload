@echo off
cd /d "%~dp0"
node backend\wedding.js
if errorlevel 1 pause
