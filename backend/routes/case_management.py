from datetime import datetime, timezone
from pathlib import Path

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
from llm_service import answer_legal_question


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
                    "Only the assigned lawyer can update case status."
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
                    "Only the assigned lawyer can generate this dossier."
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

    except Exception:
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

        result = answer_legal_question(
            case_query,
            history=history,
        )
        answer = result["answer"]
        citations = result.get("citations", [])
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
                                "provider": result.get("provider"),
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
            "provider": result.get("provider"),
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
            "message": "The AI service is temporarily unavailable. Please try again.",
        }), 502