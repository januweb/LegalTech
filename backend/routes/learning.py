import hashlib
import json
import logging
import math
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse

from flask import Blueprint, current_app, g, jsonify, request
from pymongo.errors import PyMongoError
from redis.exceptions import RedisError

from middleware.auth import role_required
from semantic_learning import (
    analyze_text,
    build_analysis_context,
    build_answer_context,
    cosine_similarity,
    embedding_version,
    embed_text,
    retrieve_similar_records,
)


learning_bp = Blueprint("learning", __name__)
SUPPORTED_LANGUAGES = {
    "en", "hi", "kn", "te", "ta",
}
logger = logging.getLogger(__name__)


def _database():
    return current_app.extensions["mongo_db"]


def _now():
    return datetime.now(timezone.utc)


def _invalidate_learning_index(database):
    database.learning_meta.update_one(
        {"_id": "semantic_index"},
        {"$inc": {"version": 1}, "$set": {"updated_at": _now()}},
        upsert=True,
    )


def _cached_embedding(database, redis_client, text, language):
    index = database.learning_meta.find_one(
        {"_id": "semantic_index"},
        {"version": True},
    ) or {}
    version = index.get("version", 0)
    if type(version) is not int:
        version = 0
    digest = hashlib.sha256(
        f"{language}\0{text}".encode("utf-8")
    ).hexdigest()
    cache_key = f"legaltech:semantic:embedding:{embedding_version()}:{version}:{digest}"
    try:
        cached = redis_client.get(cache_key)
        if cached:
            vector = json.loads(cached)
            if (
                isinstance(vector, list)
                and vector
                and all(
                    isinstance(value, (int, float)) and math.isfinite(value)
                    for value in vector
                )
                and any(value != 0 for value in vector)
            ):
                return [float(value) for value in vector]
    except (ValueError, TypeError, AttributeError, RedisError):
        logger.debug("Semantic embedding cache read failed.", exc_info=True)
    vector = embed_text(text)
    try:
        redis_client.set(cache_key, json.dumps(vector), ex=900)
    except (TypeError, AttributeError, RedisError):
        logger.debug("Semantic embedding cache write failed.", exc_info=True)
    return vector


def learning_context_for_user(
    database,
    redis_client,
    user_id,
    query,
    language="en",
    analysis=None,
):
    """Fetch verified shared and same-user examples for the assistant prompt."""
    sections = []
    if analysis:
        sections.append(build_analysis_context(analysis))
    try:
        vector = _cached_embedding(database, redis_client, query, language)
        matches = retrieve_similar_records(
            database.learning_records,
            query,
            user_id,
            limit=4,
            query_vector=vector,
        )
        context = build_answer_context(matches)
        if context:
            sections.append(context)
    except (
        PyMongoError,
        RedisError,
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
    ) as exc:
        logger.warning(
            "Learning retrieval unavailable; continuing with the standard assistant: %s",
            type(exc).__name__,
        )
    return "\n\n".join(sections)


