# Start and Stop Scripts

## Overview
Simple scripts to start and stop the Project Management App Docker container on different operating systems.

## Mac/Linux Scripts

### start.sh
- Loads environment variables from `.env` file
- Builds frontend if not already built (npm install, npm run build)
- Copies frontend build to `backend/static/`
- Creates `index.html` for client-side routing
- Starts Docker containers with `docker-compose up --build`
- App accessible at `http://localhost:8000`

**Usage:**
```bash
./scripts/start.sh
```

### stop.sh
- Stops and removes all Docker containers
- Cleans up networks

**Usage:**
```bash
./scripts/stop.sh
```

## Windows Scripts

### start.bat
- PowerShell equivalent of start.sh
- Loads `.env` file and sets environment variables
- Builds frontend if needed
- Copies frontend build to backend/static
- Starts Docker containers

**Usage:**
```cmd
scripts\start.bat
```

### stop.bat
- PowerShell equivalent of stop.sh
- Stops and removes containers

**Usage:**
```cmd
scripts\stop.bat
```

## Requirements
- Docker Desktop must be installed and running
- `.env` file with `OPENROUTER_API_KEY` at project root
- Node.js/npm for frontend build (if not already built)
- Make scripts executable on Mac/Linux: `chmod +x scripts/*.sh`

## Environment Variables
Scripts read from `.env` file and pass to Docker:
- `OPENROUTER_API_KEY`: Used by backend for AI API calls (Part 8+)

## Notes
- Scripts are idempotent: safe to run multiple times
- Frontend is only rebuilt if `.next` directory doesn't exist
- Docker daemon must be running before script execution