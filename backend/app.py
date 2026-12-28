import os
import hashlib
import json
import time
from pathlib import Path

from flask import Flask, Response, g, jsonify, request, stream_with_context
from dotenv import load_dotenv
import redis
import requests
from pymongo import MongoClient
from pymongo.errors import PyMongoError
from requests.exceptions import RequestException

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
load_dotenv(Path(__file__).resolve().with_name(".env"))

from routes.auth import auth_bp
from routes.assistant import (
    AssistantConversationNotFound,
    assistant_bp,
    load_assistant_history,
    persist_assistant_turn,
)
from routes.case_management import case_management_bp
from routes.complaints import complaints_bp
from routes.knowledge import knowledge_bp
from routes.notifications import notifications_bp
from routes.learning import (
    learning_bp,
    store_research_instance,
)
from routes.payments import payments_bp
from llm_service import (
    AIProvidersUnavailable,
    LocalModelUnavailable,
    answer_legal_question,
    remove_retrieval_warning,
    sanitize_public_answer,
    stream_legal_answer,
)
from middleware.auth import role_required
from semantic_learning import analyze_text

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 160 * 1024 * 1024

REDIS_URL = os.environ["REDIS_URL"]
MONGO_URI = os.environ["MONGO_URI"]

mongo_client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=30000,
    connectTimeoutMS=20000,
    socketTimeoutMS=30000,
)
mongo_db = mongo_client["legaltech"]
redis_client = redis.Redis.from_url(
    REDIS_URL,
    socket_connect_timeout=0.5,
    socket_timeout=0.5,
)
app.extensions["redis_client"] = redis_client
ASSISTANT_CACHE_TTL_SECONDS = max(
    30,
    int(os.getenv("ASSISTANT_CACHE_TTL_SECONDS", "300")),
)
logger = app.logger

# Register existing API routes.
app.register_blueprint(complaints_bp)
app.register_blueprint(case_management_bp)
app.register_blueprint(auth_bp)
app.register_blueprint(learning_bp)
app.register_blueprint(payments_bp)
app.register_blueprint(assistant_bp)
app.register_blueprint(knowledge_bp)
app.register_blueprint(notifications_bp)

app.extensions["mongo_db"] = mongo_db

# Existing database indexes.
mongo_db.users.create_index("id", unique=True)
mongo_db.users.create_index("email", unique=True)
mongo_db.password_reset_tokens.create_index("token_hash", unique=True)
mongo_db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)

mongo_db.complaints.create_index("id", unique=True)
mongo_db.complaints.create_index("draft_id", unique=True, sparse=True)
mongo_db.complaints.create_index(
    [("user_id", 1), ("created_at", -1)]
)
mongo_db.complaints.create_index("assigned_lawyer_id")
mongo_db.complaints.create_index("status")

mongo_db.case_updates.create_index("id", unique=True)
mongo_db.case_updates.create_index(
    [("complaint_id", 1), ("created_at", -1)]
)

mongo_db.generated_documents.create_index("id", unique=True)
mongo_db.generated_documents.create_index("complaint_id")
mongo_db.complaint_drafts.create_index("draft_id", unique=True)
mongo_db.complaint_drafts.create_index(
    [("user_id", 1), ("updated_at", -1)]
)

# Payments and direct messaging indexes
mongo_db.payments.create_index("id", unique=True)
mongo_db.payments.create_index("payment_reference", unique=True)
mongo_db.payments.create_index([("complaint_id", 1), ("created_at", -1)])
mongo_db.case_direct_messages.create_index("id", unique=True)
mongo_db.case_direct_messages.create_index([("complaint_id", 1), ("created_at", 1)])
mongo_db.case_calls.create_index([("complaint_id", 1), ("status", 1)])
mongo_db.case_calls.create_index("id", unique=True)
mongo_db.case_call_signals.create_index(
    [("call_id", 1), ("recipient_id", 1), ("_id", 1)]
)

# Notifications indexes
mongo_db.notifications.create_index("id", unique=True)
mongo_db.notifications.create_index([("user_id", 1), ("created_at", -1)])

