#!/bin/bash
set -e

echo "Building and starting Project Management App..."

# Load environment variables from .env if it exists
if [ -f .env ]; then
    export $(cat .env | grep -v '#' | xargs)
fi

# Build frontend if it hasn't been built
if [ ! -d "frontend/.next" ] || [ ! -d "backend/static" ]; then
    echo "Building frontend..."
    cd frontend
    npm ci
    npm run build
    cd ..
    
    # Copy built frontend to backend static directory
    mkdir -p backend/static
    cp -r frontend/.next/static/* backend/static/ 2>/dev/null || true
    cp -r frontend/public/* backend/static/ 2>/dev/null || true
    
    # Create index.html for client-side routing
    cat > backend/static/index.html << 'EOF'
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Project Management</title>
</head>
<body>
    <div id="__next"></div>
    <script src="/static/index.js"></script>
</body>
</html>
EOF
fi

# Start Docker Compose
docker-compose up --build

echo "App started at http://localhost:8000"
