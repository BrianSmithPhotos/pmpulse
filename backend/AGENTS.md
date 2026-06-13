# Backend - FastAPI Application

## Overview
A Python FastAPI backend serving the Project Management API and the Next.js frontend as static files. Handles API endpoints, database operations, and AI integration via OpenRouter. Runs in a Docker container with persistent SQLite database storage.

## Current Architecture (Part 3 - Frontend Integration Complete)

### Application Entry Point
- **File**: `backend/main.py`
- **Framework**: FastAPI 0.115.1
- **Server**: Uvicorn 0.31.0
- **Port**: 8000 (exposed via docker-compose)

### Current Endpoints

#### Health Check
- **Route**: `GET /api/health`
- **Purpose**: Liveness probe for Docker healthcheck
- **Response**: `{"status": "ok"}`

#### Echo (Testing)
- **Route**: `POST /api/echo`
- **Purpose**: Test endpoint for API connectivity
- **Request**: JSON object
- **Response**: Echoes back the request payload

#### Frontend Static Files
- **Route**: `/static/*`
- **Purpose**: Serves JavaScript, CSS, and other assets from Next.js build
- **Status**: Working with `/static/` mounting

#### SPA Catch-All
- **Route**: `/{full_path:path}` (any route not matching above)
- **Purpose**: Serves `index.html` for client-side routing
- **Behavior**: Returns 404 for API routes, index.html for all other paths
- **Status**: Enables Next.js client-side routing to work

### Frontend Build Integration

#### Static Files Location
- **Source**: `frontend/out/` (Next.js static export)
- **Destination**: `backend/static/`
- **Files Served**:
  - `index.html` (SPA entry point)
  - `_next/static/` (compiled JS/CSS bundles)
  - Public assets (favicons, SVGs, etc.)

#### Next.js Configuration
- **Mode**: Static export (`output: "export"`)
- **Image Optimization**: Disabled (`images.unoptimized: true`)
- **Build Output**: `frontend/out/` directory

### Dependencies (requirements.txt)
```
fastapi==0.115.1          # Web framework
uvicorn[standard]==0.31.0 # ASGI server
sqlalchemy==2.0.36        # ORM (for Part 6)
python-multipart==0.0.9   # Form data parsing
```

### Docker Setup

#### Dockerfile
- **Base Image**: `python:3.12-slim`
- **Workdir**: `/app`
- **Files Copied**:
  - `backend/requirements.txt` → `/app/requirements.txt`
  - `backend/static/*` → `/app/static/` (frontend build)
  - `backend/main.py` → `/app/main.py`
- **Volume Mount**: `/app/db` for SQLite database persistence
- **Health Check**: Curl to `/api/health` every 10s

#### docker-compose.yml
- **Build Context**: Root directory (includes frontend for build)
- **Ports**: 8000 → 8000
- **Volumes**:
  - `backend/` (Python code, read-only)
  - `db_volume` (database persistence)
- **Environment**: `OPENROUTER_API_KEY` from `.env`

### Database
- **Type**: SQLite
- **Location**: `/app/db/` (persistent volume)
- **Status**: Directory created, tables will be added in Part 6

### Environment Variables
- **OPENROUTER_API_KEY**: Loaded from `.env` file
- **Status**: Passed to container correctly

## Testing (Part 3 Validation)

### Build & Start
```bash
# Build frontend
cd frontend && npm run build

# Copy to backend
cp -r frontend/out/* backend/static/

# Build and start Docker
docker-compose up -d
```

### Test Endpoints
```bash
# Frontend
curl http://localhost:8000/
# Returns: HTML for Kanban board

# Static assets
curl http://localhost:8000/static/
# Returns: Directory listing or specific files

# API still works
curl http://localhost:8000/api/health
# Returns: {"status":"ok"}
```

### Test Kanban Functionality
```bash
# Open browser to http://localhost:8000/
# Manually verify:
# - Kanban board loads with 5 columns
# - Cards display in each column
# - Drag and drop works
# - Column rename works
# - Card edit works
# - Card delete works
# - Color scheme matches (Cyan, Orange, Salmon, Teal, Brown)
```

### Unit Tests
```bash
cd frontend && npm run test
# Result: 8/8 tests passed ✓
```

### E2E Tests
```bash
cd frontend && npm run test:e2e
# Result: 3/3 tests passed ✓
```

## Build Process

### Workflow
1. **Frontend Build**: `npm run build` in `frontend/` creates `out/` directory
2. **Copy Static**: `cp -r frontend/out/* backend/static/`
3. **Docker Build**: `docker build -t pm-app:latest .` includes static files
4. **Start**: `docker-compose up -d` mounts volumes and starts app

### Docker Layers
```
python:3.12-slim
  ↓ (pip install requirements)
  ↓ (COPY backend/static)
  ↓ (COPY backend/main.py)
  ↓ (mkdir -p /app/db)
→ pm-app:latest
```

## File Structure
```
backend/
  ├── main.py              # FastAPI app (updated for SPA routing)
  ├── requirements.txt
  ├── static/              # Next.js build output
  │   ├── index.html       # SPA entry point
  │   ├── _next/
  │   │   └── static/      # JS/CSS bundles
  │   ├── favicon.ico
  │   └── *.svg            # Public assets
  └── AGENTS.md

frontend/
  ├── out/                 # Build output (source of truth for backend/static)
  ├── src/
  ├── next.config.ts       # Updated with output: "export"
  └── package.json
```

## Next Steps (By Part)

### Part 4: Login/Logout
- Add LoginPage component to frontend
- Implement session context for auth state
- Protect Kanban board behind login form
- Add logout button

### Part 5: Database Schema
- Create SQLAlchemy models
- Implement database initialization

### Part 6: Backend API Routes
- Add CRUD routes for Kanban
- Implement user isolation
- Add tests

### Part 8: OpenRouter AI
- Create OpenRouter client
- Test AI connectivity

### Part 9: AI Chat Integration
- Add /api/chat endpoint
- Implement structured outputs

### Part 10: Chat Sidebar
- Build chat widget
- Add real-time Kanban updates