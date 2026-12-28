"""Assistant conversation history and message persistence routes."""

from datetime import datetime, timezone
import logging
import time
import uuid

from flask import Blueprint, current_app, g, jsonify, request
from middleware.auth import token_required
from llm_service import sanitize_public_answer

logger = logging.getLogger(__name__)

assistant_bp = Blueprint("assistant", __name__)


class AssistantConversationNotFound(Exception):
    """The requested assistant conversation is missing or belongs to another user."""


def generate_conversation_id() -> str:
    timestamp = int(time.time())
    unique_suffix = uuid.uuid4().hex[:10]
    return f"conv_{timestamp}_{unique_suffix}"


def load_assistant_history(
    database,
    user_id: int,
    conversation_id: str,
    current_user_msg_id: str | None = None,
    current_assistant_msg_id: str | None = None,
) -> list[dict[str, str]]:
    """Load bounded, prior messages from this user's persisted conversation only."""
    conversation = database.assistant_conversations.find_one(
        {"id": conversation_id, "user_id": int(user_id)},
        {"_id": False, "messages": True},
    )
    if not isinstance(conversation, dict):
        raise AssistantConversationNotFound

    excluded_ids = (current_user_msg_id, current_assistant_msg_id)
    history = []
    messages = conversation.get("messages", [])
    if not isinstance(messages, list):
        return history
    for message in messages:
        if (
            not isinstance(message, dict)
            or message.get("id") in excluded_ids
            or message.get("role") not in ("user", "assistant")
            or message.get("error")
            or not isinstance(message.get("content"), str)
            or not message["content"].strip()
        ):
            continue
        content = message["content"].strip()
        if message["role"] == "assistant":
            content = sanitize_public_answer(content)
        if len(content) > 4000:
            content = content[:3500] + "\n[Earlier answer excerpt omitted]\n" + content[-450:]
        history.append({"role": message["role"], "content": content})

    if len(history) > 8:
        history = history[:2] + history[-6:]
    while len(history) > 1 and sum(len(item["content"]) for item in history) > 8000:
        if len(history) > 2:
            history.pop(2)
        else:
            break
    return history


def clean_title_from_prompt(prompt: str) -> str:
    cleaned = " ".join(prompt.strip().split())
    if len(cleaned) > 50:
        return cleaned[:47].rstrip() + "..."
    return cleaned or "New Discussion"


def persist_assistant_turn(
    database,
    user_id: int,
    conversation_id: str | None,
    prompt: str,
    answer_payload: dict,
    user_msg_id: str | None = None,
    assistant_msg_id: str | None = None,
) -> str:
    """Helper to atomically persist user and assistant messages to MongoDB."""
    now_iso = datetime.now(timezone.utc).isoformat()
    user_id_int = int(user_id)

    conv = None
    if conversation_id and isinstance(conversation_id, str):
        conv = database.assistant_conversations.find_one({
            "id": conversation_id,
            "user_id": user_id_int,
        })

    if not conv:
        cid = conversation_id if (conversation_id and isinstance(conversation_id, str)) else generate_conversation_id()
        title = clean_title_from_prompt(prompt)
        conv = {
            "id": cid,
            "user_id": user_id_int,
            "title": title,
            "created_at": now_iso,
            "updated_at": now_iso,
            "messages": [],
        }
        database.assistant_conversations.insert_one(conv)
    else:
        cid = conv["id"]

    existing_message_ids = {
        m.get("id") for m in conv.get("messages", []) if isinstance(m, dict) and m.get("id")
    }

    new_messages = []
    actual_user_msg_id = user_msg_id or f"user-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}"
    if actual_user_msg_id not in existing_message_ids:
        new_messages.append({
            "id": actual_user_msg_id,
            "role": "user",
            "content": prompt.strip(),
            "created_at": now_iso,
        })
        existing_message_ids.add(actual_user_msg_id)

    actual_asst_msg_id = assistant_msg_id or f"assistant-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}"
    is_error = bool(answer_payload.get("error", False))
    error_message = (
        sanitize_public_answer(str(answer_payload.get("error_message", "")))
        if is_error
        else ""
    )
    assistant_content = sanitize_public_answer(
        answer_payload.get("answer", "").strip()
    )

    if actual_asst_msg_id not in existing_message_ids:
        new_messages.append({
            "id": actual_asst_msg_id,
            "role": "assistant",
            "content": assistant_content,
            "citations": answer_payload.get("citations", []),
            "grounded": answer_payload.get("grounded", False),
            "error": is_error,
            "error_message": error_message,
            "created_at": now_iso,
        })
    else:
        database.assistant_conversations.update_one(
            {"id": cid, "user_id": user_id_int, "messages.id": actual_asst_msg_id},
            {
                "$set": {
                    "messages.$.content": assistant_content,
                    "messages.$.citations": answer_payload.get("citations", []),
                    "messages.$.grounded": answer_payload.get("grounded", False),
                    "messages.$.error": is_error,
                    "messages.$.error_message": error_message,
                    "updated_at": now_iso,
                }
            },
        )

    update_fields = {"updated_at": now_iso}
    if conv.get("title") in {"New Discussion", "New Conversation"} and prompt.strip():
        update_fields["title"] = clean_title_from_prompt(prompt)

    if new_messages:
        database.assistant_conversations.update_one(
            {"id": cid, "user_id": user_id_int},
            {
                "$set": update_fields,
                "$push": {"messages": {"$each": new_messages}},
            },
        )
    else:
        database.assistant_conversations.update_one(
            {"id": cid, "user_id": user_id_int},
            {"$set": update_fields},
        )

    return cid


