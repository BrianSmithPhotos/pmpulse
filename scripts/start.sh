#!/bin/bash
set -e

echo "Building and starting Project Management App..."

CLEAN_BUILD=0
if [ "${1:-}" = "--clean" ]; then
    CLEAN_BUILD=1
    echo "Running clean build (removing frontend/out and backend/static)..."
fi

# Load environment variables from .env if it exists
if [ -f .env ]; then
    export $(cat .env | grep -v '#' | xargs)
fi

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
