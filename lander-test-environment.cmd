@echo off
rem -------------------------------------------------------------------------------------
rem Project: Lander Test Environment
rem Version: 1.2
rem Date:    2026-12-25
rem Author:  Rohin Gosling
rem Description: Refresh the test environment when build tools are present, then open locally.
rem -------------------------------------------------------------------------------------
setlocal
pushd "%~dp0" || exit /b 1
if /i "%~1"=="--check" goto check
title Lander Test Environment
where node >nul 2>&1 || goto portable
if not exist ".build\node_modules\esbuild\lib\main.js" goto portable
if not exist ".build\node_modules\three\package.json" goto portable
node tools\build\build.mjs || goto failed

:portable
if not exist "dist\lander-test-environment\index.html" goto missing
start "" "%CD%\dist\lander-test-environment\index.html" || goto failed
popd
exit /b 0

:check
node tools\build\build.mjs && node tests\check_model_viewer.cjs
set "result=%errorlevel%"
popd
exit /b %result%

:missing
echo Install Node.js and run the following commands from the project directory.
echo npm install --prefix .build --ignore-scripts three@0.187.0 esbuild@0.28.2
echo node tools\build\build.mjs
:failed
popd
pause
exit /b 1