def store_research_instance(database, user_id, role, question, result):
    """Keep cited research private and explicitly unverified until reviewed."""
    answer = result.get("answer", "")
    citations = result.get("citations", [])
    if (
        not isinstance(question, str)
        or not question.strip()
        or not isinstance(answer, str)
        or not answer.strip()
        or not isinstance(citations, list)
        or not citations
    ):
        return
    source_ref = hashlib.sha256(
        f"{user_id}\0{question.strip()}".encode("utf-8")
    ).hexdigest()
    now = _now()
    record_id = hashlib.sha256(
        f"research:{source_ref}\0{answer.strip()}".encode("utf-8")
    ).hexdigest()[:32]
    sources = []
    for item in citations[:10]:
        if not isinstance(item, dict):
            continue
        sources.append({
            "title": item.get("title", "")[:200]
            if isinstance(item.get("title"), str) else "",
            "url": item.get("url", "")[:2000]
            if isinstance(item.get("url"), str) else "",
            "source": item.get("source", "")[:200]
            if isinstance(item.get("source"), str) else "",
            "date": item.get("date", "")
            if isinstance(item.get("date"), str) else "",
        })
    record = {
        "record_id": record_id,
        "owner_user_id": user_id,
        "owner_role": role,
        "visibility": "private",
        "record_kind": "research_snapshot",
        "source_type": "legal_research",
        "source": "Cited legal research result",
        "source_ref": source_ref,
        "sources": sources,
        "question": question.strip()[:4000],
        "answer": answer.strip()[:12000],
        "text": "",
        "embedding": embed_text(f"{question.strip()}\n{answer.strip()}"),
        "embedding_version": embedding_version(),
        "confidence": 0.7 if result.get("grounded") else 0.45,
        "verification_status": "pending",
        "verified_by": None,
        "verification_note": "",
        "freshness": f"Retrieved {now.date().isoformat()}; verify current law before relying on it.",
        "created_at": now,
        "updated_at": now,
        "usable_in_answers": True,
    }
    try:
        database.learning_records.update_one(
            {"record_id": record_id},
            {
                "$setOnInsert": {
                    key: value
                    for key, value in record.items()
                    if key not in {"updated_at"}
                },
                "$set": {
                    "answer": record["answer"],
                    "sources": record["sources"],
                    "confidence": record["confidence"],
                    "freshness": record["freshness"],
                    "updated_at": now,
                    "embedding": record["embedding"],
                    "embedding_version": record["embedding_version"],
                },
            },
            upsert=True,
        )
        _invalidate_learning_index(database)
    except PyMongoError:
        logger.exception("Could not save the private legal research instance.")


def store_private_document_instance(
    database,
    user_id,
    role,
    complaint_id,
    document_ref,
    document_name,
    document_text,
):
    """Incrementally index extracted case-document text for its authorized owner."""
    if not isinstance(document_text, str) or not document_text.strip():
        return
    content = f"{document_name}\n{document_text[:20000]}".strip()
    content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()
    source_ref = f"complaint:{complaint_id}/document:{document_ref}"
    record_id = hashlib.sha256(
        f"{user_id}\0{source_ref}".encode("utf-8")
    ).hexdigest()[:32]
    try:
        existing = database.learning_records.find_one(
            {"record_id": record_id},
            {"_id": False, "content_hash": True},
        )
        if existing and existing.get("content_hash") == content_hash:
            return
        now = _now()
        database.learning_records.update_one(
            {"record_id": record_id},
            {
                "$setOnInsert": {
                    "record_id": record_id,
                    "owner_user_id": user_id,
                    "owner_role": role,
                    "visibility": "private",
                    "record_kind": "document",
                    "source_type": "application_document",
                    "source": "Authorized case document",
                    "source_ref": source_ref,
                    "question": "",
                    "text": content,
                    "verification_status": "pending",
                    "verified_by": None,
                    "verification_note": "",
                    "created_at": now,
                    "usable_in_answers": True,
                },
                "$set": {
                    "answer": "",
                    "embedding": embed_text(content),
                    "embedding_version": embedding_version(),
                    "content_hash": content_hash,
                    "confidence": 0.5,
                    "freshness": f"Private document; indexed {now.date().isoformat()}",
                    "updated_at": now,
                },
            },
            upsert=True,
        )
        _invalidate_learning_index(database)
    except PyMongoError:
        logger.exception("Could not persist an authorized private document embedding.")


def _validate_text(data, field, limit):
    value = data.get(field, "")
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        return None
    return value.strip()


def _read_authorized_document(file_path, root, max_bytes=2 * 1024 * 1024):
    path = Path(file_path).resolve()
    safe_root = Path(root).resolve()
    if not path.is_relative_to(safe_root) or not path.is_file():
        return ""
    if path.stat().st_size > max_bytes:
        return ""
    if path.suffix.lower() == ".txt":
        return path.read_text(encoding="utf-8", errors="replace")[:20000]
    if path.suffix.lower() == ".pdf":
        from pypdf import PdfReader
        from pypdf.errors import PdfReadError

        try:
            pages = PdfReader(str(path)).pages[:20]
            return "\n".join(page.extract_text() or "" for page in pages)[:20000]
        except (PdfReadError, OSError, ValueError):
            logger.debug("An authorized PDF could not be parsed.")
            return ""
    return ""