@assistant_bp.get("/api/assistant", strict_slashes=False)
@assistant_bp.get("/api/assistant/", strict_slashes=False)
@assistant_bp.get("/api/assistant/status", strict_slashes=False)
@token_required
def assistant_status():
    """Service status indicator for Legal Assistant."""
    return jsonify({
        "status": "success",
        "service": "assistant",
        "message": "Legal Assistant service is operational.",
    }), 200


@assistant_bp.get("/api/assistant/conversations", strict_slashes=False)
@assistant_bp.get("/api/assistant/conversations/", strict_slashes=False)
@assistant_bp.get("/api/assistant/history", strict_slashes=False)
@token_required
def list_conversations():
    """List conversations owned by the authenticated user."""
    database = current_app.extensions["mongo_db"]
    try:
        cursor = database.assistant_conversations.find(
            {"user_id": g.user_id},
            {"_id": False},
        ).sort("updated_at", -1)

        conversations = []
        for item in cursor:
            messages = item.get("messages", [])
            last_message = ""
            if messages and isinstance(messages, list):
                last_msg = messages[-1]
                if isinstance(last_msg, dict):
                    last_message = last_msg.get("content", "")
                    if last_msg.get("role") == "assistant":
                        last_message = sanitize_public_answer(
                            last_message,
                        )
                    last_message = last_message[:120]

            conversations.append({
                "id": item.get("id"),
                "title": item.get("title", "Legal Discussion"),
                "created_at": item.get("created_at"),
                "updated_at": item.get("updated_at"),
                "message_count": len(messages) if isinstance(messages, list) else 0,
                "last_message": last_message,
            })

        return jsonify({"status": "success", "conversations": conversations}), 200
    except Exception as exc:
        logger.exception("Failed to list assistant conversations")
        return jsonify({"status": "error", "message": "Could not retrieve conversations."}), 500


@assistant_bp.post("/api/assistant/conversations", strict_slashes=False)
@assistant_bp.post("/api/assistant/conversations/", strict_slashes=False)
@token_required
def create_conversation():
    """Create a new empty conversation for the authenticated user."""
    database = current_app.extensions["mongo_db"]
    data = request.get_json(silent=True) or {}
    raw_title = data.get("title")
    title = clean_title_from_prompt(raw_title) if (isinstance(raw_title, str) and raw_title.strip()) else "New Discussion"

    conv_id = generate_conversation_id()
    now_iso = datetime.now(timezone.utc).isoformat()
    conv_doc = {
        "id": conv_id,
        "user_id": g.user_id,
        "title": title,
        "created_at": now_iso,
        "updated_at": now_iso,
        "messages": [],
    }

    try:
        database.assistant_conversations.insert_one(conv_doc)
        created = {
            "id": conv_id,
            "title": title,
            "created_at": now_iso,
            "updated_at": now_iso,
            "messages": [],
            "message_count": 0,
        }
        return jsonify({"status": "success", "conversation": created}), 201
    except Exception as exc:
        logger.exception("Failed to create assistant conversation")
        return jsonify({"status": "error", "message": "Could not create conversation."}), 500


@assistant_bp.get("/api/assistant/conversations/<conversation_id>", strict_slashes=False)
@assistant_bp.get("/api/assistant/conversations/<conversation_id>/", strict_slashes=False)
@token_required
def get_conversation(conversation_id: str):
    """Retrieve a specific conversation, strictly enforcing ownership."""
    database = current_app.extensions["mongo_db"]
    try:
        conv = database.assistant_conversations.find_one(
            {"id": conversation_id},
            {"_id": False},
        )
        if not conv:
            return jsonify({"status": "error", "message": "Conversation not found."}), 404

        if conv.get("user_id") != g.user_id:
            return jsonify({"status": "error", "message": "You do not have permission to access this conversation."}), 403

        public_conversation = dict(conv)
        public_conversation.pop("response_language", None)
        public_conversation["messages"] = [
            {
                key: (
                    sanitize_public_answer(value)
                    if key == "content" and message.get("role") == "assistant"
                    else ""
                    if key == "error_message" and isinstance(value, str)
                    else value
                )
                for key, value in message.items()
                if key not in {"provider", "model"}
            }
            for message in conv.get("messages", [])
            if isinstance(message, dict)
        ]
        return jsonify({"status": "success", "conversation": public_conversation}), 200
    except Exception as exc:
        logger.exception("Failed to retrieve conversation %s", conversation_id)
        return jsonify({"status": "error", "message": "Could not load conversation."}), 500


