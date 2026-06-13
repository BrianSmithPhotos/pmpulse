#!/bin/bash
set -e

echo "Building and starting Project Management App..."

CLEAN_BUILD=0
DUMMY_DATA_FLAG=0
for arg in "$@"; do
    case "$arg" in
        --clean)
            CLEAN_BUILD=1
            ;;
        --dummydata)
            DUMMY_DATA_FLAG=1
            ;;
        *)
            echo "Unknown option: $arg"
            echo "Usage: bash scripts/start.sh [--clean] [--dummydata]"
            exit 1
            ;;
    esac
done

if [ "$CLEAN_BUILD" -eq 1 ]; then
    echo "Running clean build (removing frontend/out and backend/static)..."
fi
# Load environment variables from .env if it exists
if [ -f .env ]; then
    export $(cat .env | grep -v '#' | xargs)
fi

if [ "$DUMMY_DATA_FLAG" -eq 1 ]; then
    DUMMY_DATA=1
else
    DUMMY_DATA="${DUMMY_DATA:-0}"
fi

if [ "$DUMMY_DATA" -eq 1 ]; then
    echo "Dummy data seeding enabled for demo user."
fi

export DUMMY_DATA

if [ "$CLEAN_BUILD" -eq 1 ]; then
    rm -rf frontend/out
    rm -rf backend/static
fi

# Build frontend export if it hasn't been built
if [ "$CLEAN_BUILD" -eq 1 ] || [ ! -d "frontend/out" ] || [ ! -f "backend/static/index.html" ]; then
    echo "Building frontend..."
    cd frontend
    npm ci
    npm run build
    cd ..
fi

# Copy exported frontend to backend static directory
rm -rf backend/static
mkdir -p backend/static
cp -R frontend/out/. backend/static/

# Start Docker Compose
docker-compose up --build

echo "App started at http://localhost:8000"
