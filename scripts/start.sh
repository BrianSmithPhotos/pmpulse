#!/bin/bash
set -e

echo "Building and starting Project Management App..."

# Load environment variables from .env if it exists
if [ -f .env ]; then
    export $(cat .env | grep -v '#' | xargs)
fi

# Build frontend export if it hasn't been built
if [ ! -d "frontend/out" ] || [ ! -f "backend/static/index.html" ]; then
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