@assistant_bp.delete("/api/assistant/conversations/<conversation_id>", strict_slashes=False)
@assistant_bp.delete("/api/assistant/conversations/<conversation_id>/", strict_slashes=False)
@token_required
def delete_conversation(conversation_id: str):
    """Delete a conversation, strictly enforcing ownership."""
    database = current_app.extensions["mongo_db"]
    try:
        conv = database.assistant_conversations.find_one({"id": conversation_id})
        if not conv:
            return jsonify({"status": "error", "message": "Conversation not found."}), 404

        if conv.get("user_id") != g.user_id:
            return jsonify({"status": "error", "message": "You do not have permission to delete this conversation."}), 403

        database.assistant_conversations.delete_one({"id": conversation_id, "user_id": g.user_id})
        return jsonify({"status": "success", "message": "Conversation deleted."}), 200
    except Exception as exc:
        logger.exception("Failed to delete conversation %s", conversation_id)
        return jsonify({"status": "error", "message": "Could not delete conversation."}), 500


@assistant_bp.post("/api/assistant/conversations/<conversation_id>/messages", strict_slashes=False)
@assistant_bp.post("/api/assistant/conversations/<conversation_id>/messages/", strict_slashes=False)
@token_required
def add_message(conversation_id: str):
    """Explicitly append a message to a conversation."""
    database = current_app.extensions["mongo_db"]
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"status": "error", "message": "Invalid JSON payload."}), 400

    role = data.get("role")
    content = data.get("content")
    is_error = bool(data.get("error", False))
    error_message = (
        sanitize_public_answer(str(data.get("error_message", "")))
        if is_error
        else ""
    )

    if role not in {"user", "assistant"}:
        return jsonify({"status": "error", "message": "A valid role is required."}), 400
    if role == "user" and (not isinstance(content, str) or not content.strip()):
        return jsonify({"status": "error", "message": "A valid role and content are required."}), 400
    if role == "assistant" and not is_error and (not isinstance(content, str) or not content.strip()):
        return jsonify({"status": "error", "message": "A valid role and content are required."}), 400

    try:
        conv = database.assistant_conversations.find_one({"id": conversation_id})
        if not conv:
            return jsonify({"status": "error", "message": "Conversation not found."}), 404

        if conv.get("user_id") != g.user_id:
            return jsonify({"status": "error", "message": "You do not have permission to access this conversation."}), 403

        msg_id = data.get("id") or f"{role}-{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}"
        now_iso = datetime.now(timezone.utc).isoformat()
        clean_content = (content or "").strip()
        if role == "assistant":
            clean_content = sanitize_public_answer(clean_content)

        # Deduplication check
        existing_ids = {m.get("id") for m in conv.get("messages", []) if isinstance(m, dict)}
        if msg_id in existing_ids:
            existing_msg = next((m for m in conv.get("messages", []) if isinstance(m, dict) and m.get("id") == msg_id), {})
            if existing_msg.get("content") == clean_content and bool(existing_msg.get("error", False)) == is_error:
                return jsonify({"status": "success", "message": "Message already saved.", "id": msg_id}), 200

            database.assistant_conversations.update_one(
                {"id": conversation_id, "user_id": g.user_id, "messages.id": msg_id},
                {
                    "$set": {
                        "messages.$.content": clean_content,
                        "messages.$.citations": data.get("citations", []),
                        "messages.$.error": is_error,
                        "messages.$.error_message": error_message,
                        "updated_at": now_iso,
                    }
                },
            )
            return jsonify({"status": "success", "message": "Message updated.", "id": msg_id}), 200

        msg_doc = {
            "id": msg_id,
            "role": role,
            "content": clean_content,
            "citations": data.get("citations", []),
            "error": is_error,
            "error_message": error_message,
            "created_at": now_iso,
        }

        update_ops = {
            "$set": {"updated_at": now_iso},
            "$push": {"messages": msg_doc},
        }
        if conv.get("title") in {"New Discussion", "New Conversation"} and role == "user":
            update_ops["$set"]["title"] = clean_title_from_prompt(content)

        database.assistant_conversations.update_one(
            {"id": conversation_id, "user_id": g.user_id},
            update_ops,
        )

        return jsonify({"status": "success", "message": msg_doc}), 201
    except Exception as exc:
        logger.exception("Failed to add message to conversation %s", conversation_id)
        return jsonify({"status": "error", "message": "Could not add message."}), 500