@learning_bp.post("/api/nlp/analyze")
@role_required("customer", "lawyer")
def nlp_analyze():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", message="Send text as a JSON object."), 400
    text = _validate_text(data, "text", 4000)
    if text is None:
        return jsonify(status="error", message="Text must contain 1 to 4,000 characters."), 400
    language = data.get("language", "en")
    if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
        return jsonify(status="error", message="Choose a supported language code."), 400
    try:
        return jsonify(
            status="success",
            analysis=analyze_text(text, language),
        ), 200
    except ValueError as exc:
        return jsonify(status="error", message=str(exc)), 400


@learning_bp.post("/api/semantic-search")
@role_required("customer", "lawyer")
def semantic_search():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", message="Send a search query as a JSON object."), 400
    query = _validate_text(data, "query", 4000)
    if query is None:
        return jsonify(status="error", message="Query must contain 1 to 4,000 characters."), 400
    language = data.get("language", "en")
    if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
        return jsonify(status="error", message="Choose a supported language code."), 400

    database = _database()
    redis_client = current_app.extensions["redis_client"]
    try:
        query_vector = _cached_embedding(
            database,
            redis_client,
            query,
            language,
        )
        learned = retrieve_similar_records(
            database.learning_records,
            query,
            g.user_id,
            limit=5,
            query_vector=query_vector,
        )
        complaint_filter = (
            {"user_id": g.user_id}
            if g.user_role == "customer"
            else {"assigned_lawyer_id": g.user_id}
        )
        complaints = list(database.complaints.find(
            complaint_filter,
            {
                "_id": False,
                "id": True,
                "title": True,
                "description": True,
                "category": True,
                "status": True,
                "created_at": True,
                "evidence": True,
            },
        ).limit(100))
        complaint_ids = [item["id"] for item in complaints if "id" in item]

        results = [
            {
                "type": "learned_knowledge",
                "question": item.get("question", ""),
                "text": (item.get("answer") or item.get("text") or "")[:1200],
                "source": item.get("source", "Application knowledge"),
                "source_type": item.get("source_type", ""),
                "source_url": item.get("source_url"),
                "sources": item.get("sources", []),
                "verification_status": item.get("verification_status"),
                "confidence": item.get("confidence", 0),
                "freshness": item.get("freshness", "Unknown"),
                "similarity": item["similarity"],
                "record_id": item.get("record_id"),
            }
            for item in learned
        ]

        for complaint in complaints:
            text = "\n".join(
                value for value in (
                    complaint.get("title"),
                    complaint.get("description"),
                    complaint.get("category"),
                )
                if isinstance(value, str) and value.strip()
            )
            if text:
                similarity = cosine_similarity(query_vector, embed_text(text))
                if similarity >= 0.12:
                    results.append({
                        "type": "authorized_case",
                        "text": text[:1200],
                        "case_id": complaint.get("id"),
                        "status": complaint.get("status", ""),
                        "created_at": complaint.get("created_at"),
                        "similarity": round(max(0.0, min(1.0, similarity)), 4),
                        "verification_status": "private_case_record",
                        "freshness": "Current case record",
                    })

            evidence_root = Path(current_app.config.get(
                "EVIDENCE_UPLOAD_DIR",
                os.getenv(
                    "EVIDENCE_UPLOAD_DIR",
                    str(Path(__file__).resolve().parents[1] / "private_uploads"),
                ),
            ))
            for evidence in complaint.get("evidence", [])[:10]:
                file_path = evidence.get("file_path")
                if not isinstance(file_path, str):
                    continue
                try:
                    document_text = _read_authorized_document(
                        file_path,
                        evidence_root,
                    )
                except (OSError, ValueError, TypeError):
                    logger.debug("An authorized evidence file could not be indexed.")
                    continue
                if not document_text:
                    continue
                document_name = evidence.get("file_name", "Evidence")
                if not isinstance(document_name, str):
                    document_name = "Evidence"
                store_private_document_instance(
                    database,
                    g.user_id,
                    g.user_role,
                    complaint.get("id"),
                    evidence.get("id", document_name),
                    document_name,
                    document_text,
                )
                excerpt = f"{document_name}\n{document_text}"
                similarity = cosine_similarity(query_vector, embed_text(excerpt))
                if similarity >= 0.12:
                    results.append({
                        "type": "authorized_document",
                        "text": excerpt[:1200],
                        "case_id": complaint.get("id"),
                        "similarity": round(max(0.0, min(1.0, similarity)), 4),
                        "verification_status": "private_case_document",
                        "freshness": "Current case evidence",
                    })

        if complaint_ids:
            sessions = database.case_chat_sessions.find(
                {"complaint_id": {"$in": complaint_ids}},
                {"_id": False, "complaint_id": True, "messages": True},
            ).limit(100)
            for thread in sessions:
                for message in thread.get("messages", [])[-20:]:
                    content = message.get("content", "")
                    if not isinstance(content, str) or not content.strip():
                        continue
                    similarity = cosine_similarity(query_vector, embed_text(content))
                    if similarity >= 0.18:
                        results.append({
                            "type": "authorized_case_chat",
                            "text": content[:1200],
                            "case_id": thread.get("complaint_id"),
                            "similarity": round(max(0.0, min(1.0, similarity)), 4),
                            "verification_status": "private_case_message",
                            "freshness": "Case conversation",
                        })

            direct_messages = database.case_direct_messages.find(
                {"complaint_id": {"$in": complaint_ids}},
                {
                    "_id": False,
                    "complaint_id": True,
                    "message": True,
                    "created_at": True,
                },
            ).limit(500)
            for message in direct_messages:
                content = message.get("message", "")
                if not isinstance(content, str) or not content.strip():
                    continue
                similarity = cosine_similarity(query_vector, embed_text(content))
                if similarity >= 0.18:
                    results.append({
                        "type": "authorized_case_message",
                        "text": content[:1200],
                        "case_id": message.get("complaint_id"),
                        "created_at": message.get("created_at"),
                        "similarity": round(max(0.0, min(1.0, similarity)), 4),
                        "verification_status": "private_case_message",
                        "freshness": "Case conversation",
                    })

            documents = database.generated_documents.find(
                {"complaint_id": {"$in": complaint_ids}},
                {
                    "_id": False,
                    "id": True,
                    "complaint_id": True,
                    "file_name": True,
                    "file_path": True,
                    "document_type": True,
                },
            ).limit(100)
            from pdf_generator import DOCUMENTS_DIR

            for document in documents:
                title = " ".join(
                    part for part in (
                        document.get("file_name", ""),
                        document.get("document_type", ""),
                    )
                    if isinstance(part, str)
                )
                try:
                    document_text = _read_authorized_document(
                        document.get("file_path", ""),
                        DOCUMENTS_DIR,
                        max_bytes=5 * 1024 * 1024,
                    )
                except (OSError, ValueError, TypeError):
                    logger.debug("An authorized generated document could not be indexed.")
                    document_text = ""
                content = f"{title}\n{document_text}"
                if document_text:
                    store_private_document_instance(
                        database,
                        g.user_id,
                        g.user_role,
                        document.get("complaint_id"),
                        document.get("id", title),
                        title,
                        document_text,
                    )
                similarity = cosine_similarity(query_vector, embed_text(content))
                if similarity >= 0.12:
                    results.append({
                        "type": "authorized_document",
                        "text": content[:1200],
                        "case_id": document.get("complaint_id"),
                        "similarity": round(max(0.0, min(1.0, similarity)), 4),
                        "verification_status": "private_case_document",
                        "freshness": "Current document metadata",
                    })

        results.sort(key=lambda item: item["similarity"], reverse=True)
        return jsonify(
            status="success",
            results=results[:20],
            count=min(len(results), 20),
            embedding_version=embedding_version(),
        ), 200
    except PyMongoError:
        current_app.logger.exception("Semantic search could not query authorized records.")
        return jsonify(status="error", message="Search is temporarily unavailable."), 503


