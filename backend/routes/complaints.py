from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import time
from uuid import uuid4

from flask import (
    Blueprint,
    Response,
    current_app,
    g,
    jsonify,
    request,
    send_file,
    stream_with_context,
)
from pymongo import ReturnDocument
from pymongo.errors import PyMongoError
from requests.exceptions import RequestException
from werkzeug.utils import secure_filename

from llm_service import (
    AIProvidersUnavailable,
    LocalModelUnavailable,
    answer_legal_question,
    extract_complaint_fields_local,
    remove_retrieval_warning,
    sanitize_public_answer,
    stream_legal_answer,
)
from middleware.auth import token_required, role_required
from nlp_service import extract_complaint
from pdf_generator import DOCUMENTS_DIR, generate_dossier
from routes.learning import learning_context_for_user, store_research_instance
from routes.notifications import create_notification
from semantic_learning import analyze_text

complaints_bp = Blueprint("complaints", __name__)

MAX_EVIDENCE_FILE_BYTES = 15 * 1024 * 1024
MAX_EVIDENCE_FILES = 10
INTAKE_TEXT_LIMITS = {
    "incident_date": 30,
    "incident_location": 250,
    "complainant_name": 150,
    "complainant_phone": 30,
    "opposite_party_name": 200,
    "opposite_party_address": 500,
    "witness_details": 2000,
    "opposite_party_response": 4000,
}
COMPLAINT_CATEGORIES = {
    "consumer",
    "employment",
    "property",
    "family",
    "criminal",
    "civil",
    "cybercrime",
    "other",
}
EVIDENCE_TYPES = {
    "bills_receipts",
    "messages",
    "photos",
    "videos",
    "agreements",
    "other",
}
EVIDENCE_FILE_TYPES = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".txt": "text/plain",
}


