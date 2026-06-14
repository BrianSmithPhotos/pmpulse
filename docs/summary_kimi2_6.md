# Project Summary

This is a **full-stack Project Management MVP** with a Kanban board and an AI-powered chat assistant.

## Core Purpose
Provide a simple, locally-runnable project management tool where users can manage tasks on a Kanban board—and talk to an AI assistant that can actually manipulate the board (create, edit, move, or delete cards) via natural language commands.

## Architecture

### Backend (`/backend`) — FastAPI + SQLAlchemy + SQLite
- Serves a REST API for board operations, chat/conversations, and AI interactions
- Persists users, Kanban columns/cards, and chat history in SQLite
- Integrates with OpenRouter to call LLMs (e.g., GPT models)
- Uses structured JSON outputs from the AI so the assistant can return both a human-friendly reply and a machine-friendly list of board updates (`create_card`, `edit_card`, `delete_card`, `move_card`, `rename_column`)
- Includes retry/repair logic if the AI returns malformed JSON
- Seeds demo data on startup if `DUMMY_DATA` is enabled

### Frontend (`/frontend`) — Next.js + React + TypeScript
- Login page (simple MVP credentials: `user` / `password`)
- Kanban board with drag-and-drop columns: **Backlog → To Do → In Progress → Review → Done**
- Chat sidebar for conversing with the AI assistant
- Static files are served by the FastAPI backend in production

## Key AI Behavior
When a user types something like *"Add a card called 'Fix login bug' to In Progress"*, the backend:
1. Sends the current board state + conversation history to an LLM via OpenRouter
2. Receives structured JSON with `user_response` (what to say back) and `kanban_updates` (what to change)
3. Validates and applies those updates to the database
4. Returns the results so the UI updates immediately

## Operations
- Runs in a single Docker container via `docker-compose`
- Starts with `bash scripts/start.sh` (supports `--clean` and `--dummydata` flags)
- Accessible at `http://localhost:8000`

## Origin
This work began as a learning project (Ed Donner's AI Coder course, Week 1 Project) and was extended into a complete, containerized full-stack application.