@learning_bp.post("/api/learning/records")
@role_required("customer", "lawyer")
def submit_learning_record():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", message="Send a learning record as a JSON object."), 400
    question = data.get("question", "")
    answer = data.get("answer", "")
    text = data.get("text", "")
    if not isinstance(question, str) or len(question) > 4000:
        return jsonify(status="error", message="Question must be 4,000 characters or fewer."), 400
    if not isinstance(answer, str) or len(answer) > 12000:
        return jsonify(status="error", message="Answer must be 12,000 characters or fewer."), 400
    if not isinstance(text, str) or len(text) > 12000:
        return jsonify(status="error", message="Text must be 12,000 characters or fewer."), 400
    if not ((question.strip() and answer.strip()) or text.strip()):
        return jsonify(status="error", message="Provide a question and answer, or a text record."), 400

    source_type = data.get("source_type", "user_correction")
    if not isinstance(source_type, str) or source_type not in {
        "application_document", "legal_research", "user_correction", "feedback",
    }:
        return jsonify(status="error", message="Choose a valid source type."), 400
    share_for_review = data.get("share_for_review", False)
    if type(share_for_review) is not bool:
        return jsonify(status="error", message="share_for_review must be true or false."), 400
    content = "\n".join(part for part in (question.strip(), answer.strip(), text.strip()) if part)
    record_id = uuid.uuid4().hex
    now = _now()
    record = {
        "record_id": record_id,
        "owner_user_id": g.user_id,
        "owner_role": g.user_role,
        "visibility": "review" if share_for_review else "private",
        "record_kind": "correction" if source_type == "user_correction" else "knowledge",
        "source_type": source_type,
        "source": data.get("source", "User-submitted application knowledge")[:200]
        if isinstance(data.get("source", "User-submitted application knowledge"), str)
        else "User-submitted application knowledge",
        "source_url": None,
        "source_ref": str(data.get("source_ref", ""))[:200],
        "question": question.strip(),
        "answer": answer.strip(),
        "text": text.strip(),
        "embedding": embed_text(content),
        "embedding_version": embedding_version(),
        "confidence": 0.5,
        "verification_status": "pending",
        "verified_by": None,
        "verification_note": "",
        "freshness": "Not independently verified",
        "created_at": now,
        "updated_at": now,
        "usable_in_answers": True,
    }

    database = _database()
    try:
        database.learning_records.insert_one(record)
        _invalidate_learning_index(database)
        return jsonify(
            status="success",
            record={
                "record_id": record_id,
                "verification_status": "pending",
                "visibility": "private",
                "message": "Saved privately for your account; it is not treated as verified legal authority.",
            },
        ), 201
    except PyMongoError:
        current_app.logger.exception("Could not save a user learning record.")
        return jsonify(status="error", message="Could not save this learning record."), 503


