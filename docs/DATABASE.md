# Database Schema (Part 5)

## Scope
- Database: SQLite
- Primary goal: support current MVP and future multi-user growth
- MVP constraint: one Kanban board per user
- Current login is hardcoded (`user` / `password`), but persisted data is user-scoped

## Design Notes
- IDs are `TEXT` (UUID-friendly).
- A separate `boards` table is intentionally omitted for MVP simplicity.
- "One board per user" is represented by one fixed set of columns per user (`backlog`, `todo`, `doing`, `review`, `done`).
- Conversation history is modeled separately to support AI chat and structured outputs.

## Entity Relationship Diagram
```text
users (1) ---- (N) kanban_columns (1) ---- (N) kanban_cards
  |
  +---- (N) conversations (1) ---- (N) conversation_messages
```

## Tables

### `users`
```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### `kanban_columns`
```sql
CREATE TABLE kanban_columns (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  column_key TEXT NOT NULL,     -- backlog|todo|doing|review|done
  column_name TEXT NOT NULL,
  column_order INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (user_id, column_key),
  UNIQUE (user_id, column_order),
  CHECK (column_order >= 0)
);
```

### `kanban_cards`
```sql
CREATE TABLE kanban_cards (
  id TEXT PRIMARY KEY,
  column_id TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  card_order INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (column_id) REFERENCES kanban_columns(id) ON DELETE CASCADE,
  CHECK (card_order >= 0)
);
```

### `conversations`
```sql
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  ai_model TEXT NOT NULL,       -- example: openai/gpt-oss-120b:free
  tokens_used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CHECK (tokens_used >= 0)
);
```

### `conversation_messages`
```sql
CREATE TABLE conversation_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL,           -- user | assistant | system
  content TEXT NOT NULL,
  structured_output TEXT,       -- JSON string when AI returns structured updates
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CHECK (role IN ('user', 'assistant', 'system')),
  CHECK (structured_output IS NULL OR json_valid(structured_output))
);
```

## Indexes
```sql
CREATE INDEX idx_kanban_columns_user_order
  ON kanban_columns(user_id, column_order);

CREATE INDEX idx_kanban_cards_column_order
  ON kanban_cards(column_id, card_order);

CREATE INDEX idx_conversations_user_updated
  ON conversations(user_id, updated_at DESC);

CREATE INDEX idx_messages_conversation_created
  ON conversation_messages(conversation_id, created_at);
```

## Constraints Summary
- PK: all `id` columns.
- FK cascade deletes:
  - deleting a user deletes their columns, conversations, and all descendant rows.
  - deleting a column deletes its cards.
  - deleting a conversation deletes its messages.
- Uniqueness:
  - `users.username`
  - `kanban_columns(user_id, column_key)`
  - `kanban_columns(user_id, column_order)`
- Validation:
  - non-negative `column_order`, `card_order`, `tokens_used`
  - constrained `role`
  - optional JSON validity for `structured_output`

## Sample Queries

### 1) Create/find the MVP user
```sql
INSERT INTO users (id, username)
VALUES (:user_id, :username)
ON CONFLICT(username) DO NOTHING;

SELECT id, username, created_at
FROM users
WHERE username = :username;
```

### 2) Seed fixed columns for a user
```sql
INSERT INTO kanban_columns (id, user_id, column_key, column_name, column_order)
VALUES
  (:id_backlog, :user_id, 'backlog', 'Backlog', 0),
  (:id_todo,    :user_id, 'todo',    'To Do',   1),
  (:id_doing,   :user_id, 'doing',   'In Progress', 2),
  (:id_review,  :user_id, 'review',  'Review',  3),
  (:id_done,    :user_id, 'done',    'Done',    4)
ON CONFLICT(user_id, column_key) DO NOTHING;
```

### 3) Load full board for one user
```sql
SELECT
  c.id AS column_id,
  c.column_key,
  c.column_name,
  c.column_order,
  k.id AS card_id,
  k.title,
  k.details,
  k.card_order
FROM kanban_columns c
LEFT JOIN kanban_cards k ON k.column_id = c.id
WHERE c.user_id = :user_id
ORDER BY c.column_order, k.card_order;
```

### 4) Rename a column
```sql
UPDATE kanban_columns
SET column_name = :new_name,
    updated_at = CURRENT_TIMESTAMP
WHERE user_id = :user_id
  AND column_key = :column_key;
```

### 5) Move a card to another column/index (transactional pattern)
```sql
BEGIN;

UPDATE kanban_cards
SET column_id = :to_column_id,
    card_order = :to_index,
    updated_at = CURRENT_TIMESTAMP
WHERE id = :card_id;

COMMIT;
```

### 6) Create conversation and append messages
```sql
INSERT INTO conversations (id, user_id, ai_model)
VALUES (:conversation_id, :user_id, 'openai/gpt-oss-120b:free');

INSERT INTO conversation_messages (id, conversation_id, role, content, structured_output)
VALUES (:msg_id, :conversation_id, :role, :content, :structured_output_json_or_null);
```

## Approval Checklist
- Supports MVP Kanban operations with user isolation.
- Supports future multi-user usage.
- Supports AI history and structured outputs.
- Ready for SQLAlchemy models and migration/bootstrap logic in Part 6.