# Assistant conversations and learning records indexes
mongo_db.assistant_conversations.create_index("id", unique=True)
mongo_db.assistant_conversations.create_index([("user_id", 1), ("updated_at", -1)])
mongo_db.learning_records.create_index("record_id", unique=True)
mongo_db.learning_records.create_index(
    [("visibility", 1), ("verification_status", 1), ("updated_at", -1)]
)
mongo_db.learning_records.create_index(
    [("owner_user_id", 1), ("updated_at", -1)]
)
mongo_db.learning_feedback.create_index(
    [("owner_user_id", 1), ("created_at", -1)]
)

# Keep database ID counters synchronized.
for collection_name in (
    "users",
    "complaints",
    "case_updates",
    "generated_documents",
    "payments",
    "case_direct_messages",
    "notifications",
):
    latest = mongo_db[collection_name].find_one(
        sort=[("id", -1)],
        projection={"id": 1},
    )

    mongo_db.counters.update_one(
        {"_id": collection_name},
        {"$max": {"sequence": latest["id"] if latest else 0}},
        upsert=True,
    )


@app.get("/")
def home():
    return jsonify(
        message="Legal Tech Backend is running",
        status="success",
    )


@app.get("/api/health")
def health():
    try:
        mongo_db.command("ping")
        redis_client.ping()
    except Exception as exc:
        logger.warning("Health check failed: %s", type(exc).__name__)
        return jsonify({"status": "error", "message": "Service is temporarily unavailable."}), 503
    return jsonify({"status": "success", "message": "Service is operational."}), 200


