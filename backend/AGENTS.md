# Backend - FastAPI Application

## Overview
A Python FastAPI backend serving the Project Management API. Handles static file serving, API endpoints, database operations, and AI integration via OpenRouter. Runs in a Docker container with persistent SQLite database storage.

## Current Architecture (Part 2 - Scaffolding Complete)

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

#### Static File Serving
- **Route**: `/` and `/static/*`
- **Purpose**: Serves frontend build files
- **Status**: Configured but frontend not yet integrated (will be done in Part 3)

### Dependencies (requirements.txt)
```
fastapi==0.115.1          # Web framework
uvicorn[standard]==0.31.0 # ASGI server
sqlalchemy==2.0.36        # ORM (for Part 6)
python-multipart==0.0.9   # Form data parsing
```

### Docker Setup

#### Dockerfile
- **Base Image**: `python:3.12-slim` (lightweight, latest Python 3)
- **Workdir**: `/app`
- **Volume Mount**: `/app/db` for SQLite database persistence
- **Health Check**: Curl to `/api/health` every 10s

#### docker-compose.yml
- **Service Name**: `app`
- **Build Context**: Root directory (to include frontend for Part 3)
- **Ports**: 8000 → 8000 (localhost:8000 accesses backend)
- **Volumes**:
  - `backend/` mounted read-only (Python code)
  - `db_volume` for database persistence
- **Environment**: `OPENROUTER_API_KEY` loaded from `.env` file

#### Start/Stop Scripts
- **start.sh** (Mac/Linux): Uses docker-compose to build and run
- **start.bat** (Windows): PowerShell equivalent
- **stop.sh** (Mac/Linux): Gracefully stops and removes containers
- **stop.bat** (Windows): PowerShell equivalent

### Database
- **Type**: SQLite
- **Location**: `/app/db/` (persistent volume)
- **Status**: Directory created, tables will be added in Part 6
- **ORM**: SQLAlchemy 2.0 (installed, not yet configured)

### Environment Variables
- **OPENROUTER_API_KEY**: Loaded from `.env` file in project root
- **Status**: Verified working in Part 2 testing

## Testing (Part 2 Validation)

### Manual Endpoint Tests
```bash
# Start the app
docker-compose up -d

# Health check
curl http://localhost:8000/api/health
# Response: {"status":"ok"}

# Echo test
curl -X POST http://localhost:8000/api/echo \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
# Response: {"test":true}

# Stop the app
docker-compose down
```

### Volume Persistence Verification
```bash
docker-compose exec app ls -la /app/db
# Verify /app/db exists and is accessible
```

### Environment Variable Check
```bash
docker-compose exec app env | grep OPENROUTER
# Verify OPENROUTER_API_KEY is set
```

## Next Steps (By Part)

### Part 3: Frontend Integration
- Build Next.js frontend to static files
- Copy frontend build to `backend/static/`
- Update FastAPI to properly serve index.html for SPA routing

### Part 5: Database Schema
- Create SQLAlchemy models for:
  - Users
  - Kanban columns and cards
  - Conversations and messages
- Implement database initialization on startup

### Part 6: Backend API Routes
- `GET /api/kanban` - Retrieve user's board
- `POST /api/kanban/columns/{columnId}/cards` - Create card
- `PATCH /api/kanban/cards/{cardId}` - Edit card
- `DELETE /api/kanban/cards/{cardId}` - Delete card
- `PATCH /api/kanban/columns/{columnId}` - Rename column
- `PATCH /api/kanban/cards/{cardId}/move` - Move card

### Part 8: OpenRouter Integration
- Create `backend/openrouter.py` client
- Test `POST /api/ai/test` with "2+2" query
- Verify API key and connectivity

### Part 9: AI with Structured Outputs
- Implement `POST /api/chat` endpoint
- Accept user message and Kanban context
- Return AI response with optional Kanban updates (structured outputs)
- Store conversation history

### Part 10: Chat Sidebar & Real-Time Updates
- Already have backend ready for chat integration
- Frontend will handle UI and real-time updates via API calls

## Key Files
- `backend/main.py` - FastAPI app definition
- `backend/requirements.txt` - Python dependencies
- `Dockerfile` - Container image definition
- `docker-compose.yml` - Multi-container orchestration
- `scripts/start.sh`, `scripts/start.bat` - Container startup
- `scripts/stop.sh`, `scripts/stop.bat` - Container shutdown