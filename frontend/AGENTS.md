# Frontend - Existing Kanban Board MVP

## Overview
A fully functional client-side Kanban board demo built with Next.js 16, React 19, and TypeScript. The board supports drag-and-drop card movement, column renaming, card editing, and card deletion. All state is managed in React and persists for the duration of the session.

## Core Architecture

### Entry Point
- **Route**: `/` (home page)
- **Component**: `src/app/page.tsx` 
  - Dynamically imports `KanbanBoard` with SSR disabled
  - Renders the main Kanban board as a client component

### Main Components

#### KanbanBoard.tsx
- **Purpose**: Root component managing all Kanban state and interactions
- **Features**:
  - Initializes with `INITIAL_COLUMNS` from the kanban library
  - Manages local state for columns, cards, and drafts
  - Implements drag-and-drop using `@dnd-kit` library
  - Supports card creation, editing, deletion, and column renaming
  - Renders `SortableCard` components for each card in draggable columns
  - Includes visual feedback for drag state (opacity changes, drag overlay)
- **Key Functions**:
  - `handleDragStart/Move/Over/End`: Drag-and-drop state management
  - `handleAddCard`: Creates new cards with auto-incrementing IDs
  - `handleDeleteCard`: Removes cards from columns
  - `handleEditCard`: Updates card title and details
  - `handleRenameColumn`: Renames column headers

#### Drag-and-Drop Icons
- **DragGripIcon**: Visual indicator for draggable cards
- **DeleteIcon**: Button icon for card deletion

### Data Model

#### kanban.ts Library
Provides the core data structures and utility functions:

**Types**:
- `Card`: `{ id, title, details }`
- `Column`: `{ id, name, cards[] }`

**Constants**:
- `INITIAL_COLUMNS`: Pre-populated with 5 columns (Backlog, To Do, In Progress, Review, Done) and 10 sample cards

**Utility Functions**:
- `renameColumn()`: Updates column name
- `addCardToColumn()`: Adds a card to specified column
- `deleteCardFromColumn()`: Removes a card from column
- `findCardLocation()`: Locates a card by ID (returns columnId and index)
- `moveCard()`: Moves a card between columns with index control
- `getNextCardNumber()`: Generates next sequential card ID

### Styling
- **CSS**: `src/app/globals.css`
- **Color Scheme**: Matches project spec (Cyan accent, Orange primary, Salmon secondary, Dark Teal headings, Brown text)
- **Layout**: Responsive flexbox-based Kanban board layout
- **Interactions**: Hover states, focus states, drag overlay, opacity feedback

## Testing

### Unit Tests
- **Kanban Library**: `src/lib/kanban.test.ts`
  - Tests all utility functions (renameColumn, addCard, deleteCard, moveCard, etc.)
- **KanbanBoard Component**: `src/components/KanbanBoard.test.tsx`
  - Tests component rendering, state updates, and user interactions

### E2E Tests
- **Playwright**: `tests/e2e/kanban.spec.ts`
  - Full user flows: drag cards, rename columns, edit cards, delete cards

### Test Execution
- `npm run test`: Run unit tests with coverage
- `npm run test:watch`: Run tests in watch mode
- `npm run test:e2e`: Run Playwright end-to-end tests

## Dependencies

### Production
- `next@16.2.9`: React framework with SSR and optimization
- `react@19.2.4` & `react-dom@19.2.4`: UI library
- `@dnd-kit/*`: Drag-and-drop library (core, sortable, utilities)

### Development
- `typescript@5`: Type safety
- `vitest@4.1.8` + `@vitest/coverage-v8`: Unit testing with coverage
- `@playwright/test@1.60.0`: E2E testing
- `@testing-library/*`: React component testing utilities
- `eslint@9`: Code linting

## Known Limitations (for MVP)
- **Client-only state**: No backend persistence; state resets on page refresh
- **No authentication**: Board is immediately visible on page load
- **No multi-user**: Single board for single session
- **No AI integration**: Board updates are manual only

## Next Steps (Backend Integration)
Parts 2-10 of the plan will add:
1. Docker infrastructure + FastAPI backend
2. Static build and frontend serving
3. Login/logout flow
4. Database schema and persistence layer
5. Backend API for Kanban operations
6. AI integration via OpenRouter
7. Structured AI outputs for automated Kanban updates
8. Beautiful sidebar chat widget with real-time board updates
