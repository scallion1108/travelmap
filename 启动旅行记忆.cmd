@echo off
setlocal
cd /d "%~dp0"
title TravelMap - Local preview
set "previewUrl=http://127.0.0.1:5173/memories"
node -e "fetch(process.env.previewUrl,{signal:AbortSignal.timeout(2500)}).then(async r=>{if(!r.ok || !(await r.text()).includes('TravelMap'))process.exitCode=1}).catch(()=>process.exitCode=1)"
if not errorlevel 1 (
    start "" "%previewUrl%"
    exit /b 0
)
echo TravelMap - Keep this window open while using the local site.
echo %previewUrl%
call npm.cmd run dev --workspace @travelmap/web -- --open /memories
if errorlevel 1 pause
