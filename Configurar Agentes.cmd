@echo off
setlocal
chcp 65001 >nul 2>&1
title Vertice Workspace - Configurar Agentes

set "PS_ARGS="
if /i "%~1"=="--diagnostico" set "PS_ARGS=-Diagnostico"
if /i "%~1"=="-Diagnostico" set "PS_ARGS=-Diagnostico"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\configure-agents.ps1" %PS_ARGS%
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" pause
exit /b %EXIT_CODE%