@learning_bp.post("/api/learning/feedback")
@role_required("customer", "lawyer")
def submit_feedback():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", message="Send feedback as a JSON object."), 400
    question = _validate_text(data, "question", 4000)
    answer = _validate_text(data, "answer", 12000)
    feedback = data.get("feedback")
    corrected_answer = data.get("corrected_answer", "")
    if question is None or answer is None:
        return jsonify(status="error", message="Question and answer are required."), 400
    if not isinstance(feedback, str) or feedback not in {"helpful", "not_helpful"}:
        return jsonify(status="error", message="Choose helpful or not_helpful feedback."), 400
    if not isinstance(corrected_answer, str) or len(corrected_answer) > 12000:
        return jsonify(status="error", message="Corrected answer must be 12,000 characters or fewer."), 400
    share_for_review = data.get("share_for_review", False)
    if type(share_for_review) is not bool:
        return jsonify(status="error", message="share_for_review must be true or false."), 400

    database = _database()
    now = _now()
    feedback_id = uuid.uuid4().hex
    feedback_record = {
        "feedback_id": feedback_id,
        "owner_user_id": g.user_id,
        "question": question,
        "answer": answer,
        "feedback": feedback,
        "created_at": now,
    }
    try:
        database.learning_feedback.insert_one(feedback_record)
        if corrected_answer.strip():
            record_id = uuid.uuid4().hex
            content = f"{question}\n{corrected_answer.strip()}"
            database.learning_records.insert_one({
                "record_id": record_id,
                "owner_user_id": g.user_id,
                "owner_role": g.user_role,
                "visibility": "private",
                "record_kind": "correction",
                "source_type": "user_correction",
                "source": "Explicit user correction",
                "source_url": None,
                "source_ref": feedback_id,
                "question": question,
                "answer": corrected_answer.strip(),
                "text": "",
                "embedding": embed_text(content),
                "embedding_version": embedding_version(),
                "confidence": 0.5,
                "verification_status": "pending",
                "verified_by": None,
                "verification_note": "",
                "freshness": "Not independently verified",
                "created_at": now,
                "updated_at": now,
                "usable_in_answers": True,
            })
            if share_for_review:
                database.learning_records.update_one(
                    {"record_id": record_id},
                    {"$set": {"visibility": "review"}},
                )
        _invalidate_learning_index(database)
        return jsonify(
            status="success",
            feedback_id=feedback_id,
            correction_status="pending" if corrected_answer.strip() else None,
        ), 201
    except PyMongoError:
        current_app.logger.exception("Could not save private assistant feedback.")
        return jsonify(status="error", message="Could not save feedback."), 503


