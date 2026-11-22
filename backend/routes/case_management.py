import base64
import hashlib
import hmac
import json
import os
import uuid

from datetime import datetime, timedelta, timezone
from pathlib import Path

from bson import ObjectId
from bson.errors import InvalidId
from flask import (
    Blueprint,
    current_app,
    g,
    jsonify,
    request,
    send_file,
)
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError

from middleware.auth import token_required
from pdf_generator import generate_dossier
from llm_service import answer_legal_question, sanitize_public_answer
from routes.learning import (
    SUPPORTED_LANGUAGES,
    learning_context_for_user,
    store_research_instance,
)
from routes.notifications import create_notification
from semantic_learning import analyze_text


case_management_bp = Blueprint("case_management", __name__)

CASE_STATUSES = {
    "submitted",
    "under_review",
    "assigned",
    "in_progress",
    "resolved",
    "rejected",
    "closed",
}


def _next_id(database, collection_name):
    counter = database.counters.find_one_and_update(
        {"_id": collection_name},
        {"$inc": {"sequence": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return counter["sequence"]


def _get_authorized_complaint(database, complaint_id):
    complaint = database.complaints.find_one({"id": complaint_id})

    if complaint is None:
        return None, (
            jsonify({
                "status": "error",
                "message": "Complaint not found.",
            }),
            404,
        )

    if g.user_role == "customer":
        if complaint.get("user_id") != g.user_id:
            return None, (
                jsonify({
                    "status": "error",
                    "message": (
                        "You do not have permission to access this complaint."
                    ),
                }),
                403,
            )

    elif g.user_role == "lawyer":
        if complaint.get("assigned_lawyer_id") != g.user_id:
            return None, (
                jsonify({
                    "status": "error",
                    "message": "This complaint is not assigned to you.",
                }),
                403,
            )

    else:
        return None, (
            jsonify({
                "status": "error",
                "message": (
                    "You do not have permission to access this resource."
                ),
            }),
            403,
        )

    return complaint, None


@case_management_bp.route(
    "/api/complaints/<int:complaint_id>/updates",
    methods=["GET", "POST"],
)
@token_required
def complaint_updates(complaint_id):
    database = current_app.extensions["mongo_db"]

    try:
        complaint, error_response = _get_authorized_complaint(
            database, complaint_id
        )
        if error_response:
            return error_response

        if request.method == "GET":
            updates = list(
                database.case_updates.find(
                    {"complaint_id": complaint_id},
                    {"_id": False},
                ).sort("created_at", 1)
            )

            return jsonify({
                "status": "success",
                "count": len(updates),
                "updates": updates,
            }), 200

        if g.user_role != "lawyer":
            return jsonify({
                "status": "error",
                "message": (
                    "Only the assigned advocate can update case status."
                ),
            }), 403

        data = request.get_json(silent=True)

        if not isinstance(data, dict):
            return jsonify({
                "status": "error",
                "message": "Send case update details as JSON.",
            }), 400

        status = data.get("status")
        message = data.get("message")

        if not isinstance(status, str) or status not in CASE_STATUSES:
            return jsonify({
                "status": "error",
                "message": "A valid case status is required.",
            }), 400

        if not isinstance(message, str) or not message.strip():
            return jsonify({
                "status": "error",
                "message": "A non-empty update message is required.",
            }), 400

        now = datetime.now(timezone.utc)

        database.complaints.update_one(
            {"id": complaint_id},
            {"$set": {"status": status, "updated_at": now}},
        )

        update = {
            "id": _next_id(database, "case_updates"),
            "complaint_id": complaint_id,
            "actor_id": g.user_id,
            "status": status,
            "message": message.strip(),
            "created_at": now,
        }

        database.case_updates.insert_one(update)
        update.pop("_id", None)

        recipient_id = complaint.get("user_id") if g.user_id != complaint.get("user_id") else complaint.get("assigned_lawyer_id")
        if recipient_id:
            create_notification(
                database=database,
                user_id=recipient_id,
                title=f"Case Status Update: {status.replace('_', ' ').title()}",
                message=f"Official procedural update on Case #{complaint_id}: '{message.strip()[:140]}'",
                category="Matter Update",
                type_="status_change",
                case_id=complaint_id,
                link=f"/cases/{complaint_id}",
            )

        return jsonify({
            "status": "success",
            "message": "Case status updated successfully.",
            "update": update,
        }), 201

    except PyMongoError:
        current_app.logger.exception("Could not process case update.")
        return jsonify({
            "status": "error",
            "message": "Could not process case update.",
        }), 500


@case_management_bp.route(
    "/api/complaints/<int:complaint_id>/documents",
    methods=["GET", "POST"],
)
@token_required
def complaint_documents(complaint_id):
    database = current_app.extensions["mongo_db"]

    try:
        complaint, error_response = _get_authorized_complaint(
            database, complaint_id
        )
        if error_response:
            return error_response

        if request.method == "GET":
            documents = list(
                database.generated_documents.find(
                    {"complaint_id": complaint_id},
                    {"_id": False},
                ).sort("created_at", 1)
            )

            return jsonify({
                "status": "success",
                "count": len(documents),
                "documents": documents,
            }), 200

        if g.user_role != "lawyer":
            return jsonify({
                "status": "error",
                "message": (
                    "Only the assigned advocate can generate this dossier."
                ),
            }), 403

        applicant = database.users.find_one(
            {"id": complaint.get("user_id")},
            {"_id": False},
        ) or {}

        file_path, file_name, dossier_id = generate_dossier(
            complaint,
            applicant,
        )

        document = {
            "id": _next_id(database, "generated_documents"),
            "complaint_id": complaint_id,
            "created_by": g.user_id,
            "document_type": "legal_brief_dossier",
            "file_name": file_name,
            "file_path": str(file_path),
            "dossier_id": dossier_id,
            "created_at": datetime.now(timezone.utc),
        }

        database.generated_documents.insert_one(document)
        document.pop("_id", None)

        recipient_id = complaint.get("user_id") if g.user_id != complaint.get("user_id") else complaint.get("assigned_lawyer_id")
        if recipient_id:
            create_notification(
                database=database,
                user_id=recipient_id,
                title="Official Case Document Compiled",
                message=f"Advocate has compiled an official legal dossier PDF for Case #{complaint_id}.",
                category="Document Update",
                type_="document_update",
                case_id=complaint_id,
                link=f"/cases/{complaint_id}?tab=documents",
            )

        return jsonify({
            "status": "success",
            "message": "Legal dossier PDF generated successfully.",
            "document": document,
        }), 201

    except PyMongoError:
        current_app.logger.exception(
            "Could not save generated document metadata."
        )
        return jsonify({
            "status": "error",
            "message": "PDF metadata could not be saved.",
        }), 500

    except InvalidId:
        current_app.logger.exception(
            "Could not generate legal dossier PDF."
        )
        return jsonify({
            "status": "error",
            "message": "Could not generate the PDF dossier.",
        }), 500


@case_management_bp.route(
    "/api/complaints/<int:complaint_id>/documents/"
    "<int:document_id>/download",
    methods=["GET"],
)
@token_required
def download_complaint_document(complaint_id, document_id):
    database = current_app.extensions["mongo_db"]

    try:
        complaint, error_response = _get_authorized_complaint(
            database, complaint_id
        )
        if error_response:
            return error_response

        document = database.generated_documents.find_one(
            {
                "id": document_id,
                "complaint_id": complaint_id,
                "document_type": "legal_brief_dossier",
            },
            {"_id": False},
        )

        if not document:
            return jsonify({
                "status": "error",
                "message": "Document not found.",
            }), 404

        if not document.get("file_path") or not document.get("file_name"):
            return jsonify({
                "status": "error",
                "message": "Document file information is missing.",
            }), 500

        file_path = Path(document["file_path"]).resolve()
        documents_dir = (
            Path(__file__).resolve().parents[1] / "documents"
        ).resolve()

        if not file_path.is_relative_to(documents_dir):
            current_app.logger.warning(
                "Rejected document path outside documents directory."
            )
            return jsonify({
                "status": "error",
                "message": "Invalid document path.",
            }), 403

        if not file_path.is_file():
            return jsonify({
                "status": "error",
                "message": "PDF file not found on the server.",
            }), 404

        return send_file(
            file_path,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=Path(document["file_name"]).name,
        )

    except PyMongoError:
        current_app.logger.exception("Could not retrieve document.")
        return jsonify({
            "status": "error",
            "message": "Could not retrieve the document.",
        }), 500

    except (KeyError, OSError, ValueError):
        current_app.logger.exception("Invalid document file.")
        return jsonify({
            "status": "error",
            "message": "Could not access the PDF file.",
        }), 500


@case_management_bp.delete(
    "/api/complaints/<int:complaint_id>/documents/<int:document_id>"
)
@token_required
def delete_complaint_document(complaint_id, document_id):
    database = current_app.extensions["mongo_db"]
    document_query = {
        "id": document_id,
        "complaint_id": complaint_id,
        "document_type": "legal_brief_dossier",
    }

    try:
        complaint, error_response = _get_authorized_complaint(
            database, complaint_id
        )
        if error_response:
            return error_response

        document = database.generated_documents.find_one(
            document_query,
            {"_id": False},
        )
        if not document:
            return jsonify({
                "status": "error",
                "message": "Document not found.",
            }), 404

        stored_path = document.get("file_path")
        if stored_path:
            file_path = Path(stored_path).resolve()
            documents_dir = (
                Path(__file__).resolve().parents[1] / "documents"
            ).resolve()

            if not file_path.is_relative_to(documents_dir):
                current_app.logger.warning(
                    "Rejected document deletion outside documents directory."
                )
                return jsonify({
                    "status": "error",
                    "message": "Invalid document path.",
                }), 403

            if file_path.exists():
                if not file_path.is_file():
                    return jsonify({
                        "status": "error",
                        "message": "The document path is not a file.",
                    }), 500
                file_path.unlink()

        database.generated_documents.delete_one(document_query)
        return jsonify({
            "status": "success",
            "message": "Document deleted successfully.",
        }), 200

    except PyMongoError:
        current_app.logger.exception("Could not delete generated document.")
        return jsonify({
            "status": "error",
            "message": "Could not delete the document.",
        }), 500

    except (OSError, TypeError, ValueError):
        current_app.logger.exception("Invalid generated document file.")
        return jsonify({
            "status": "error",
            "message": "Could not delete the document file.",
        }), 500


@case_management_bp.route(
    "/api/complaints/<int:complaint_id>/chat",
    methods=["GET", "POST"],
)
@token_required
def legal_chat(complaint_id):
    database = current_app.extensions["mongo_db"]

    try:
        complaint, error_response = _get_authorized_complaint(
            database, complaint_id
        )
        if error_response:
            return error_response

        thread_filter = {
            "complaint_id": complaint_id,
            "user_id": g.user_id,
        }

        if request.method == "GET":
            thread = database.case_chat_sessions.find_one(
                thread_filter,
                {"_id": False, "messages": True},
            ) or {}
            messages = thread.get("messages", [])
            messages = [
                {
                    key: (
                        sanitize_public_answer(value)
                        if key == "content" and message.get("role") == "assistant"
                        else value
                    )
                    for key, value in message.items()
                    if key not in {"provider", "model"}
                }
                for message in messages
                if isinstance(message, dict)
            ]
            return jsonify({
                "status": "success",
                "complaint_id": complaint_id,
                "count": len(messages),
                "messages": messages,
            }), 200

        data = request.get_json(silent=True) or {}
        message = data.get("message", "")
        if not isinstance(message, str) or not message.strip():
            return jsonify({
                "status": "error",
                "message": "Provide a non-empty message.",
            }), 400
        if len(message) > 4000:
            return jsonify({
                "status": "error",
                "message": "Message must be 4000 characters or fewer.",
            }), 400

        message = message.strip()
        thread = database.case_chat_sessions.find_one(
            thread_filter,
            {"_id": False, "messages": True},
        ) or {}
        history = thread.get("messages", [])
        case_description = complaint.get("description", "")
        if not isinstance(case_description, str):
            case_description = ""
        case_context = (
            f"Case title: {complaint.get('title', '')}\n"
            f"Case details: {case_description[:3000]}"
        )
        case_query = f"{case_context}\nQuestion: {message}"
        language = data.get("language", "en")
        if not isinstance(language, str) or language not in SUPPORTED_LANGUAGES:
            return jsonify({
                "status": "error",
                "message": "Choose a supported response language.",
            }), 400
        analysis = analyze_text(message, language)
        learned_context = learning_context_for_user(
            database,
            current_app.extensions.get("redis_client"),
            g.user_id,
            message,
            language,
            analysis,
        )

        result = answer_legal_question(
            case_query,
            history=history,
            learned_context=learned_context,
        )
        answer = result["answer"]
        citations = result.get("citations", [])
        store_research_instance(
            database,
            g.user_id,
            g.user_role,
            case_query,
            result,
        )
        if not answer:
            raise RuntimeError("The legal assistant returned an empty response.")
        now = datetime.now(timezone.utc)

        database.case_chat_sessions.update_one(
            thread_filter,
            {
                "$setOnInsert": {
                    "complaint_id": complaint_id,
                    "user_id": g.user_id,
                    "created_at": now,
                },
                "$set": {"updated_at": now},
                "$push": {
                    "messages": {
                        "$each": [
                            {
                                "role": "user",
                                "content": message,
                                "created_at": now,
                            },
                            {
                                "role": "assistant",
                                "content": answer,
                                "citations": citations,
                                "created_at": now,
                            },
                        ],
                        "$slice": -40,
                    }
                },
            },
            upsert=True,
        )
        return jsonify({
            "status": "success",
            "complaint_id": complaint_id,
            "answer": answer,
            "citations": citations,
            "grounded": result.get("grounded", False),
            "analysis": analysis,
        }), 200

    except PyMongoError:
        current_app.logger.exception("Could not save legal chat.")
        return jsonify({
            "status": "error",
            "message": "Could not save the legal chat.",
        }), 500

    except Exception:
        current_app.logger.exception("AI legal chat failed.")
        return jsonify({
            "status": "error",
            "code": "generation_failed",
        }), 502


def _check_accepted_case_access(complaint):
    """Enforce that direct messaging is only permitted between client and assigned advocate after acceptance."""
    if not complaint.get("assigned_lawyer_id"):
        return jsonify({
            "status": "error",
            "message": "Direct messaging is only available after an advocate accepts the case.",
        }), 403

    if g.user_role == "customer":
        if complaint.get("user_id") != g.user_id:
            return jsonify({
                "status": "error",
                "message": "You do not have permission to access this case conversation.",
            }), 403
    elif g.user_role == "lawyer":
        if complaint.get("assigned_lawyer_id") != g.user_id:
            return jsonify({
                "status": "error",
                "message": "This case is not assigned to your legal practice.",
            }), 403
    else:
        return jsonify({
            "status": "error",
            "message": "Unauthorized role for case messaging.",
        }), 403

    return None


def _call_payload(call):
    return {
        "id": call["id"],
        "complaint_id": call["complaint_id"],
        "caller_id": call["caller_id"],
        "recipient_id": call["recipient_id"],
        "media_type": call["media_type"],
        "status": call["status"],
        "created_at": call["created_at"],
        "updated_at": call["updated_at"],
    }


def _ice_server_configuration(user_id):
    stun_urls = [
        value.strip()
        for value in os.getenv(
            "WEBRTC_STUN_URLS",
            "stun:stun.l.google.com:19302",
        ).split(",")
        if value.strip()
    ]
    ice_servers = [{"urls": stun_urls}] if stun_urls else []
    turn_urls = [
        value.strip()
        for value in os.getenv("TURN_URLS", "").split(",")
        if value.strip()
    ]
    shared_secret = os.getenv("TURN_SHARED_SECRET", "")
    turn_configured = bool(turn_urls and shared_secret)

    if turn_configured:
        expiry = int((datetime.now(timezone.utc) + timedelta(minutes=10)).timestamp())
        username = f"{expiry}:{user_id}"
        credential = base64.b64encode(
            hmac.new(
                shared_secret.encode("utf-8"),
                username.encode("utf-8"),
                hashlib.sha1,
            ).digest()
        ).decode("ascii")
        ice_servers.append({
            "urls": turn_urls,
            "username": username,
            "credential": credential,
        })

    return ice_servers, turn_configured


@case_management_bp.route(
    "/api/complaints/<int:complaint_id>/calls",
    methods=["GET", "POST"],
)
@token_required
def case_calls(complaint_id: int):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404

    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    try:
        if request.method == "POST":
            data = request.get_json(silent=True)
            media_type = data.get("media_type") if isinstance(data, dict) else None
            if media_type not in {"audio", "video"}:
                return jsonify({
                    "status": "error",
                    "message": "Choose audio or video for the call.",
                }), 400

            active_call = database.case_calls.find_one({
                "complaint_id": complaint_id,
                "status": {"$in": ["ringing", "accepted"]},
            })
            if active_call:
                return jsonify({
                    "status": "error",
                    "message": "A call is already active or ringing for this case.",
                }), 409

            now = datetime.now(timezone.utc)
            call = {
                "id": uuid.uuid4().hex,
                "complaint_id": complaint_id,
                "caller_id": g.user_id,
                "recipient_id": (
                    complaint["assigned_lawyer_id"]
                    if g.user_role == "customer"
                    else complaint["user_id"]
                ),
                "media_type": media_type,
                "status": "ringing",
                "created_at": now,
                "updated_at": now,
            }
            database.case_calls.insert_one(call)
            caller_name = "User"
            users_col = getattr(database, "users", None)
            if users_col is not None:
                caller = users_col.find_one({"id": g.user_id}) or {}
                caller_name = caller.get("display_name") or caller.get("full_name") or "User"
            create_notification(
                database=database,
                user_id=call["recipient_id"],
                title=f"Incoming {media_type.capitalize()} Consultation Call",
                message=f"{caller_name} is calling you for Case #{complaint_id}.",
                category="Call Activity",
                type_="incoming_call",
                case_id=complaint_id,
                link=f"/cases/{complaint_id}?tab=direct_chat",
            )
            ice_servers, turn_configured = _ice_server_configuration(g.user_id)
            return jsonify({
                "status": "success",
                "call": _call_payload(call),
                "ice_servers": ice_servers,
                "turn_configured": turn_configured,
            }), 201

        stale_before = datetime.now(timezone.utc) - timedelta(seconds=75)
        database.case_calls.update_many(
            {
                "complaint_id": complaint_id,
                "status": "ringing",
                "created_at": {"$lt": stale_before},
            },
            {"$set": {"status": "missed", "updated_at": datetime.now(timezone.utc)}},
        )
        calls = list(database.case_calls.find({
            "complaint_id": complaint_id,
            "status": {"$in": ["ringing", "accepted"]},
            "$or": [
                {"caller_id": g.user_id},
                {"recipient_id": g.user_id},
            ],
        }).sort("created_at", -1))
        ice_servers, turn_configured = _ice_server_configuration(g.user_id)
        return jsonify({
            "status": "success",
            "calls": [_call_payload(call) for call in calls],
            "ice_servers": ice_servers,
            "turn_configured": turn_configured,
        }), 200
    except PyMongoError:
        current_app.logger.exception("Could not process calls for case %s.", complaint_id)
        return jsonify({
            "status": "error",
            "message": "Could not process the call request.",
        }), 500


@case_management_bp.post(
    "/api/complaints/<int:complaint_id>/calls/<call_id>/action",
)
@token_required
def case_call_action(complaint_id: int, call_id: str):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404
    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    data = request.get_json(silent=True)
    action = data.get("action") if isinstance(data, dict) else None
    if action not in {"accept", "reject", "end"}:
        return jsonify({"status": "error", "message": "Invalid call action."}), 400

    try:
        call = database.case_calls.find_one({
            "id": call_id,
            "complaint_id": complaint_id,
            "$or": [
                {"caller_id": g.user_id},
                {"recipient_id": g.user_id},
            ],
        })
        if not call:
            return jsonify({"status": "error", "message": "Call not found."}), 404

        if action in {"accept", "reject"} and (
            g.user_id != call["recipient_id"] or call["status"] != "ringing"
        ):
            return jsonify({
                "status": "error",
                "message": "Only the invited participant can accept or reject this call.",
            }), 403

        if action == "accept":
            next_status = "accepted"
            allowed_statuses = ["ringing"]
        elif action == "reject":
            next_status = "rejected"
            allowed_statuses = ["ringing"]
        else:
            next_status = "ended"
            allowed_statuses = ["ringing", "accepted"]

        updated = database.case_calls.find_one_and_update(
            {
                "id": call_id,
                "complaint_id": complaint_id,
                "status": {"$in": allowed_statuses},
                "$or": [
                    {"caller_id": g.user_id},
                    {"recipient_id": g.user_id},
                ],
            },
            {"$set": {
                "status": next_status,
                "updated_at": datetime.now(timezone.utc),
            }},
            return_document=ReturnDocument.AFTER,
        )
        if not updated:
            return jsonify({
                "status": "error",
                "message": "The call is no longer available.",
            }), 409

        if action == "reject":
            recip_name = "User"
            users_col = getattr(database, "users", None)
            if users_col is not None:
                recipient = users_col.find_one({"id": call["recipient_id"]}) or {}
                recip_name = recipient.get("display_name") or recipient.get("full_name") or "User"
            create_notification(
                database=database,
                user_id=call["caller_id"],
                title=f"{call.get('media_type', 'Call').capitalize()} Call Declined",
                message=f"{recip_name} was unable to accept your {call.get('media_type', 'audio')} call for Case #{complaint_id}.",
                category="Call Activity",
                type_="missed_call",
                case_id=complaint_id,
                link=f"/cases/{complaint_id}?tab=direct_chat",
            )
        elif action == "end" and call.get("status") == "ringing":
            caller_name = "User"
            users_col = getattr(database, "users", None)
            if users_col is not None:
                caller = users_col.find_one({"id": call["caller_id"]}) or {}
                caller_name = caller.get("display_name") or caller.get("full_name") or "User"
            create_notification(
                database=database,
                user_id=call["recipient_id"],
                title=f"Missed {call.get('media_type', 'audio').capitalize()} Call",
                message=f"You missed a {call.get('media_type', 'audio')} call from {caller_name} for Case #{complaint_id}.",
                category="Call Activity",
                type_="missed_call",
                case_id=complaint_id,
                link=f"/cases/{complaint_id}?tab=direct_chat",
            )

        return jsonify({"status": "success", "call": _call_payload(updated)}), 200
    except PyMongoError:
        current_app.logger.exception("Could not update call %s.", call_id)
        return jsonify({"status": "error", "message": "Could not update the call."}), 500


@case_management_bp.route(
    "/api/complaints/<int:complaint_id>/calls/<call_id>/signals",
    methods=["GET", "POST"],
)
@token_required
def case_call_signals(complaint_id: int, call_id: str):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404
    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    try:
        call = database.case_calls.find_one({
            "id": call_id,
            "complaint_id": complaint_id,
            "$or": [
                {"caller_id": g.user_id},
                {"recipient_id": g.user_id},
            ],
        })
        if not call:
            return jsonify({"status": "error", "message": "Call not found."}), 404

        if request.method == "POST":
            if call["status"] != "accepted":
                return jsonify({
                    "status": "error",
                    "message": "Call signaling is available only after the call is accepted.",
                }), 409
            data = request.get_json(silent=True)
            signal_type = data.get("type") if isinstance(data, dict) else None
            payload = data.get("payload") if isinstance(data, dict) else None
            if signal_type not in {"offer", "answer", "candidate"} or not isinstance(payload, dict):
                return jsonify({
                    "status": "error",
                    "message": "A valid WebRTC signal is required.",
                }), 400
            if signal_type in {"offer", "answer"}:
                valid_payload = (
                    payload.get("type") == signal_type
                    and isinstance(payload.get("sdp"), str)
                    and len(payload["sdp"]) <= 20000
                )
            else:
                candidate = payload.get("candidate")
                valid_payload = (
                    isinstance(candidate, str)
                    and len(candidate) <= 4096
                    and isinstance(payload.get("sdpMid"), (str, type(None)))
                    and isinstance(payload.get("sdpMLineIndex"), (int, type(None)))
                )
            try:
                payload_size = len(json.dumps(payload))
            except (TypeError, ValueError):
                payload_size = 20001
            if not valid_payload or payload_size > 20000:
                return jsonify({
                    "status": "error",
                    "message": "The WebRTC signal payload is invalid or too large.",
                }), 400

            signal = {
                "call_id": call_id,
                "complaint_id": complaint_id,
                "sender_id": g.user_id,
                "recipient_id": (
                    call["recipient_id"]
                    if g.user_id == call["caller_id"]
                    else call["caller_id"]
                ),
                "type": signal_type,
                "payload": payload,
                "created_at": datetime.now(timezone.utc),
            }
            inserted = database.case_call_signals.insert_one(signal)
            return jsonify({
                "status": "success",
                "signal_id": str(inserted.inserted_id),
            }), 201

        after = request.args.get("after")
        query = {"call_id": call_id, "recipient_id": g.user_id}
        if after:
            try:
                query["_id"] = {"$gt": ObjectId(after)}
            except Exception:
                return jsonify({
                    "status": "error",
                    "message": "Invalid signaling cursor.",
                }), 400
        signals = list(
            database.case_call_signals.find(query).sort("_id", 1).limit(100)
        )
        return jsonify({
            "status": "success",
            "signals": [
                {
                    "id": str(signal["_id"]),
                    "type": signal["type"],
                    "payload": signal["payload"],
                }
                for signal in signals
            ],
        }), 200
    except PyMongoError:
        current_app.logger.exception("Could not exchange call signals for %s.", call_id)
        return jsonify({
            "status": "error",
            "message": "Could not exchange call signaling data.",
        }), 500


@case_management_bp.get("/api/complaints/<int:complaint_id>/direct-messages")
@token_required
def get_case_direct_messages(complaint_id: int):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404

    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    try:
        # Mark unread messages sent by the counterparty as read by current user
        database.case_direct_messages.update_many(
            {
                "complaint_id": complaint_id,
                "sender_id": {"$ne": g.user_id},
                "read_by": {"$ne": g.user_id},
            },
            {"$addToSet": {"read_by": g.user_id}},
        )

        messages = list(
            database.case_direct_messages.find(
                {"complaint_id": complaint_id},
                {"_id": False},
            ).sort("created_at", 1)
        )

        client_user = database.users.find_one({"id": complaint.get("user_id")}) or {}
        advocate_user = (
            database.users.find_one({"id": complaint.get("assigned_lawyer_id")}) or {}
        )

        counterparty_id = (
            complaint.get("assigned_lawyer_id")
            if g.user_role == "customer"
            else complaint.get("user_id")
        )
        is_online = False
        is_typing = False
        redis_client = current_app.extensions.get("redis_client")
        if redis_client:
            try:
                redis_client.set(f"presence:{complaint_id}:{g.user_id}", "1", ex=12)
                is_online = bool(redis_client.get(f"presence:{complaint_id}:{counterparty_id}"))
                is_typing = bool(redis_client.get(f"typing:{complaint_id}:{counterparty_id}"))
            except Exception:
                pass

        return (
            jsonify({
                "status": "success",
                "complaint_id": complaint_id,
                "case_title": complaint.get("title", ""),
                "counterparty_online": is_online,
                "counterparty_typing": is_typing,
                "client": {
                    "id": client_user.get("id"),
                    "display_name": client_user.get("display_name")
                    or client_user.get("full_name")
                    or "Client",
                    "profile_picture": client_user.get("profile_picture"),
                    "role": "customer",
                },
                "advocate": {
                    "id": advocate_user.get("id"),
                    "display_name": advocate_user.get("display_name")
                    or advocate_user.get("full_name")
                    or "Advocate",
                    "profile_picture": advocate_user.get("profile_picture"),
                    "role": "lawyer",
                },
                "messages": messages,
            }),
            200,
        )
    except PyMongoError:
        current_app.logger.exception("Failed to retrieve direct messages for case %s", complaint_id)
        return jsonify({"status": "error", "message": "Could not retrieve messages."}), 500


@case_management_bp.post("/api/complaints/<int:complaint_id>/direct-messages")
@token_required
def post_case_direct_message(complaint_id: int):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404

    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    message = data.get("message")
    if not isinstance(message, str) or not message.strip():
        return jsonify({"status": "error", "message": "Message text cannot be empty."}), 400

    clean_message = message.strip()
    if len(clean_message) > 4000:
        return jsonify({"status": "error", "message": "Message must be 4000 characters or fewer."}), 400

    sender = database.users.find_one({"id": g.user_id}) or {}
    sender_name = sender.get("display_name") or sender.get("full_name") or "User"
    sender_avatar = sender.get("profile_picture")

    reply_to = data.get("reply_to") if isinstance(data.get("reply_to"), dict) else None
    attachment = data.get("attachment") if isinstance(data.get("attachment"), dict) else None

    now = datetime.now(timezone.utc)
    msg_id = _next_id(database, "case_direct_messages")
    msg_doc = {
        "id": msg_id,
        "complaint_id": complaint_id,
        "sender_id": g.user_id,
        "sender_role": g.user_role,
        "sender_name": sender_name,
        "sender_avatar": sender_avatar,
        "message": clean_message,
        "created_at": now,
        "read_by": [g.user_id],
        "reactions": [],
        "reply_to": reply_to,
        "attachment": attachment,
    }

    try:
        database.case_direct_messages.insert_one(msg_doc)
        msg_doc.pop("_id", None)

        recipient_id = (
            complaint.get("assigned_lawyer_id")
            if g.user_role == "customer"
            else complaint.get("user_id")
        )
        if recipient_id:
            create_notification(
                database=database,
                user_id=recipient_id,
                title=f"New Message from {sender_name}",
                message=f"Case #{complaint_id}: {clean_message[:100]}",
                category="Direct Message",
                type_="direct_message",
                case_id=complaint_id,
                link=f"/cases/{complaint_id}?tab=direct_chat",
            )

        return jsonify({
            "status": "success",
            "message": "Message sent.",
            "direct_message": msg_doc,
        }), 201
    except PyMongoError:
        current_app.logger.exception("Failed to save direct message for case %s", complaint_id)
        return jsonify({"status": "error", "message": "Could not send message."}), 500


@case_management_bp.post(
    "/api/complaints/<int:complaint_id>/direct-messages/<int:message_id>/reaction",
)
@token_required
def message_reaction(complaint_id: int, message_id: int):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404
    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    emoji = data.get("emoji")
    user = database.users.find_one({"id": g.user_id}) or {}
    user_name = user.get("display_name") or user.get("full_name") or "User"

    msg = database.case_direct_messages.find_one({
        "id": message_id,
        "complaint_id": complaint_id,
    })
    if not msg:
        return jsonify({"status": "error", "message": "Message not found."}), 404

    reactions = msg.get("reactions") or []
    # If same emoji already exists by user, remove it (toggle off); otherwise replace or add
    existing = next((r for r in reactions if r.get("user_id") == g.user_id), None)
    if existing and existing.get("emoji") == emoji:
        reactions = [r for r in reactions if r.get("user_id") != g.user_id]
    else:
        reactions = [r for r in reactions if r.get("user_id") != g.user_id]
        if emoji and isinstance(emoji, str) and emoji.strip():
            reactions.append({
                "emoji": emoji.strip(),
                "user_id": g.user_id,
                "user_name": user_name,
            })

    try:
        database.case_direct_messages.update_one(
            {"id": message_id},
            {"$set": {"reactions": reactions}},
        )
        return jsonify({"status": "success", "reactions": reactions}), 200
    except PyMongoError:
        current_app.logger.exception("Failed to save reaction on message %s", message_id)
        return jsonify({"status": "error", "message": "Could not save reaction."}), 500


@case_management_bp.post(
    "/api/complaints/<int:complaint_id>/presence",
)
@token_required
def chat_presence(complaint_id: int):
    database = current_app.extensions["mongo_db"]
    complaint = database.complaints.find_one({"id": complaint_id})
    if not complaint:
        return jsonify({"status": "error", "message": "Case not found."}), 404
    auth_err = _check_accepted_case_access(complaint)
    if auth_err:
        return auth_err

    data = request.get_json(silent=True) or {}
    is_typing = bool(data.get("is_typing", False))

    redis_client = current_app.extensions.get("redis_client")
    if redis_client:
        try:
            redis_client.set(f"presence:{complaint_id}:{g.user_id}", "1", ex=12)
            if is_typing:
                redis_client.set(f"typing:{complaint_id}:{g.user_id}", "1", ex=4)
            else:
                redis_client.delete(f"typing:{complaint_id}:{g.user_id}")
        except Exception:
            pass

    return jsonify({"status": "success"}), 200


@case_management_bp.get("/api/direct-messages/unread-counts")
@token_required
def get_unread_direct_message_counts():
    database = current_app.extensions["mongo_db"]
    try:
        if g.user_role == "customer":
            case_cursor = database.complaints.find(
                {"user_id": g.user_id, "assigned_lawyer_id": {"$ne": None}},
                {"id": 1},
            )
        elif g.user_role == "lawyer":
            case_cursor = database.complaints.find(
                {"assigned_lawyer_id": g.user_id},
                {"id": 1},
            )
        else:
            return jsonify({"status": "success", "total_unread": 0, "by_complaint": {}}), 200

        case_ids = [c["id"] for c in case_cursor if "id" in c]
        if not case_ids:
            return jsonify({"status": "success", "total_unread": 0, "by_complaint": {}}), 200

        unread_docs = list(
            database.case_direct_messages.find({
                "complaint_id": {"$in": case_ids},
                "sender_id": {"$ne": g.user_id},
                "read_by": {"$ne": g.user_id},
            }, {"complaint_id": 1})
        )

        by_complaint = {}
        for doc in unread_docs:
            cid = str(doc.get("complaint_id"))
            by_complaint[cid] = by_complaint.get(cid, 0) + 1

        return jsonify({
            "status": "success",
            "total_unread": len(unread_docs),
            "by_complaint": by_complaint,
        }), 200
    except PyMongoError:
        current_app.logger.exception("Failed to count unread messages for user %s", g.user_id)
        return jsonify({"status": "error", "message": "Could not count unread messages."}), 500