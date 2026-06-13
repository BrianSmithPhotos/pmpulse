@echo off
setlocal enabledelayedexpansion

echo Building and starting Project Management App...

set CLEAN_BUILD=0
set DUMMY_DATA_FLAG=0

:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--clean" (
    set CLEAN_BUILD=1
    shift
    goto parse_args
)
if /I "%~1"=="--dummydata" (
    set DUMMY_DATA_FLAG=1
    shift
    goto parse_args
)
echo Unknown option: %~1
echo Usage: scripts\start.bat [--clean] [--dummydata]
exit /b 1

:args_done
if "%CLEAN_BUILD%"=="1" (
    echo Running clean build ^(removing frontend\out and backend\static^)^...
)
REM Load environment variables from .env if it exists
if exist .env (
    for /f "tokens=*" %%a in ('type .env ^| findstr /v "^#"') do (
        set "%%a"
    )
)

if "%DUMMY_DATA_FLAG%"=="1" (
    set DUMMY_DATA=1
) else (
    if not defined DUMMY_DATA set DUMMY_DATA=0
)

if "%DUMMY_DATA%"=="1" (
    echo Dummy data seeding enabled for demo user.
)

if "%CLEAN_BUILD%"=="1" (
    if exist "frontend\out" rmdir /s /q "frontend\out"
    if exist "backend\static" rmdir /s /q "backend\static"
)

REM Build frontend if it hasn't been built
if "%CLEAN_BUILD%"=="1" (
    echo Building frontend...
    cd frontend
    call npm ci
    call npm run build
    cd ..
) else if not exist "frontend\out" (
    echo Building frontend...
    cd frontend
    call npm ci
    call npm run build
    cd ..
)

if exist "backend\static" rmdir /s /q "backend\static"
mkdir "backend\static"
xcopy "frontend\out\*" "backend\static\" /s /e /y >nul

REM Start Docker Compose
call docker-compose up --build

echo App started at http://localhost:8000
