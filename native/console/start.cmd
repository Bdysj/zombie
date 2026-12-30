@echo off
setlocal
pushd "%~dp0" || exit /b 1
chcp 65001 >nul
"%~dp0node.exe" "%~dp0server.mjs" --open
if errorlevel 1 pause
popd