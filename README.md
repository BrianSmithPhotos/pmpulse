# Project Management MVP

This repository contains a local Project Management MVP with a Kanban board and an AI chat assistant that can create, edit, and move cards.

This work is based on Ed Donner's AI Coder course, Week 1 Project, and has been extended into a full-stack app with a FastAPI backend, Next.js frontend, SQLite persistence, Docker packaging, and OpenRouter integration.

## What It Includes

- Simple sign-in flow (MVP credentials: `user` / `password`)
- One Kanban board per user with fixed columns that can be renamed
- Card create/edit/delete/move with drag-and-drop
- AI chat sidebar that can apply structured board updates
- SQLite database for users, columns, cards, and chat history
- Single-container local runtime with Docker

## Tech Stack

- Frontend: Next.js + React + TypeScript
- Backend: FastAPI + SQLAlchemy
- Database: SQLite
- AI provider: OpenRouter
- Packaging/runtime: Docker + docker-compose

## Quick Start

1. Create `.env` in the project root:

```bash
OPENROUTER_API_KEY="sk-or-..."
# Optional model override:
# OPENROUTER_MODEL="openai/gpt-4.1-mini"
```

2. Start the app:

```bash
bash scripts/start.sh
```

3. Open `http://localhost:8000` and sign in with:

- Username: `user`
- Password: `password`

## Useful Startup Options

- `--clean`: rebuild frontend artifacts from scratch
- `--dummydata`: seed demo cards (if board is empty)

Example:

```bash
bash scripts/start.sh --clean --dummydata
```

## Stop

```bash
bash scripts/stop.sh
```

## Docs

- Project plan: `docs/PLAN.md`
- Database notes: `docs/DATABASE.md`
- Full beginner walkthrough: `docs/TUTORIAL.md`
