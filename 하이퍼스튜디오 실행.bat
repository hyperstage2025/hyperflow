@echo off
cd /d "%~dp0"
title HyperStudio
node "%~dp0src\server.js"
if errorlevel 1 pause