@app.post("/api/llm/ask", strict_slashes=False)
@app.post("/api/legal/research", strict_slashes=False)
@app.post("/api/assistant", strict_slashes=False)
@app.post("/api/assistant/ask", strict_slashes=False)
@app.post("/api/assistant/chat", strict_slashes=False)
@role_required("customer", "lawyer")
def ask_llm():
    started = time.perf_counter()
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(
            status="error",
            error="Send the question as a JSON object.",
        ), 400
    prompt = data.get("prompt", "")
    history = data.get("history", [])
    conversation_id = data.get("conversation_id")
    user_msg_id = data.get("user_message_id")
    assistant_msg_id = data.get("assistant_message_id")

    if not isinstance(prompt, str) or not prompt.strip():
        return jsonify(
            status="error",
            error="Please provide a prompt.",
        ), 400

    if len(prompt) > 4000:
        return jsonify(
            status="error",
            error="Prompt must be 4000 characters or fewer.",
        ), 400

    user_context = data.get("context", "")
    if not isinstance(user_context, str) or len(user_context) > 12000:
        return jsonify(
            status="error",
            error="Attached text must be 12,000 characters or fewer.",
        ), 400

    clean_history = []
    if conversation_id is not None:
        if not isinstance(conversation_id, str) or not conversation_id.strip():
            return jsonify(
                status="error",
                error="Conversation ID must be a non-empty string.",
            ), 400
        try:
            clean_history = load_assistant_history(
                mongo_db,
                g.user_id,
                conversation_id,
                user_msg_id,
                assistant_msg_id,
            )
        except AssistantConversationNotFound:
            return jsonify(
                status="error",
                error="Conversation not found.",
            ), 404
        except PyMongoError:
            app.logger.exception("Could not load assistant conversation history.")
            return jsonify(
                status="error",
                error="Conversation history is temporarily unavailable.",
            ), 503
    else:
        if not isinstance(history, list) or len(history) > 8:
            return jsonify(
                status="error",
                error="Conversation history must contain no more than 8 messages.",
            ), 400
        history_length = 0
        for message in history:
            if (
                not isinstance(message, dict)
                or not isinstance(message.get("role"), str)
                or message.get("role") not in {"user", "assistant"}
                or not isinstance(message.get("content"), str)
                or not message["content"].strip()
                or len(message["content"]) > 4000
            ):
                return jsonify(
                    status="error",
                    error="Conversation history contains an invalid message.",
                ), 400
            history_length += len(message["content"])
            if history_length > 8000:
                return jsonify(
                    status="error",
                    error="Conversation history must be 8,000 characters or fewer.",
                ), 400
            clean_history.append({
                "role": message["role"],
                "content": message["content"].strip(),
            })

    normalized_prompt = prompt.strip()
    analysis = analyze_text(normalized_prompt, "en")
    assistant_mode = request.path.startswith("/api/assistant")
    cache_payload = json.dumps(
        {
            "user_id": str(g.user_id),
            "conversation_id": conversation_id,
            "assistant_mode": assistant_mode,
            "prompt": normalized_prompt,
            "history": clean_history,
            "context": user_context.strip(),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    cache_key = "legaltech:assistant:v16:" + hashlib.sha256(
        cache_payload.encode("utf-8")
    ).hexdigest()
    result = None
    cache_hit = False
    try:
        cached_result = redis_client.get(cache_key)
        if cached_result:
            result = json.loads(cached_result)
            cache_hit = True
    except (redis.RedisError, TypeError, ValueError):
        app.logger.debug("Assistant Redis cache read failed.", exc_info=True)
    if isinstance(result, dict) and isinstance(result.get("answer"), str):
        result["answer"] = sanitize_public_answer(result["answer"])
        if not result["answer"].strip():
            result = None
            cache_hit = False

    try:
        if result is None:
            answer_options = {}
            if clean_history:
                answer_options["history"] = clean_history
            if user_context.strip():
                answer_options["user_context"] = user_context.strip()
            if assistant_mode:
                answer_options["assistant_mode"] = True
            result = answer_legal_question(normalized_prompt, **answer_options)
            result["answer"] = sanitize_public_answer(
                result.get("answer", ""),
            )
            if not result["answer"].strip():
                raise AIProvidersUnavailable("No answer was generated.")
            if result.get("answer"):
                try:
                    redis_client.set(
                        cache_key,
                        json.dumps(result, ensure_ascii=False),
                        ex=ASSISTANT_CACHE_TTL_SECONDS,
                    )
                except (redis.RedisError, TypeError, ValueError):
                    app.logger.debug("Assistant Redis cache write failed.", exc_info=True)
            if not cache_hit:
                store_research_instance(
                    mongo_db,
                    g.user_id,
                    g.user_role,
                    normalized_prompt,
                    result,
                )

        if isinstance(result, dict):
            result["answer"] = sanitize_public_answer(
                result.get("answer", ""),
            )
            if not result["answer"].strip():
                raise AIProvidersUnavailable("No answer was generated.")
        saved_cid = conversation_id
        try:
            saved_cid = persist_assistant_turn(
                mongo_db,
                g.user_id,
                conversation_id,
                normalized_prompt,
                result,
                user_msg_id=user_msg_id,
                assistant_msg_id=assistant_msg_id,
            )
        except Exception as exc:
            logger.exception("Failed to persist assistant conversation turn.")
            raise RuntimeError("Could not save the assistant conversation.") from exc

        response = jsonify(
            status="success",
            answer=result["answer"],
            citations=result.get("citations", []),
            grounded=result.get("grounded", False),
            language="en",
            analysis=analysis,
            conversation_id=saved_cid,
        )
        response.headers["X-AI-Cache"] = "HIT" if cache_hit else "MISS"
        logger.info(
            "AI API complete duration_ms=%.1f cache_hit=%s provider=%s",
            (time.perf_counter() - started) * 1000,
            cache_hit,
            result.get("provider"),
        )
        return response, 200

    except LocalModelUnavailable as exc:
        logger.warning("Configured local AI fallback is unavailable: %s", type(exc).__name__)
        if conversation_id:
            try:
                persist_assistant_turn(
                    mongo_db,
                    g.user_id,
                    conversation_id,
                    prompt,
                    {"answer": "", "error": True, "error_message": ""},
                    user_msg_id=user_msg_id,
                    assistant_msg_id=assistant_msg_id,
                )
            except Exception:
                logger.exception("Failed to persist error assistant turn")
        return jsonify(
            status="error",
            code="generation_failed",
            conversation_id=conversation_id,
        ), 503

    except AIProvidersUnavailable as exc:
        logger.warning("AI request unavailable: %s", type(exc).__name__)
        if conversation_id:
            try:
                persist_assistant_turn(
                    mongo_db,
                    g.user_id,
                    conversation_id,
                    prompt,
                    {"answer": "", "error": True, "error_message": ""},
                    user_msg_id=user_msg_id,
                    assistant_msg_id=assistant_msg_id,
                )
            except Exception:
                logger.exception("Failed to persist error assistant turn")
        return jsonify(
            status="error",
            code="generation_failed",
            retryable=True,
            conversation_id=conversation_id,
        ), 503

    except RequestException as exc:
        app.logger.warning("AI request failed: %s", type(exc).__name__)
        if conversation_id:
            try:
                persist_assistant_turn(
                    mongo_db,
                    g.user_id,
                    conversation_id,
                    prompt,
                    {"answer": "", "error": True, "error_message": ""},
                    user_msg_id=user_msg_id,
                    assistant_msg_id=assistant_msg_id,
                )
            except Exception:
                logger.exception("Failed to persist error assistant turn")
        return jsonify(
            status="error",
            code="generation_failed",
            retryable=True,
            conversation_id=conversation_id,
        ), 502

    except Exception as exc:
        app.logger.error("Unexpected AI request failure: %s", type(exc).__name__)
        if conversation_id:
            try:
                persist_assistant_turn(
                    mongo_db,
                    g.user_id,
                    conversation_id,
                    prompt,
                    {"answer": "", "error": True, "error_message": ""},
                    user_msg_id=user_msg_id,
                    assistant_msg_id=assistant_msg_id,
                )
            except Exception:
                logger.exception("Failed to persist error assistant turn")
        return jsonify(
            status="error",
            code="generation_failed",
            retryable=True,
            conversation_id=conversation_id,
        ), 500


@app.post("/api/llm/ask/stream", strict_slashes=False)
@app.post("/api/assistant/stream", strict_slashes=False)
@app.post("/api/assistant/ask/stream", strict_slashes=False)
@app.post("/api/assistant/chat/stream", strict_slashes=False)
@role_required("customer", "lawyer")
def ask_llm_stream():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", error="Send the question as a JSON object."), 400
    prompt = data.get("prompt", "")
    history = data.get("history", [])
    context = data.get("context", "")
    conversation_id = data.get("conversation_id")
    user_msg_id = data.get("user_message_id")
    assistant_msg_id = data.get("assistant_message_id")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 4000:
        return jsonify(status="error", error="Provide a question of at most 4,000 characters."), 400
    if not isinstance(context, str) or len(context) > 12000:
        return jsonify(status="error", error="Attached text must be 12,000 characters or fewer."), 400
    prompt = prompt.strip()
    if conversation_id is not None:
        if not isinstance(conversation_id, str) or not conversation_id.strip():
            return jsonify(status="error", error="Conversation ID must be a non-empty string."), 400
        try:
            history = load_assistant_history(
                mongo_db,
                g.user_id,
                conversation_id,
                user_msg_id,
                assistant_msg_id,
            )
        except AssistantConversationNotFound:
            return jsonify(status="error", error="Conversation not found."), 404
        except PyMongoError:
            app.logger.exception("Could not load assistant conversation history.")
            return jsonify(
                status="error",
                error="Conversation history is temporarily unavailable.",
            ), 503
    else:
        if not isinstance(history, list) or len(history) > 8:
            return jsonify(status="error", error="Conversation history must contain no more than 8 messages."), 400
        if any(
            not isinstance(item, dict)
            or not isinstance(item.get("role"), str)
            or item.get("role") not in {"user", "assistant"}
            or not isinstance(item.get("content"), str)
            or not item["content"].strip()
            or len(item["content"]) > 4000
            for item in history
        ) or sum(len(item["content"]) for item in history) > 8000:
            return jsonify(status="error", error="Conversation history contains an invalid message."), 400
        history = [
            {"role": item["role"], "content": item["content"].strip()}
            for item in history
        ]
    context = context.strip()
    analysis = analyze_text(prompt, "en")
    assistant_mode = request.path.startswith("/api/assistant")
    cache_payload = json.dumps(
        {
            "user_id": str(g.user_id),
            "conversation_id": conversation_id,
            "assistant_mode": assistant_mode,
            "prompt": prompt,
            "history": history,
            "context": context,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    cache_key = "legaltech:assistant:v16:" + hashlib.sha256(
        cache_payload.encode("utf-8")
    ).hexdigest()
    cached = None
    try:
        cached_raw = redis_client.get(cache_key)
        if cached_raw:
            cached = json.loads(cached_raw)
    except (redis.RedisError, TypeError, ValueError):
        logger.debug("Assistant Redis cache read failed.", exc_info=True)
    if isinstance(cached, dict) and isinstance(cached.get("answer"), str):
        cached["answer"] = sanitize_public_answer(cached["answer"])
        if not cached["answer"].strip():
            cached = None

    def encode(event, payload):
        return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"

    @stream_with_context
    def generate():
        started = time.perf_counter()
        streamed_text = []
        yield encode("analysis", analysis)
        if isinstance(cached, dict) and isinstance(cached.get("answer"), str):
            cached["answer"] = sanitize_public_answer(
                cached.get("answer", "")
            )
            saved_cid = conversation_id
            try:
                saved_cid = persist_assistant_turn(
                    mongo_db,
                    g.user_id,
                    conversation_id,
                    prompt,
                    cached,
                    user_msg_id=user_msg_id,
                    assistant_msg_id=assistant_msg_id,
                )
            except Exception:
                logger.exception("Failed to persist cached assistant conversation turn.")
            yield encode("delta", {"text": cached["answer"]})
            yield encode("done", {
                "citations": cached.get("citations", []),
                "grounded": cached.get("grounded", False),
                "language": "en",
                "retrieval_status": cached.get("retrieval_status", "not_required"),
                "cached": True,
                "conversation_id": saved_cid,
            })
            logger.info("AI stream complete duration_ms=%.1f cache_hit=true", (time.perf_counter() - started) * 1000)
            return
        try:
            stream_options = {"assistant_mode": True} if assistant_mode else {}
            initial, fragments = stream_legal_answer(
                prompt,
                history,
                context,
                "",
                **stream_options,
            )
            if "answer" in initial:
                initial["answer"] = sanitize_public_answer(
                    initial.get("answer", "")
                )
                if not initial["answer"].strip():
                    raise RuntimeError("The legal assistant returned no answer.")
                saved_cid = conversation_id
                try:
                    saved_cid = persist_assistant_turn(
                        mongo_db,
                        g.user_id,
                        conversation_id,
                        prompt,
                        initial,
                        user_msg_id=user_msg_id,
                        assistant_msg_id=assistant_msg_id,
                    )
                except Exception:
                    logger.exception("Failed to persist initial assistant conversation turn.")
                yield encode("delta", {"text": initial["answer"]})
                yield encode("done", {
                    "citations": initial.get("citations", []),
                    "grounded": initial.get("grounded", False),
                    "language": "en",
                    "conversation_id": saved_cid,
                })
                return
            sources = initial.get("sources", [])
            yield encode("sources", {
                "citations": sources,
                "retrieval_status": initial.get("retrieval_status", "not_required"),
            })
            final_result = None
            stream_blocked = False
            for fragment in fragments:
                if isinstance(fragment, dict) and "final" in fragment:
                    final_result = fragment["final"]
                    continue
                if isinstance(fragment, dict) and fragment.get("reset"):
                    streamed_text.clear()
                    stream_blocked = False
                    yield encode("reset", {"text": "", "citations": []})
                    continue
                if stream_blocked:
                    continue
                candidate = "".join(streamed_text) + fragment
                safe_candidate = sanitize_public_answer(candidate)
                if safe_candidate != candidate:
                    yield encode("reset", {"text": "", "citations": []})
                    streamed_text[:] = [safe_candidate]
                    if safe_candidate:
                        yield encode("delta", {"text": safe_candidate})
                    if remove_retrieval_warning(candidate) == candidate:
                        stream_blocked = True
                    continue
                streamed_text.append(fragment)
                yield encode("delta", {"text": fragment})
            if not final_result:
                raise RuntimeError("The legal assistant returned no final answer.")
            final_result["answer"] = sanitize_public_answer(
                final_result.get("answer", "".join(streamed_text))
            )
            if not final_result["answer"].strip():
                raise RuntimeError("The legal assistant returned no answer.")
            if final_result["answer"] != "".join(streamed_text):
                yield encode("reset", {"text": "", "citations": []})
                yield encode("delta", {"text": final_result["answer"]})
            store_research_instance(
                mongo_db,
                g.user_id,
                g.user_role,
                prompt,
                final_result,
            )
            try:
                redis_client.set(
                    cache_key,
                    json.dumps(final_result, ensure_ascii=False),
                    ex=ASSISTANT_CACHE_TTL_SECONDS,
                )
            except (redis.RedisError, TypeError, ValueError):
                logger.debug("Assistant Redis cache write failed.", exc_info=True)

            saved_cid = conversation_id
            try:
                saved_cid = persist_assistant_turn(
                    mongo_db,
                    g.user_id,
                    conversation_id,
                    prompt,
                    final_result,
                    user_msg_id=user_msg_id,
                    assistant_msg_id=assistant_msg_id,
                )
            except Exception:
                logger.exception("Failed to persist final assistant conversation turn.")

            yield encode("done", {
                "citations": final_result.get("citations", []),
                "grounded": final_result.get("grounded", False),
                "language": "en",
                "retrieval_status": final_result.get("retrieval_status", "not_required"),
                "conversation_id": saved_cid,
            })
            logger.info(
                "AI stream complete duration_ms=%.1f cache_hit=false provider=%s",
                (time.perf_counter() - started) * 1000,
                final_result.get("provider"),
            )
        except AIProvidersUnavailable as exc:
            logger.warning("Both configured AI providers failed.")
            if conversation_id:
                try:
                    persist_assistant_turn(
                        mongo_db,
                        g.user_id,
                        conversation_id,
                        prompt,
                        {
                            "answer": "".join(streamed_text),
                            "error": True,
                            "error_message": "",
                        },
                        user_msg_id=user_msg_id,
                        assistant_msg_id=assistant_msg_id,
                    )
                except Exception:
                    logger.exception("Failed to persist error assistant turn")
            yield encode("error", {"code": "generation_failed", "assistant_message_id": assistant_msg_id, "conversation_id": conversation_id, "retryable": True})
        except LocalModelUnavailable as exc:
            logger.warning("Configured Ollama model is unavailable.")
            if conversation_id:
                try:
                    persist_assistant_turn(
                        mongo_db,
                        g.user_id,
                        conversation_id,
                        prompt,
                        {
                            "answer": "".join(streamed_text),
                            "error": True,
                            "error_message": "",
                        },
                        user_msg_id=user_msg_id,
                        assistant_msg_id=assistant_msg_id,
                    )
                except Exception:
                    logger.exception("Failed to persist error assistant turn")
            yield encode("error", {
                "code": "generation_failed",
                "assistant_message_id": assistant_msg_id,
                "conversation_id": conversation_id,
                "retryable": True,
            })
        except RequestException as exc:
            logger.warning("AI streaming request failed: %s", type(exc).__name__)
            if conversation_id:
                try:
                    persist_assistant_turn(
                        mongo_db,
                        g.user_id,
                        conversation_id,
                        prompt,
                        {
                            "answer": "".join(streamed_text),
                            "error": True,
                            "error_message": "",
                        },
                        user_msg_id=user_msg_id,
                        assistant_msg_id=assistant_msg_id,
                    )
                except Exception:
                    logger.exception("Failed to persist error assistant turn")
            yield encode("error", {"code": "generation_failed", "assistant_message_id": assistant_msg_id, "conversation_id": conversation_id, "retryable": True})
        except Exception as exc:
            logger.error("Unexpected AI streaming failure: %s", type(exc).__name__)
            if conversation_id:
                try:
                    persist_assistant_turn(
                        mongo_db,
                        g.user_id,
                        conversation_id,
                        prompt,
                        {
                            "answer": "".join(streamed_text),
                            "error": True,
                            "error_message": "",
                        },
                        user_msg_id=user_msg_id,
                        assistant_msg_id=assistant_msg_id,
                    )
                except Exception:
                    logger.exception("Failed to persist error assistant turn")
            yield encode("error", {"code": "generation_failed", "assistant_message_id": assistant_msg_id, "conversation_id": conversation_id, "retryable": True})

    return Response(
        generate(),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)