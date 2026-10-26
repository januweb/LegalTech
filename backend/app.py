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
from routes.case_management import case_management_bp
from routes.complaints import complaints_bp
from routes.voice import voice_bp
from llm_service import (
    AIProvidersUnavailable,
    LocalModelUnavailable,
    answer_legal_question,
    stream_legal_answer,
)
from middleware.auth import role_required

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 160 * 1024 * 1024

REDIS_URL = os.environ["REDIS_URL"]
MONGO_URI = os.environ["MONGO_URI"]

mongo_client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=3000,
    connectTimeoutMS=3000,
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
app.register_blueprint(voice_bp)

import threading

def _preload_stt_model():
    try:
        try:
            from stt_service import get_stt
        except ImportError:
            from backend.stt_service import get_stt
        get_stt()._load()
    except Exception as exc:
        app.logger.warning("Background STT model preload failed: %s", exc)

threading.Thread(target=_preload_stt_model, daemon=True, name="stt-preload").start()

app.extensions["mongo_db"] = mongo_db

# Existing database indexes.
mongo_db.users.create_index("id", unique=True)
mongo_db.users.create_index("email", unique=True)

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

# Keep database ID counters synchronized.
for collection_name in (
    "users",
    "complaints",
    "case_updates",
    "generated_documents",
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
    result = {
        "status": "success",
        "services": {
            "groq": (
                "configured"
                if os.getenv("GROQ_API_KEY", "").strip()
                else "not_configured"
            ),
        },
    }

    try:
        mongo_db.command("ping")
        result["services"]["mongodb"] = "connected"
    except PyMongoError:
        result["services"]["mongodb"] = "error"
        result["status"] = "error"

    try:
        redis_client = redis.Redis.from_url(
            REDIS_URL,
            socket_connect_timeout=3,
        )
        redis_client.ping()
        result["services"]["redis"] = "connected"
    except Exception:
        result["services"]["redis"] = "error"
        result["status"] = "error"

    try:
        ollama_url = os.getenv(
            "OLLAMA_URL",
            "http://127.0.0.1:11434/api/generate",
        ).removesuffix("/api/generate")
        models_response = requests.get(
            f"{ollama_url}/api/tags",
            timeout=(2, 2),
        )
        models_response.raise_for_status()
        models = models_response.json().get("models", [])
        model_available = any(
            model.get("name") in {"qwen2.5:3b", "qwen2.5:3b-instruct"}
            for model in models
        )
        result["services"]["ollama"] = (
            "model_available" if model_available else "qwen2.5:3b_not_found"
        )
    except (RequestException, ValueError, AttributeError):
        result["services"]["ollama"] = "unavailable"

    status_code = 200 if result["status"] == "success" else 503
    return jsonify(result), status_code


@app.post("/api/llm/ask")
@app.post("/api/legal/research")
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

    if not isinstance(history, list) or len(history) > 8:
        return jsonify(
            status="error",
            error="Conversation history must contain no more than 8 messages.",
        ), 400

    clean_history = []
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
    cache_payload = json.dumps(
        {
            "user_id": str(g.user_id),
            "prompt": normalized_prompt,
            "history": clean_history,
            "context": user_context.strip(),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    cache_key = "legaltech:assistant:v7:" + hashlib.sha256(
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

    try:
        if result is None:
            if clean_history and user_context.strip():
                result = answer_legal_question(
                    normalized_prompt,
                    history=clean_history,
                    user_context=user_context.strip(),
                )
            elif clean_history:
                result = answer_legal_question(
                    normalized_prompt,
                    history=clean_history,
                )
            elif user_context.strip():
                result = answer_legal_question(
                    normalized_prompt,
                    user_context=user_context.strip(),
                )
            else:
                result = answer_legal_question(normalized_prompt)
            if result.get("answer"):
                try:
                    redis_client.set(
                        cache_key,
                        json.dumps(result, ensure_ascii=False),
                        ex=ASSISTANT_CACHE_TTL_SECONDS,
                    )
                except (redis.RedisError, TypeError, ValueError):
                    app.logger.debug("Assistant Redis cache write failed.", exc_info=True)

        response = jsonify(
            status="success",
            answer=result["answer"],
            citations=result.get("citations", []),
            grounded=result.get("grounded", False),
            provider=result.get("provider"),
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
        return jsonify(status="error", error=str(exc)), 503

    except AIProvidersUnavailable as exc:
        return jsonify(status="error", error=str(exc)), 503

    except RequestException:
        app.logger.exception("AI provider request failed")
        return jsonify(
            status="error",
            error="The AI service is temporarily unavailable. Please try again.",
        ), 502

    except Exception:
        app.logger.exception("Unexpected LLM error")
        return jsonify(
            status="error",
            error="The LLM request failed unexpectedly.",
        ), 500


@app.post("/api/llm/ask/stream")
@role_required("customer", "lawyer")
def ask_llm_stream():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", error="Send the question as a JSON object."), 400
    prompt = data.get("prompt", "")
    history = data.get("history", [])
    context = data.get("context", "")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 4000:
        return jsonify(status="error", error="Provide a question of at most 4,000 characters."), 400
    if not isinstance(context, str) or len(context) > 12000:
        return jsonify(status="error", error="Attached text must be 12,000 characters or fewer."), 400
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

    prompt = prompt.strip()
    history = [{"role": item["role"], "content": item["content"].strip()} for item in history]
    context = context.strip()
    cache_payload = json.dumps(
        {
            "user_id": str(g.user_id),
            "prompt": prompt,
            "history": history,
            "context": context,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    cache_key = "legaltech:assistant:v7:" + hashlib.sha256(
        cache_payload.encode("utf-8")
    ).hexdigest()
    cached = None
    try:
        cached_raw = redis_client.get(cache_key)
        if cached_raw:
            cached = json.loads(cached_raw)
    except (redis.RedisError, TypeError, ValueError):
        logger.debug("Assistant Redis cache read failed.", exc_info=True)

    def encode(event, payload):
        return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"

    @stream_with_context
    def generate():
        started = time.perf_counter()
        if isinstance(cached, dict) and isinstance(cached.get("answer"), str):
            yield encode("delta", {"text": cached["answer"]})
            yield encode("done", {
                "citations": cached.get("citations", []),
                "grounded": cached.get("grounded", False),
                "provider": cached.get("provider"),
                "cached": True,
            })
            logger.info("AI stream complete duration_ms=%.1f cache_hit=true", (time.perf_counter() - started) * 1000)
            return
        try:
            initial, fragments = stream_legal_answer(prompt, history, context)
            if "answer" in initial:
                yield encode("delta", {"text": initial["answer"]})
                yield encode("done", {
                    "citations": initial.get("citations", []),
                    "grounded": initial.get("grounded", False),
                })
                return
            sources = initial.get("sources", [])
            if sources:
                yield encode("sources", {"citations": sources})
            final_result = None
            for fragment in fragments:
                if isinstance(fragment, dict) and "final" in fragment:
                    final_result = fragment["final"]
                    continue
                if isinstance(fragment, dict) and fragment.get("reset"):
                    yield encode("reset", {"text": "", "citations": []})
                    continue
                yield encode("delta", {"text": fragment})
            if not final_result:
                raise RuntimeError("The legal assistant returned no final answer.")
            try:
                redis_client.set(
                    cache_key,
                    json.dumps(final_result, ensure_ascii=False),
                    ex=ASSISTANT_CACHE_TTL_SECONDS,
                )
            except (redis.RedisError, TypeError, ValueError):
                logger.debug("Assistant Redis cache write failed.", exc_info=True)
            yield encode("done", {
                "citations": final_result.get("citations", []),
                "grounded": final_result.get("grounded", False),
                "provider": final_result.get("provider"),
            })
            logger.info(
                "AI stream complete duration_ms=%.1f cache_hit=false provider=%s",
                (time.perf_counter() - started) * 1000,
                final_result.get("provider"),
            )
        except AIProvidersUnavailable as exc:
            logger.warning("Both configured AI providers failed.")
            yield encode("error", {"message": str(exc)})
        except LocalModelUnavailable as exc:
            logger.warning("Configured Ollama model is unavailable.")
            yield encode("error", {"message": str(exc)})
        except RequestException:
            logger.exception("Ollama streaming request failed.")
            yield encode("error", {"message": "The AI service is temporarily unavailable. Please try again."})
        except Exception:
            logger.exception("AI streaming request failed.")
            yield encode("error", {"message": "The AI request failed. Please retry."})

    return Response(
        generate(),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)