@learning_bp.get("/api/learning/records")
@role_required("customer", "lawyer", "admin")
def list_learning_records():
    database = _database()
    query = (
        {"visibility": {"$in": ["review", "shared"]}}
        if g.user_role == "admin"
        else {"owner_user_id": g.user_id}
    )
    try:
        records = list(database.learning_records.find(
            query,
            {
                "_id": False,
                "record_id": True,
                "source": True,
                "source_type": True,
                "question": True,
                "answer": True,
                "text": True,
                "confidence": True,
                "verification_status": True,
                "visibility": True,
                "created_at": True,
                "updated_at": True,
            },
        ).sort("updated_at", -1).limit(100))
        return jsonify(status="success", records=records), 200
    except PyMongoError:
        current_app.logger.exception("Could not list learning records.")
        return jsonify(status="error", message="Could not list learning records."), 503


@learning_bp.post("/api/learning/records/<record_id>/verify")
@role_required("admin")
def verify_learning_record(record_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get("confirm") is not True:
        return jsonify(status="error", message="Explicit verification confirmation is required."), 400
    source_url = data.get("source_url", "")
    note = data.get("verification_note", "")
    parsed = urlparse(source_url) if isinstance(source_url, str) else None
    if (
        parsed is None
        or parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or not isinstance(note, str)
        or len(note.strip()) < 20
        or len(note) > 1000
    ):
        return jsonify(
            status="error",
            message="Verification requires an HTTPS source URL and a review note of at least 20 characters.",
        ), 400

    database = _database()
    now = _now()
    try:
        result = database.learning_records.update_one(
            {
                "record_id": record_id,
                "visibility": "review",
                "verification_status": "pending",
            },
            {"$set": {
                "visibility": "shared",
                "verification_status": "verified",
                "verified_by": g.user_id,
                "source_url": source_url,
                "verification_note": note.strip(),
                "confidence": 1.0,
                "freshness": f"Reviewed {now.date().isoformat()}",
                "reviewed_at": now,
                "expires_at": now + timedelta(days=90),
                "updated_at": now,
            }},
        )
        if result.matched_count != 1:
            return jsonify(status="error", message="Pending learning record not found."), 404
        _invalidate_learning_index(database)
        return jsonify(status="success", verification_status="verified"), 200
    except PyMongoError:
        current_app.logger.exception("Could not verify the learning record.")
        return jsonify(status="error", message="Could not verify this record."), 503


@learning_bp.delete("/api/learning/records/<record_id>")
@role_required("customer", "lawyer", "admin")
def delete_learning_record(record_id):
    database = _database()
    query = {"record_id": record_id}
    if g.user_role == "admin":
        query["visibility"] = {"$in": ["review", "shared"]}
    else:
        query["owner_user_id"] = g.user_id
    try:
        result = database.learning_records.delete_one(query)
        if result.deleted_count != 1:
            return jsonify(status="error", message="Learning record not found."), 404
        _invalidate_learning_index(database)
        return jsonify(status="success"), 200
    except PyMongoError:
        current_app.logger.exception("Could not delete the learning record.")
        return jsonify(status="error", message="Could not delete this record."), 503
