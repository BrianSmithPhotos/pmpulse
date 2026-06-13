@echo off
setlocal enabledelayedexpansion

echo Building and starting Project Management App...

REM Load environment variables from .env if it exists
if exist .env (
    for /f "tokens=*" %%a in ('type .env ^| findstr /v "^#"') do (
        set "%%a"
    )
)

REM Build frontend if it hasn't been built
if not exist "frontend\.next" (
    echo Building frontend...
    cd frontend
    call npm ci
    call npm run build
    cd ..
    
    if not exist "backend\static" mkdir backend\static
    xcopy "frontend\.next\static\*" "backend\static\" /s /y 2>nul
    xcopy "frontend\public\*" "backend\static\" /s /y 2>nul
)

REM Start Docker Compose
call docker-compose up --build

echo App started at http://localhost:8000
