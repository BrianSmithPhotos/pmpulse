import json

import pytest

from ai_handler import AIHandlerError, build_ai_messages, parse_structured_ai_output


def test_parse_structured_output_valid_json():
    parsed = parse_structured_ai_output(
        json.dumps(
            {
                "user_response": "Done",
                "kanban_updates": [
                    {
                        "action": "create_card",
                        "target": {"columnId": "todo", "cardId": None},
                        "data": {
                            "title": "Write tests",
                            "details": "Add coverage",
                            "toColumnId": None,
                            "toIndex": None,
                            "newName": None,
                        },
                    }
                ],
            }
        )
    )
    assert parsed.user_response == "Done"
    assert parsed.kanban_updates[0].action == "create_card"
    assert parsed.kanban_updates[0].target.columnId == "todo"


def test_parse_structured_output_from_wrapped_text():
    text = """The result is:
```json
{"user_response":"No changes needed.","kanban_updates":[]}
```"""
    parsed = parse_structured_ai_output(text)
    assert parsed.user_response == "No changes needed."
    assert parsed.kanban_updates == []


def test_parse_structured_output_rejects_invalid():
    with pytest.raises(AIHandlerError, match="malformed JSON"):
        parse_structured_ai_output("not valid json")


def test_build_ai_messages_includes_history_and_state():
    messages = build_ai_messages(
        kanban_state=[{"id": "backlog", "name": "Backlog", "cards": []}],
        conversation_history=[
            {"role": "user", "content": "first"},
            {"role": "assistant", "content": "second"},
            {"role": "system", "content": "ignore me"},
        ],
        user_message="What should I do next?",
    )

    assert messages[0]["role"] == "system"
    assert "Current kanban board JSON" in messages[1]["content"]
    assert any(message["role"] == "user" and message["content"] == "first" for message in messages)
    assert any(
        message["role"] == "assistant" and message["content"] == "second"
        for message in messages
    )
    assert messages[-1] == {"role": "user", "content": "What should I do next?"}