def make_json_safe(value):
    if isinstance(value, dict):
        return {str(k): make_json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [make_json_safe(v) for v in value]
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def public_complaint(complaint):
    public = {key: value for key, value in complaint.items() if key != "_id"}
    public["evidence"] = [
        {key: value for key, value in item.items() if key != "file_path"}
        for item in public.get("evidence", [])
    ]
    return make_json_safe(public)


def _validate_intake_fields(data):
    if not isinstance(data, dict):
        return None, "Send complaint details as a JSON object."

    fields = {}
    text_fields = {
        "title": 250,
        "description": 10000,
        "category": 120,
        "language": 12,
        **INTAKE_TEXT_LIMITS,
    }
    for key, limit in text_fields.items():
        if key not in data:
            continue
        value = data[key]
        if not isinstance(value, str):
            return None, f"{key} must be text."
        value = value.strip()
        if len(value) > limit:
            return None, f"{key} must be {limit} characters or fewer."
        if key == "language" and value != "en":
            return None, "Complaint language must be English."
        if key != "language" and re.search(
            r"[\u0900-\u097f\u0b80-\u0bff\u0c00-\u0c7f\u0c80-\u0cff]",
            value,
        ):
            return None, f"{key} must be entered in English."
        fields[key] = value
    if fields.get("incident_date"):
        try:
            datetime.strptime(fields["incident_date"], "%Y-%m-%d")
        except ValueError:
            return None, "incident_date must be a valid date."

    for key in (
        "witnesses_exist",
        "supporting_documents_exist",
        "contacted_opposite_party",
        "information_confirmed",
    ):
        if key in data:
            if data[key] is not None and type(data[key]) is not bool:
                return None, f"{key} must be yes or no."
            fields[key] = data[key]

    if "evidence_types" in data:
        evidence_types = data["evidence_types"]
        if (
            not isinstance(evidence_types, list)
            or any(
                not isinstance(item, str) or item not in EVIDENCE_TYPES
                for item in evidence_types
            )
        ):
            return None, "Choose valid evidence types."
        fields["evidence_types"] = list(dict.fromkeys(evidence_types))

    return fields, None


def _owned_draft(database, draft_id):
    if not re.fullmatch(r"[a-f0-9]{32}", draft_id or ""):
        return None
    return database.complaint_drafts.find_one({
        "draft_id": draft_id,
        "user_id": g.user_id,
    })


def _evidence_directory(user_id, draft_id):
    base = Path(os.getenv(
        "EVIDENCE_UPLOAD_DIR",
        str(Path(__file__).resolve().parents[1] / "private_uploads"),
    )).resolve()
    directory = (base / str(user_id) / draft_id).resolve()
    if not directory.is_relative_to(base):
        raise ValueError("Invalid evidence storage path.")
    return directory


def _valid_evidence_content(suffix, contents):
    signatures = {
        ".pdf": contents.startswith(b"%PDF-"),
        ".jpg": contents.startswith(b"\xff\xd8\xff"),
        ".jpeg": contents.startswith(b"\xff\xd8\xff"),
        ".png": contents.startswith(b"\x89PNG\r\n\x1a\n"),
        ".webp": (
            len(contents) >= 12
            and contents[:4] == b"RIFF"
            and contents[8:12] == b"WEBP"
        ),
        ".mp4": len(contents) >= 12 and contents[4:8] == b"ftyp",
        ".webm": contents.startswith(b"\x1aE\xdf\xa3"),
        ".txt": b"\x00" not in contents,
    }
    if suffix not in signatures or not signatures[suffix]:
        return False
    if suffix == ".txt":
        try:
            contents.decode("utf-8")
        except UnicodeDecodeError:
            return False
    return True


def _validate_final_complaint(fields, evidence):
    if fields.get("category") not in COMPLAINT_CATEGORIES:
        return "Choose a valid complaint category."
    for key in (
        "complainant_name",
        "complainant_phone",
        "opposite_party_name",
    ):
        if not fields.get(key):
            return f"{key.replace('_', ' ').capitalize()} is required."
    if fields.get("witnesses_exist") is None:
        return "Please indicate whether witnesses exist."
    if fields.get("witnesses_exist") and not fields.get("witness_details"):
        return "Provide witness details or change the answer to No."
    if fields.get("supporting_documents_exist") is None:
        return "Please indicate whether supporting documents exist."
    if fields.get("supporting_documents_exist") and not fields.get("evidence_types"):
        return "Choose at least one evidence type."
    if fields.get("supporting_documents_exist") and not evidence:
        return "Upload the supporting documents before submitting."
    if fields.get("contacted_opposite_party") is None:
        return "Please indicate whether you contacted the opposite party."
    if fields.get("contacted_opposite_party") and not fields.get("opposite_party_response"):
        return "Describe the opposite party's response."
    if fields.get("information_confirmed") is not True:
        return "Confirm the complaint information before submitting."
    return None


def _completed_legal_review(review):
    if not isinstance(review, dict) or review.get("legal_ai_status") != "available":
        return False
    answer = review.get("legal_review") or review.get("summary_and_findings")
    return isinstance(answer, str) and bool(answer.strip())


def next_id(collection_name):
    db = current_app.extensions["mongo_db"]
    counter = db.counters.find_one_and_update(
        {"_id": collection_name},
        {"$inc": {"sequence": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return counter["sequence"]


def validate_complaint_fields(data):
    if not isinstance(data, dict):
        return None, (
            jsonify(status="error", error="Send complaint details as JSON."),
            400,
        )

    title = data.get("title")
    description = data.get("description")
    category = data.get("category", "")
    language = data.get("language", "en")

    if not isinstance(title, str) or not title.strip():
        return None, (jsonify(status="error", error="Title is required."), 400)
    if len(title.strip()) > 250:
        return None, (jsonify(status="error", error="Title must be 250 characters or fewer."), 400)
    if not isinstance(description, str) or not description.strip():
        return None, (jsonify(status="error", error="Description is required."), 400)
    if len(description.strip()) > 10000:
        return None, (jsonify(status="error", error="Description must be 10000 characters or fewer."), 400)
    if not isinstance(category, str):
        return None, (jsonify(status="error", error="Category must be text."), 400)
    if not isinstance(language, str) or not language.strip():
        return None, (jsonify(status="error", error="Language must be text."), 400)

    additional_fields, error = _validate_intake_fields(data)
    if error:
        return None, (jsonify(status="error", error=error), 400)

    return {
        "title": title.strip(),
        "description": description.strip(),
        "category": category.strip(),
        "language": language.strip().lower(),
        **{
            key: value for key, value in additional_fields.items()
            if key not in {"title", "description", "category", "language"}
        },
    }, None


def build_legal_review_query(fields, nlp_data):
    intake_context = {
        key: fields.get(key)
        for key in (
            "incident_date",
            "incident_location",
            "complainant_name",
            "complainant_phone",
            "opposite_party_name",
            "opposite_party_address",
            "witnesses_exist",
            "witness_details",
            "evidence_types",
            "supporting_documents_exist",
            "contacted_opposite_party",
            "opposite_party_response",
        )
    }
    return f"""
Review the supplied facts and give a concise, practical overview of relevant
Indian legal information.

Complaint title: {fields["title"]}
User-selected category: {fields["category"] or "Not specified"}
Complaint description:
{fields["description"]}

Additional information supplied by the complainant:
{json.dumps(intake_context, ensure_ascii=False)}

Treat every non-empty value in the submitted complaint form above as a fact
already provided. Use the incident date, location, party details, witness
information, evidence details, and responses when relevant. Do not describe a
provided value as missing. Do not independently generate a missing-facts list;
the application will append one based on the submitted form fields.

spaCy NLP extraction (supporting context only; verify against the actual facts):
{json.dumps(nlp_data, ensure_ascii=False)}

Please:
1. Summarize the complaint and identify the key facts.
2. Explain possible next steps in plain language.
3. Do not invent statutes, sections, judgments, or citations, and do not claim
   to have checked external sources.
""".strip()


def complaint_fact_completeness(fields):
    """Return user-supplied review facts and gaps derived only from form values."""
    def present(value):
        return (
            isinstance(value, str) and bool(value.strip())
        ) or (
            isinstance(value, list) and bool(value)
        )
    labels = (
        ("incident_date", "Incident date"),
        ("incident_location", "Incident location"),
        ("complainant_name", "Complainant name"),
        ("complainant_phone", "Complainant contact"),
        ("opposite_party_name", "Opposite party"),
        ("opposite_party_address", "Opposite party address"),
    )
    facts = [
        f"{label}: {fields[key].strip()}"
        for key, label in labels
        if present(fields.get(key))
    ]
    gaps = [
        label
        for key, label in labels
        if not present(fields.get(key))
    ]

    witness_details = fields.get("witness_details")
    witnesses_exist = fields.get("witnesses_exist")
    if present(witness_details):
        facts.append(f"Witness details: {witness_details.strip()}")
    elif witnesses_exist is False:
        facts.append(
            "Witness details: not provided; the form records that no witnesses "
            "were reported."
        )
    elif witnesses_exist is True:
        facts.append("Witnesses: indicated, but details were not provided.")
        gaps.append("Witness details")
    else:
        facts.append("Witness information: not provided.")
        gaps.append("Whether witnesses exist and any witness details")

    evidence_types = fields.get("evidence_types")
    if present(evidence_types):
        facts.append("Evidence types: " + ", ".join(evidence_types))
    documents_exist = fields.get("supporting_documents_exist")
    if documents_exist is True:
        facts.append("Supporting documents: yes.")
        if not present(evidence_types):
            gaps.append("Types of supporting documents")
    elif documents_exist is False:
        facts.append("Supporting documents: no.")
    else:
        facts.append("Whether supporting documents exist: not provided.")
        gaps.append("Whether supporting documents exist")

    contacted = fields.get("contacted_opposite_party")
    response = fields.get("opposite_party_response")
    if contacted is True:
        facts.append("Contact with opposite party: yes.")
        if present(response):
            facts.append(f"Opposite party response: {response.strip()}")
        else:
            facts.append("Opposite party response: not provided.")
            gaps.append("Opposite party response")
    elif contacted is False:
        facts.append("Contact with opposite party: no.")
    else:
        facts.append("Whether the opposite party was contacted: not provided.")
        gaps.append("Whether the opposite party was contacted")

    return facts, gaps


def append_complaint_fact_completeness(answer, fields):
    facts, gaps = complaint_fact_completeness(fields)
    provided = "\n".join(f"- {fact}" for fact in facts)
    missing = (
        "\n".join(f"- {gap}" for gap in gaps)
        if gaps
        else "- No gaps identified in the submitted form fields."
    )
    return (
        f"{answer.rstrip()}\n\n"
        "### Facts recorded in your form\n"
        f"{provided}\n\n"
        "### Form information not provided\n"
        f"{missing}"
    )


@complaints_bp.post("/api/complaints/drafts")
@role_required("customer")
def save_complaint_draft():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(status="error", error="Send draft details as JSON."), 400

    fields, error = _validate_intake_fields(data.get("data", {}))
    if error:
        return jsonify(status="error", error=error), 400

    database = current_app.extensions["mongo_db"]
    draft_id = data.get("draft_id") or uuid4().hex
    if not isinstance(draft_id, str) or not re.fullmatch(r"[a-f0-9]{32}", draft_id):
        return jsonify(status="error", error="Invalid draft identifier."), 400

    try:
        draft = _owned_draft(database, draft_id)
    except PyMongoError:
        current_app.logger.exception("Could not retrieve complaint draft.")
        return jsonify(status="error", error="Could not retrieve complaint draft."), 500
    if data.get("draft_id") and draft is None:
        return jsonify(status="error", error="Draft not found."), 404
    step = data.get("step", draft.get("step", 0) if draft else 0)
    if type(step) is not int or step < 0 or step > 4:
        return jsonify(status="error", error="Draft step must be between 0 and 4."), 400

    now = datetime.now(timezone.utc)
    try:
        if draft:
            merged_data = {**draft.get("data", {}), **fields}
            changed = any(
                draft.get("data", {}).get(key) != value
                for key, value in fields.items()
                if key != "information_confirmed"
            )
            changes = {
                "data": merged_data,
                "updated_at": now,
            }
            if changed:
                changes["pdf"] = None
                changes["legal_review"] = None
            database.complaint_drafts.update_one(
                {"draft_id": draft_id, "user_id": g.user_id},
                {"$set": changes},
            )
        else:
            merged_data = fields
            database.complaint_drafts.insert_one({
                "draft_id": draft_id,
                "user_id": g.user_id,
                "data": merged_data,
                "evidence": [],
                "legal_review": None,
                "pdf": None,
                "step": 0,
                "created_at": now,
                "updated_at": now,
            })
        database.complaint_drafts.update_one(
            {"draft_id": draft_id, "user_id": g.user_id},
            {"$set": {"step": step, "updated_at": now}},
        )
        return jsonify(
            status="success",
            draft_id=draft_id,
            draft={"data": merged_data, "step": step},
        ), 200
    except PyMongoError:
        current_app.logger.exception("Could not save complaint draft.")
        return jsonify(status="error", error="Could not save complaint draft."), 500


@complaints_bp.get("/api/complaints/drafts/<draft_id>")
@role_required("customer")
def get_complaint_draft(draft_id):
    database = current_app.extensions["mongo_db"]
    try:
        draft = _owned_draft(database, draft_id)
        if draft is None:
            return jsonify(status="error", error="Draft not found."), 404
        legal_review = draft.get("legal_review")
        if isinstance(legal_review, dict):
            legal_review = dict(legal_review)
            legal_review.pop("legal_ai_error", None)
            legal_review.pop("ai_extraction_error", None)
            for key in ("legal_review", "summary_and_findings"):
                if isinstance(legal_review.get(key), str):
                    legal_review[key] = sanitize_public_answer(legal_review[key])
        return jsonify(
            status="success",
            draft_id=draft_id,
            draft=make_json_safe({
                "data": draft.get("data", {}),
                "step": draft.get("step", 0),
                "evidence": [
                    {key: value for key, value in item.items() if key != "file_path"}
                    for item in draft.get("evidence", [])
                ],
                "legal_review": legal_review,
                "pdf": {
                    key: value for key, value in (draft.get("pdf") or {}).items()
                    if key != "file_path"
                } or None,
            }),
        ), 200
    except PyMongoError:
        current_app.logger.exception("Could not retrieve complaint draft.")
        return jsonify(status="error", error="Could not retrieve complaint draft."), 500


@complaints_bp.post("/api/complaints/drafts/<draft_id>/evidence")
@role_required("customer")
def upload_complaint_evidence(draft_id):
    database = current_app.extensions["mongo_db"]
    try:
        draft = _owned_draft(database, draft_id)
        if draft is None:
            return jsonify(status="error", error="Draft not found."), 404

        uploads = request.files.getlist("files")
        if not uploads or any(not upload.filename for upload in uploads):
            return jsonify(status="error", error="Choose one or more evidence files."), 400
        if len(uploads) + len(draft.get("evidence", [])) > MAX_EVIDENCE_FILES:
            return jsonify(
                status="error",
                error=f"No more than {MAX_EVIDENCE_FILES} evidence files may be attached.",
            ), 400

        directory = _evidence_directory(g.user_id, draft_id)
        directory.mkdir(parents=True, exist_ok=True)
        validated_uploads = []
        for upload in uploads:
            original_name = secure_filename(Path(upload.filename).name)
            suffix = Path(original_name).suffix.lower()
            if suffix not in EVIDENCE_FILE_TYPES:
                return jsonify(
                    status="error",
                    error="Evidence files must be PDF, JPG, PNG, WEBP, MP4, WEBM, or TXT.",
                ), 400

            contents = upload.stream.read(MAX_EVIDENCE_FILE_BYTES + 1)
            if not contents:
                return jsonify(status="error", error="Evidence files cannot be empty."), 400
            if len(contents) > MAX_EVIDENCE_FILE_BYTES:
                return jsonify(
                    status="error",
                    error="Each evidence file must be 15 MB or smaller.",
                ), 413
            if not _valid_evidence_content(suffix, contents):
                return jsonify(
                    status="error",
                    error=f"The contents do not match the {suffix[1:].upper()} file type.",
                ), 400

            validated_uploads.append((original_name, suffix, contents))

        saved = []
        for original_name, suffix, contents in validated_uploads:
            file_id = uuid4().hex
            file_path = directory / f"{file_id}{suffix}"
            file_path.write_bytes(contents)
            saved.append({
                "id": file_id,
                "file_name": original_name or f"evidence{suffix}",
                "file_path": str(file_path),
                "content_type": EVIDENCE_FILE_TYPES[suffix],
                "file_size": len(contents),
                "uploaded_at": datetime.now(timezone.utc),
            })

        try:
            database.complaint_drafts.update_one(
                {"draft_id": draft_id, "user_id": g.user_id},
                {
                    "$push": {"evidence": {"$each": saved}},
                    "$set": {
                        "updated_at": datetime.now(timezone.utc),
                        "pdf": None,
                        "legal_review": None,
                    },
                },
            )
        except PyMongoError:
            for item in saved:
                Path(item["file_path"]).unlink(missing_ok=True)
            raise

        return jsonify(
            status="success",
            evidence=make_json_safe([
                {key: value for key, value in item.items() if key != "file_path"}
                for item in saved
            ]),
        ), 201
    except PyMongoError:
        current_app.logger.exception("Could not save evidence metadata.")
        return jsonify(status="error", error="Could not save evidence metadata."), 500
    except ValueError:
        current_app.logger.exception("Invalid evidence storage directory.")
        return jsonify(status="error", error="Evidence storage is not configured correctly."), 500
    except OSError:
        for item in locals().get("saved", []):
            Path(item["file_path"]).unlink(missing_ok=True)
        current_app.logger.exception("Could not store evidence files.")
        return jsonify(status="error", error="Could not store evidence files."), 500


@complaints_bp.get("/api/complaints/<int:complaint_id>/evidence/<file_id>")
@token_required
def download_complaint_evidence(complaint_id, file_id):
    database = current_app.extensions["mongo_db"]
    try:
        complaint = database.complaints.find_one({"id": complaint_id})
        if complaint is None:
            return jsonify(status="error", error="Complaint not found."), 404
        if (
            g.user_role == "customer" and complaint.get("user_id") != g.user_id
        ) or (
            g.user_role == "lawyer"
            and complaint.get("assigned_lawyer_id") != g.user_id
        ):
            return jsonify(status="error", error="You cannot access this evidence."), 403
        if g.user_role not in {"customer", "lawyer"}:
            return jsonify(status="error", error="You cannot access this evidence."), 403

        evidence = next(
            (
                item for item in complaint.get("evidence", [])
                if item.get("id") == file_id
            ),
            None,
        )
        if evidence is None:
            return jsonify(status="error", error="Evidence file not found."), 404

        file_path = Path(evidence.get("file_path", "")).resolve()
        upload_base = Path(os.getenv(
            "EVIDENCE_UPLOAD_DIR",
            str(Path(__file__).resolve().parents[1] / "private_uploads"),
        )).resolve()
        if not file_path.is_relative_to(upload_base) or not file_path.is_file():
            current_app.logger.warning("Rejected invalid evidence file path.")
            return jsonify(status="error", error="Evidence file not found."), 404

        return send_file(
            file_path,
            mimetype=evidence.get("content_type", "application/octet-stream"),
            as_attachment=True,
            download_name=Path(evidence.get("file_name", "evidence")).name,
        )
    except PyMongoError:
        current_app.logger.exception("Could not retrieve complaint evidence.")
        return jsonify(status="error", error="Could not retrieve complaint evidence."), 500


@complaints_bp.delete("/api/complaints/drafts/<draft_id>/evidence/<file_id>")
@role_required("customer")
def delete_complaint_draft_evidence(draft_id, file_id):
    database = current_app.extensions["mongo_db"]
    try:
        draft = _owned_draft(database, draft_id)
        if draft is None:
            return jsonify(status="error", error="Draft not found."), 404
        evidence = next(
            (item for item in draft.get("evidence", []) if item.get("id") == file_id),
            None,
        )
        if evidence is None:
            return jsonify(status="error", error="Evidence file not found."), 404
        database.complaint_drafts.update_one(
            {"draft_id": draft_id, "user_id": g.user_id},
            {
                "$pull": {"evidence": {"id": file_id}},
                "$set": {
                    "pdf": None,
                    "legal_review": None,
                    "updated_at": datetime.now(timezone.utc),
                },
            },
        )
        file_path = Path(evidence.get("file_path", "")).resolve()
        upload_base = Path(os.getenv(
            "EVIDENCE_UPLOAD_DIR",
            str(Path(__file__).resolve().parents[1] / "private_uploads"),
        )).resolve()
        if file_path.is_relative_to(upload_base) and file_path.is_file():
            file_path.unlink()
        return jsonify(status="success", file_id=file_id), 200
    except PyMongoError:
        current_app.logger.exception("Could not remove draft evidence.")
        return jsonify(status="error", error="Could not remove draft evidence."), 500
    except OSError:
        current_app.logger.exception("Could not delete evidence file.")
        return jsonify(status="error", error="Could not delete evidence file."), 500


@complaints_bp.post("/api/complaints/drafts/<draft_id>/pdf")
@role_required("customer")
def generate_complaint_draft_pdf(draft_id):
    database = current_app.extensions["mongo_db"]
    try:
        draft = _owned_draft(database, draft_id)
        if draft is None:
            return jsonify(status="error", error="Draft not found."), 404

        fields = draft.get("data", {})
        validated, error = _validate_intake_fields(fields)
        if error or not validated.get("title") or not validated.get("description"):
            return jsonify(
                status="error",
                error=error or "A title and description are required to generate the PDF.",
            ), 400
        final_error = _validate_final_complaint(
            validated,
            draft.get("evidence", []),
        )
        if final_error:
            return jsonify(status="error", error=final_error), 400
        if not _completed_legal_review(draft.get("legal_review")):
            return jsonify(
                status="error",
                error="Complete the legal review before generating the PDF.",
            ), 400
        applicant = database.users.find_one(
            {"id": g.user_id},
            {"_id": False},
        ) or {}
        applicant.update({
            "full_name": validated.get("complainant_name") or applicant.get("full_name"),
            "phone": validated.get("complainant_phone") or applicant.get("phone"),
        })
        complaint = {
            **validated,
            "evidence": draft.get("evidence", []),
        }
        file_path, file_name, dossier_id = generate_dossier(complaint, applicant)
        pdf = {
            "file_path": str(file_path),
            "file_name": file_name,
            "dossier_id": dossier_id,
            "generated_at": datetime.now(timezone.utc),
        }
        database.complaint_drafts.update_one(
            {"draft_id": draft_id, "user_id": g.user_id},
            {"$set": {"pdf": pdf, "updated_at": datetime.now(timezone.utc)}},
        )
        return jsonify(
            status="success",
            message="Complaint PDF generated.",
            pdf=make_json_safe({
                key: value for key, value in pdf.items() if key != "file_path"
            }),
        ), 200
    except PyMongoError:
        current_app.logger.exception("Could not save draft PDF metadata.")
        return jsonify(status="error", error="Could not save PDF metadata."), 500
    except Exception:
        current_app.logger.exception("Could not generate complaint PDF.")
        return jsonify(status="error", error="Could not generate the complaint PDF."), 500


@complaints_bp.get("/api/complaints/drafts/<draft_id>/pdf")
@role_required("customer")
def download_complaint_draft_pdf(draft_id):
    database = current_app.extensions["mongo_db"]
    try:
        draft = _owned_draft(database, draft_id)
        if draft is None:
            return jsonify(status="error", error="Draft not found."), 404
        pdf = draft.get("pdf") or {}
        file_path = Path(pdf.get("file_path", "")).resolve()
        documents_dir = Path(DOCUMENTS_DIR).resolve()
        if not file_path.is_relative_to(documents_dir) or not file_path.is_file():
            return jsonify(status="error", error="Generate the complaint PDF first."), 404
        return send_file(
            file_path,
            mimetype="application/pdf",
            as_attachment=False,
            download_name=Path(pdf.get("file_name", "complaint.pdf")).name,
        )
    except PyMongoError:
        current_app.logger.exception("Could not retrieve draft PDF.")
        return jsonify(status="error", error="Could not retrieve draft PDF."), 500


@complaints_bp.post("/api/complaints")
@role_required("customer")
def create_complaint():
    data = request.get_json(silent=True) or {}
    fields, error_response = validate_complaint_fields(data)
    if error_response:
        return error_response

    db = current_app.extensions["mongo_db"]
    user_id = getattr(g, "user_id", None)
    draft_id = data.get("draft_id")

    if user_id is None:
        return jsonify(status="error", error="Authenticated user not found."), 401

    user = db.users.find_one({"id": user_id}, {"_id": False})
    if not user:
        return jsonify(status="error", error="User account was not found."), 404

    try:
        draft = None
        if draft_id is not None:
            draft = _owned_draft(db, draft_id)
            if draft is None:
                return jsonify(status="error", error="Draft not found."), 404
            existing = db.complaints.find_one(
                {
                    "user_id": user_id,
                    "$or": [
                        {"draft_id": draft_id},
                        {"id": draft.get("submitted_complaint_id")},
                    ],
                },
                {"_id": False},
            )
            if existing:
                pdf = draft.get("pdf") or {}
                if existing.get("generated_pdf") and pdf:
                    generated_document = {
                        "id": existing["generated_pdf"]["id"],
                        "complaint_id": existing["id"],
                        "created_by": user_id,
                        "document_type": "legal_brief_dossier",
                        "file_name": pdf["file_name"],
                        "file_path": pdf["file_path"],
                        "dossier_id": pdf["dossier_id"],
                        "created_at": pdf["generated_at"],
                    }
                    db.generated_documents.update_one(
                        {"id": generated_document["id"]},
                        {"$setOnInsert": generated_document},
                        upsert=True,
                    )
                db.complaint_drafts.update_one(
                    {"draft_id": draft_id, "user_id": user_id},
                    {"$set": {
                        "submitted_complaint_id": existing["id"],
                        "updated_at": datetime.now(timezone.utc),
                    }},
                )
                return jsonify(
                    status="success",
                    message="Complaint is already registered.",
                    complaint=public_complaint(existing),
                ), 200
            final_error = _validate_final_complaint(
                fields,
                draft.get("evidence", []),
            )
            if final_error:
                return jsonify(status="error", error=final_error), 400
            if not _completed_legal_review(draft.get("legal_review")):
                return jsonify(
                    status="error",
                    error="Complete the legal review before submitting.",
                ), 400
            if any(
                draft.get("data", {}).get(key) != value
                for key, value in fields.items()
            ):
                return jsonify(
                    status="error",
                    error="Save the final complaint details and regenerate the PDF before submitting.",
                ), 409
            if fields.get("information_confirmed") is not True:
                return jsonify(
                    status="error",
                    error="Confirm the complaint information before submitting.",
                ), 400
            pdf = draft.get("pdf") or {}
            pdf_path = Path(pdf.get("file_path", "")).resolve()
            if (
                not pdf.get("dossier_id")
                or not pdf_path.is_relative_to(Path(DOCUMENTS_DIR).resolve())
                or not pdf_path.is_file()
            ):
                return jsonify(
                    status="error",
                    error="Generate the final complaint PDF before submitting.",
                ), 400

        try:
            extracted_data = extract_complaint(fields["description"])
            extraction_status = "completed"
        except Exception:
            current_app.logger.exception("spaCy extraction failed during complaint registration")
            extracted_data = {
                "original_text": fields["description"],
                "entities": [],
                "keywords": [],
                "possible_categories": [],
                "extraction_status": "unavailable",
            }
            extraction_status = "unavailable"

        now = datetime.now(timezone.utc)
        evidence = draft.get("evidence", []) if draft else []
        complaint = {
            "id": next_id("complaints"),
            **({"draft_id": draft_id} if draft else {}),
            "user_id": user_id,
            "title": fields["title"],
            "description": fields["description"],
            "category": fields["category"],
            "status": "submitted",
            "language": fields["language"],
            "extracted_data": extracted_data,
            "extraction_status": extraction_status,
            **{
                key: value for key, value in fields.items()
                if key not in {"title", "description", "category", "language"}
            },
            "evidence": evidence,
            "legal_review": draft.get("legal_review") if draft else None,
            "created_at": now,
            "updated_at": now,
        }

        generated_document = None
        if draft and draft.get("pdf"):
            pdf = draft["pdf"]
            generated_document = {
                "id": next_id("generated_documents"),
                "complaint_id": complaint["id"],
                "created_by": user_id,
                "document_type": "legal_brief_dossier",
                "file_name": pdf["file_name"],
                "file_path": pdf["file_path"],
                "dossier_id": pdf["dossier_id"],
                "created_at": pdf["generated_at"],
            }
            complaint["generated_pdf"] = {
                "id": generated_document["id"],
                "file_name": pdf["file_name"],
                "dossier_id": pdf["dossier_id"],
            }

        db.complaints.insert_one(complaint)
        if generated_document:
            db.generated_documents.update_one(
                {"id": generated_document["id"]},
                {"$setOnInsert": generated_document},
                upsert=True,
            )
        if draft:
            db.complaint_drafts.update_one(
                {"draft_id": draft_id, "user_id": user_id},
                {"$set": {
                    "submitted_complaint_id": complaint["id"],
                    "updated_at": now,
                }},
            )

        complaint.pop("_id", None)
        return jsonify(
            status="success",
            message="Complaint registered in database.",
            complaint=public_complaint(complaint),
        ), 201

    except PyMongoError:
        current_app.logger.exception("Complaint registration failed")
        return jsonify(status="error", error="Could not register the complaint."), 500


@complaints_bp.post("/api/complaints/analyze/stream")
@complaints_bp.post("/api/complaints/analyze")
@role_required("customer")
def analyze_complaint():
    started = time.perf_counter()
    data = request.get_json(silent=True) or {}
    fields, error_response = validate_complaint_fields(data)
    if error_response:
        return error_response

    try:
        streaming = request.path.endswith("/analyze/stream")
        legal_stream = None
        nlp_data = extract_complaint(fields["description"])
        try:
            ai_extraction = extract_complaint_fields_local(
                fields["description"],
                step=0,
            )
            ai_extraction_status = "available"
        except (RequestException, ValueError, LocalModelUnavailable):
            current_app.logger.exception("Complaint field extraction failed.")
            ai_extraction = None
            ai_extraction_status = "unavailable"

        query = build_legal_review_query(fields, nlp_data)
        database = current_app.extensions["mongo_db"]
        query_analysis = analyze_text(fields["description"], "en")
        learned_context = learning_context_for_user(
            database,
            current_app.extensions.get("redis_client"),
            g.user_id,
            query,
            "en",
            query_analysis,
        )
        try:
            if streaming:
                stream_initial, stream_fragments = stream_legal_answer(
                    query,
                    learned_context=learned_context,
                )
                legal_stream = (stream_initial, stream_fragments)
                review = ""
                legal_citations = stream_initial.get("sources", [])
                retrieval_status = stream_initial.get(
                    "retrieval_status",
                    "available" if legal_citations else "unavailable",
                )
            else:
                legal_answer = answer_legal_question(
                    query,
                    learned_context=learned_context,
                )
                legal_answer["answer"] = append_complaint_fact_completeness(
                    legal_answer["answer"],
                    fields,
                )
                store_research_instance(
                    database,
                    g.user_id,
                    g.user_role,
                    query,
                    legal_answer,
                )
                review = sanitize_public_answer(legal_answer["answer"]) or None
                legal_citations = legal_answer.get("citations", [])
                retrieval_status = legal_answer.get(
                    "retrieval_status",
                    "available" if legal_citations else "unavailable",
                )
            legal_retrieval_status = retrieval_status
            legal_ai_status = (
                "generating"
                if legal_stream is not None
                else "available" if review else "unavailable"
            )
        except (
            RequestException,
            ValueError,
            LocalModelUnavailable,
            AIProvidersUnavailable,
        ):
            current_app.logger.exception(
                "Local legal review failed."
            )
            review = None
            legal_citations = []
            legal_retrieval_status = "unavailable"
            legal_ai_status = "unavailable"

        analysis = {
            "summary_and_findings": review,
            "legal_review": review,
            "legal_ai_status": legal_ai_status,
            "legal_retrieval_status": legal_retrieval_status,
            "legal_citations": legal_citations,
            "ai_extraction": ai_extraction,
            "ai_extraction_status": ai_extraction_status,
            "nlp_extraction": make_json_safe(nlp_data),
            "suggested_categories": nlp_data.get("possible_categories", []),
        }
        draft_id = data.get("draft_id")
        if draft_id is not None:
            draft = _owned_draft(
                current_app.extensions["mongo_db"],
                draft_id,
            )
            if draft is None:
                return jsonify(status="error", error="Draft not found."), 404
        if legal_stream is not None:
            stream_initial, stream_fragments = legal_stream

            def encode(event, payload):
                return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"

            @stream_with_context
            def generate():
                parts = []
                visible_answer = ""
                final_result = None
                stream_blocked = False
                yield encode("analysis", {
                    "nlp_extraction": analysis["nlp_extraction"],
                    "suggested_categories": analysis["suggested_categories"],
                    "ai_extraction": analysis["ai_extraction"],
                    "ai_extraction_status": analysis["ai_extraction_status"],
                    "legal_ai_status": "generating",
                    "legal_retrieval_status": analysis["legal_retrieval_status"],
                })
                yield encode("sources", {
                    "citations": stream_initial.get("sources", []),
                    "retrieval_status": analysis["legal_retrieval_status"],
                })
                try:
                    for fragment in stream_fragments:
                        if isinstance(fragment, dict) and "final" in fragment:
                            final_result = fragment["final"]
                            continue
                        if isinstance(fragment, dict) and fragment.get("reset"):
                            parts.clear()
                            visible_answer = ""
                            stream_blocked = False
                            yield encode("reset", {"text": ""})
                            continue
                        if not isinstance(fragment, str):
                            raise ValueError("The legal review stream returned invalid data.")
                        if stream_blocked:
                            continue
                        candidate = "".join(parts) + fragment
                        safe_candidate = sanitize_public_answer(candidate)
                        if safe_candidate != candidate:
                            yield encode("reset", {"text": ""})
                            parts[:] = [safe_candidate]
                            visible_answer = safe_candidate
                            if safe_candidate:
                                yield encode("delta", {"text": safe_candidate})
                            if remove_retrieval_warning(candidate) == candidate:
                                stream_blocked = True
                            continue
                        parts.append(fragment)
                        visible_answer += fragment
                        yield encode("delta", {"text": fragment})
                    if not final_result:
                        raise RuntimeError("The legal review returned no final answer.")
                    final_result["answer"] = append_complaint_fact_completeness(
                        sanitize_public_answer(
                            final_result.get("answer", "".join(parts))
                        ),
                        fields,
                    )
                    if not final_result["answer"].strip():
                        raise RuntimeError("The legal review returned no answer.")
                    if final_result["answer"] != visible_answer:
                        yield encode("reset", {"text": ""})
                        yield encode("delta", {"text": final_result["answer"]})
                    analysis.update({
                        "summary_and_findings": final_result["answer"],
                        "legal_review": final_result["answer"],
                        "legal_ai_status": "available",
                        "legal_retrieval_status": final_result.get(
                            "retrieval_status",
                            analysis["legal_retrieval_status"],
                        ),
                        "legal_citations": final_result.get("citations", []),
                    })
                    try:
                        store_research_instance(
                            database,
                            g.user_id,
                            g.user_role,
                            query,
                            final_result,
                        )
                    except Exception:
                        current_app.logger.exception(
                            "Could not save completed complaint research."
                        )
                    if draft_id is not None:
                        database.complaint_drafts.update_one(
                            {"draft_id": draft_id, "user_id": g.user_id},
                            {"$set": {
                                "legal_review": analysis,
                                "updated_at": datetime.now(timezone.utc),
                            }},
                        )
                    yield encode("complete", {"analysis": make_json_safe(analysis)})
                    yield encode("done", {"status": "success"})
                except (
                    AIProvidersUnavailable,
                    LocalModelUnavailable,
                    PyMongoError,
                    RequestException,
                    RuntimeError,
                    TypeError,
                    ValueError,
                ) as exc:
                    current_app.logger.exception("Streamed complaint analysis failed.")
                    analysis.update({
                        "summary_and_findings": sanitize_public_answer(
                            visible_answer
                        ),
                        "legal_review": sanitize_public_answer(visible_answer),
                        "legal_ai_status": "failed",
                        "legal_citations": stream_initial.get("sources", []),
                    })
                    if draft_id is not None:
                        try:
                            database.complaint_drafts.update_one(
                                {
                                    "draft_id": draft_id,
                                    "user_id": g.user_id,
                                },
                                {"$set": {
                                    "legal_review": analysis,
                                    "updated_at": datetime.now(timezone.utc),
                                }},
                            )
                        except PyMongoError:
                            current_app.logger.exception(
                                "Could not save the incomplete legal review."
                            )
                    yield encode("error", {"code": "review_incomplete"})

            return Response(
                generate(),
                mimetype="text/event-stream",
                headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
            )

        if draft_id is not None:
            current_app.extensions["mongo_db"].complaint_drafts.update_one(
                {"draft_id": draft_id, "user_id": g.user_id},
                {"$set": {
                    "legal_review": analysis,
                    "updated_at": datetime.now(timezone.utc),
                }},
            )

        current_app.logger.info(
            "Complaint analysis complete duration_ms=%.1f extraction=%s legal_review=%s citations=%d",
            (time.perf_counter() - started) * 1000,
            ai_extraction_status,
            legal_ai_status,
            len(legal_citations),
        )
        return jsonify(
            status="success",
            message="Complaint information was analyzed.",
            analysis=make_json_safe(analysis),
            nlp_extraction=make_json_safe(nlp_data),
            nlp_status="available",
            suggested_categories=nlp_data.get("possible_categories", []),
        ), 200

    except Exception:
        current_app.logger.exception("Complaint analysis failed")
        return jsonify(
            status="error",
            error="Complaint analysis failed. Check backend logs.",
        ), 500


@complaints_bp.get("/api/complaints")
@token_required
def list_complaints():
    db = current_app.extensions["mongo_db"]
    role = getattr(g, "user_role", None)
    user_id = getattr(g, "user_id", None)

    query = {}

    if role == "customer":
        query["user_id"] = user_id
    elif role == "lawyer":
        query["$or"] = [
            {"assigned_lawyer_id": user_id},
            {"assigned_lawyer_id": None},
            {"assigned_lawyer_id": {"$exists": False}},
        ]
    else:
        return jsonify(status="error", error="Unauthorized role."), 403

    requested_user_id = request.args.get("user_id")
    if requested_user_id is not None:
        try:
            requested_user_id = int(requested_user_id)
            if requested_user_id <= 0:
                raise ValueError
        except ValueError:
            return jsonify(status="error", error="user_id must be a positive integer."), 400

        if role != "lawyer":
            return jsonify(status="error", error="Only lawyers can filter by user_id."), 403
        query = {
            "$and": [
                query,
                {"user_id": requested_user_id},
            ]
        }

    try:
        complaints = list(
            db.complaints.find(
                query,
                {
                    "_id": 0,
                    "id": 1,
                    "user_id": 1,
                    "title": 1,
                    "description": 1,
                    "category": 1,
                    "status": 1,
                    "language": 1,
                    "extracted_data": 1,
                    "extraction_status": 1,
                    "assigned_lawyer_id": 1,
                    "viewed_by_advocates": 1,
                    "created_at": 1,
                    "updated_at": 1,
                },
            ).sort("created_at", -1)
        )
        if role == "lawyer":
            for complaint in complaints:
                complaint["viewed_by_me"] = user_id in complaint.pop(
                    "viewed_by_advocates",
                    [],
                )

        return jsonify(
            status="success",
            complaints=make_json_safe(complaints),
        ), 200

    except PyMongoError:
        current_app.logger.exception("Could not list complaints")
        return jsonify(status="error", error="Could not retrieve complaints."), 500


@complaints_bp.post("/api/complaints/<int:complaint_id>/view")
@role_required("lawyer")
def mark_complaint_request_viewed(complaint_id):
    database = current_app.extensions["mongo_db"]
    try:
        result = database.complaints.update_one(
            {
                "id": complaint_id,
                "status": {"$in": ["submitted", "under_review"]},
                "$or": [
                    {"assigned_lawyer_id": None},
                    {"assigned_lawyer_id": {"$exists": False}},
                ],
            },
            {"$addToSet": {"viewed_by_advocates": g.user_id}},
        )
        if not result.matched_count:
            return jsonify(
                status="error",
                error="This incoming request is no longer available.",
            ), 404
        return jsonify(status="success", viewed=True), 200
    except PyMongoError:
        current_app.logger.exception(
            "Could not mark incoming complaint %s as viewed.",
            complaint_id,
        )
        return jsonify(
            status="error",
            error="Could not update the request view status.",
        ), 500


@complaints_bp.post("/api/complaints/<int:complaint_id>/accept")
@role_required("lawyer")
def accept_complaint(complaint_id):
    db = current_app.extensions["mongo_db"]
    lawyer_id = getattr(g, "user_id", None)
    now = datetime.now(timezone.utc)

    try:
        complaint = db.complaints.find_one_and_update(
            {
                "id": complaint_id,
                "status": {"$in": ["submitted", "under_review"]},
                "$or": [
                    {"assigned_lawyer_id": None},
                    {"assigned_lawyer_id": {"$exists": False}},
                ],
            },
            {
                "$set": {
                    "assigned_lawyer_id": lawyer_id,
                    "status": "assigned",
                    "updated_at": now,
                }
            },
            return_document=ReturnDocument.AFTER,
        )

        if not complaint:
            existing = db.complaints.find_one({"id": complaint_id}, {"_id": 0})
            if not existing:
                return jsonify(status="error", error="Complaint not found."), 404
            return jsonify(
                status="error",
                error="Complaint is already assigned or cannot be accepted.",
            ), 409

        db.case_updates.insert_one({
            "id": next_id("case_updates"),
            "complaint_id": complaint_id,
            "updated_by": lawyer_id,
            "status": "assigned",
            "message": "Advocate accepted the complaint.",
            "created_at": now,
        })

        lawyer = db.users.find_one({"id": lawyer_id}) or {}
        lawyer_name = lawyer.get("display_name") or lawyer.get("full_name") or "An advocate"
        create_notification(
            database=db,
            user_id=complaint.get("user_id"),
            title="Case Matter Accepted",
            message=f"Advocate {lawyer_name} has accepted your matter #{complaint_id}: '{complaint.get('title')}'. You can now consult directly via chat and calling.",
            category="Case Assignment",
            type_="case_accepted",
            case_id=complaint_id,
            link=f"/cases/{complaint_id}",
        )

        complaint.pop("_id", None)
        return jsonify(
            status="success",
            message="Complaint accepted successfully.",
            complaint=make_json_safe(complaint),
        ), 200

    except PyMongoError:
        current_app.logger.exception("Could not accept complaint")
        return jsonify(status="error", error="Could not accept the complaint."), 500