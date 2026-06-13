# AI Structured Output Schema (Part 9)

## Purpose
`POST /api/chat` requires AI responses in strict JSON so backend logic can safely apply Kanban updates.

## Required JSON Shape

```json
{
  "user_response": "string",
  "kanban_updates": [
    {
      "action": "create_card|edit_card|delete_card|move_card|rename_column",
      "target": {
        "columnId": "string|null",
        "cardId": "string|null"
      },
      "data": {
        "title": "string|null",
        "details": "string|null",
        "toColumnId": "string|null",
        "toIndex": "number|null",
        "newName": "string|null"
      }
    }
  ]
}
```

## Field Rules

### Top-level
- `user_response`:
  - Required, non-empty string
  - Text shown directly to the user in chat
- `kanban_updates`:
  - Optional list (can be empty)
  - Each item is applied in order

### Actions

- `create_card`
  - `target.columnId` required
  - `data.title` required
  - `data.details` optional
- `edit_card`
  - `target.cardId` required
  - At least one of `data.title` or `data.details` required
- `delete_card`
  - `target.cardId` required
- `move_card`
  - `target.cardId` required
  - `data.toColumnId` required
  - `data.toIndex` optional (defaults to end of destination column)
- `rename_column`
  - `target.columnId` required
  - `data.newName` required

## Example (No Board Changes)

```json
{
  "user_response": "Your board looks healthy. I do not recommend changes right now.",
  "kanban_updates": []
}
```

## Example (Board Changes)

```json
{
  "user_response": "I renamed Backlog to Ideas and created a new card in To Do.",
  "kanban_updates": [
    {
      "action": "rename_column",
      "target": {
        "columnId": "backlog",
        "cardId": null
      },
      "data": {
        "newName": "Ideas",
        "title": null,
        "details": null,
        "toColumnId": null,
        "toIndex": null
      }
    },
    {
      "action": "create_card",
      "target": {
        "columnId": "todo",
        "cardId": null
      },
      "data": {
        "title": "Prepare release brief",
        "details": "Summarize scope, quality status, and launch blockers.",
        "toColumnId": null,
        "toIndex": null,
        "newName": null
      }
    }
  ]
}
```
