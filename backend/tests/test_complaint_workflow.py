from datetime import datetime, timezone
from io import BytesIO
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from flask import Flask, g
from requests.exceptions import RequestException
from werkzeug.datastructures import FileStorage

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from routes import complaints
import pdf_generator


DRAFT_ID = "a" * 32


def complete_details(**overrides):
    return {
        "title": "Refund not received",
        "description": "The agreed refund was not received.",
        "category": "consumer",
        "language": "en",
        "incident_date": "2026-01-03",
        "incident_location": "Bengaluru",
        "complainant_name": "Asha Rao",
        "complainant_phone": "9876543210",
        "opposite_party_name": "Example Store",
        "opposite_party_address": "12 Market Road",
        "witnesses_exist": False,
        "witness_details": "",
        "evidence_types": ["bills_receipts"],
        "supporting_documents_exist": True,
        "contacted_opposite_party": True,
        "opposite_party_response": "They said they would process it.",
        "information_confirmed": True,
        **overrides,
    }


class ComplaintWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.database = SimpleNamespace(
            complaint_drafts=Mock(),
            complaints=Mock(),
            users=Mock(),
            counters=Mock(),
            generated_documents=Mock(),
            learning_records=Mock(),
            learning_meta=Mock(),
        )
        self.database.complaint_drafts.find_one.return_value = None
        self.database.complaints.find_one.return_value = None
        self.app.extensions["mongo_db"] = self.database

    def _context(self, path, method="POST", json_body=None, data=None):
        return self.app.test_request_context(
            path,
            method=method,
            json=json_body,
            data=data,
        )

    def test_save_draft_validates_and_persists_details_and_step(self):
        details = complete_details()
        with self._context(
            "/api/complaints/drafts",
            json_body={"data": details, "step": 2},
        ):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.save_complaint_draft.__wrapped__()

        self.assertEqual(status, 200)
        draft_id = response.get_json()["draft_id"]
        self.assertRegex(draft_id, r"^[a-f0-9]{32}$")
        stored = self.database.complaint_drafts.insert_one.call_args.args[0]
        self.assertEqual(stored["user_id"], 23)
        self.assertEqual(stored["step"], 0)
        self.assertEqual(stored["data"]["complainant_name"], "Asha Rao")
        self.database.complaint_drafts.update_one.assert_called_once()
        self.assertEqual(
            self.database.complaint_drafts.update_one.call_args.args[1]["$set"]["step"],
            2,
        )

    def test_save_draft_rejects_invalid_date_and_wrong_owner(self):
        with self._context(
            "/api/complaints/drafts",
            json_body={"data": {"incident_date": "yesterday"}},
        ):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.save_complaint_draft.__wrapped__()
        self.assertEqual(status, 400)
        self.assertIn("valid date", response.get_json()["error"])

        self.database.complaint_drafts.find_one.return_value = None
        with self._context(
            "/api/complaints/drafts",
            json_body={"draft_id": DRAFT_ID, "data": {"title": "Change"}},
        ):
            g.user_id = 99
            g.user_role = "customer"
            response, status = complaints.save_complaint_draft.__wrapped__()
        self.assertEqual(status, 404)

    def test_intake_rejects_non_english_field_values(self):
        fields, error = complaints._validate_intake_fields({
            "title": "ಶೀರ್ಷಿಕೆ",
            "language": "kn",
        })
        self.assertIsNone(fields)
        self.assertIn("English", error)

    def test_intake_rejects_non_english_language_selection(self):
        fields, error = complaints._validate_intake_fields({
            "title": "Refund not received",
            "language": "hi",
        })
        self.assertIsNone(fields)
        self.assertEqual(error, "Complaint language must be English.")

    def test_upload_stores_validated_files_outside_public_tree(self):
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": {},
            "evidence": [],
        }
        with TemporaryDirectory() as directory, patch.dict(
            "os.environ",
            {"EVIDENCE_UPLOAD_DIR": directory},
        ):
            with self._context(
                f"/api/complaints/drafts/{DRAFT_ID}/evidence",
                data={
                    "files": [
                        (BytesIO(b"%PDF-1.7 test document"), "proof.pdf"),
                    ]
                },
            ):
                g.user_id = 23
                g.user_role = "customer"
                response, status = complaints.upload_complaint_evidence.__wrapped__(DRAFT_ID)

            self.assertEqual(status, 201)
            item = response.get_json()["evidence"][0]
            self.assertEqual(item["file_name"], "proof.pdf")
            self.assertNotIn("file_path", item)
            saved = list(Path(directory).rglob("*.pdf"))
            self.assertEqual(len(saved), 1)
            self.assertEqual(saved[0].read_bytes(), b"%PDF-1.7 test document")
            self.assertNotIn("proof.pdf", str(saved[0]))

    def test_upload_rejects_mismatched_content_and_unauthorized_draft(self):
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "evidence": [],
        }
        with TemporaryDirectory() as directory, patch.dict(
            "os.environ",
            {"EVIDENCE_UPLOAD_DIR": directory},
        ):
            with self._context(
                f"/api/complaints/drafts/{DRAFT_ID}/evidence",
                data={"files": [(BytesIO(b"not a pdf"), "bad.pdf")]},
            ):
                g.user_id = 23
                g.user_role = "customer"
                response, status = complaints.upload_complaint_evidence.__wrapped__(DRAFT_ID)
            self.assertEqual(status, 400)
            self.assertEqual(list(Path(directory).rglob("*.*")), [])

        self.database.complaint_drafts.find_one.return_value = None
        with self._context(
            f"/api/complaints/drafts/{DRAFT_ID}/evidence",
            data={"files": [(BytesIO(b"%PDF-valid"), "proof.pdf")]},
        ):
            g.user_id = 99
            g.user_role = "customer"
            response, status = complaints.upload_complaint_evidence.__wrapped__(DRAFT_ID)
        self.assertEqual(status, 404)

    def test_legal_review_persists_local_ai_and_nlp_results_with_sources(self):
        fields = complete_details()
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
        }
        nlp = {"original_text": fields["description"], "keywords": ["refund"]}
        with (
            self._context(
                "/api/complaints/analyze",
                json_body={**fields, "draft_id": DRAFT_ID},
            ),
            patch.object(complaints, "extract_complaint", return_value=nlp),
            patch.object(complaints, "extract_complaint_fields_local", return_value={"title": "Refund"}),
            patch.object(
                complaints,
                "answer_legal_question",
                return_value={
                    "answer": "LLM legal summary [S1]",
                    "citations": [{"id": "S1", "url": "https://law.example.test/act"}],
                    "grounded": True,
                    "provider": "groq",
                },
            ),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.analyze_complaint.__wrapped__()

        payload = response.get_json()
        self.assertEqual(status, 200)
        self.assertEqual(payload["analysis"]["legal_ai_status"], "available")
        self.assertNotIn("legal_ai_provider", payload["analysis"])
        self.assertEqual(
            payload["analysis"]["legal_review"],
            "LLM legal summary [S1]",
        )
        self.assertEqual(payload["analysis"]["ai_extraction"]["title"], "Refund")
        self.assertEqual(payload["analysis"]["legal_citations"][0]["id"], "S1")
        self.assertNotIn("source_results", payload["analysis"])
        self.assertEqual(payload["nlp_extraction"], nlp)
        saved_review = self.database.complaint_drafts.update_one.call_args.args[1]["$set"]["legal_review"]
        self.assertEqual(saved_review["nlp_extraction"], nlp)

    def test_legal_review_reports_local_model_unavailable_without_sources(self):
        fields = complete_details()
        nlp = {"original_text": fields["description"]}
        with (
            self._context("/api/complaints/analyze", json_body=fields),
            patch.object(complaints, "extract_complaint", return_value=nlp),
            patch.object(
                complaints,
                "extract_complaint_fields_local",
                side_effect=RequestException("offline"),
            ),
            patch.object(
                complaints,
                "answer_legal_question",
                side_effect=RequestException("offline"),
            ),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.analyze_complaint.__wrapped__()

        payload = response.get_json()
        self.assertEqual(status, 200)
        self.assertEqual(payload["analysis"]["legal_ai_status"], "unavailable")
        self.assertNotIn("citations", payload["analysis"])
        self.assertEqual(payload["analysis"]["ai_extraction_status"], "unavailable")

    def test_legal_review_uses_local_extraction_with_grounded_sources(self):
        fields = complete_details()
        answer = {
            "answer": "Local informational summary [S1].",
            "citations": [{"id": "S1", "url": "https://law.example.test/act"}],
            "grounded": True,
        }
        with (
            self._context("/api/complaints/analyze", json_body=fields),
            patch.object(
                complaints,
                "extract_complaint",
                return_value={"original_text": fields["description"]},
            ),
            patch.object(
                complaints,
                "extract_complaint_fields_local",
                return_value={"title": "Refund not received"},
            ) as local_extraction,
            patch.object(
                complaints,
                "answer_legal_question",
                return_value=answer,
            ),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.analyze_complaint.__wrapped__()

        analysis = response.get_json()["analysis"]
        self.assertEqual(status, 200)
        self.assertEqual(analysis["ai_extraction_status"], "available")
        self.assertEqual(
            analysis["ai_extraction"]["title"],
            "Refund not received",
        )
        self.assertEqual(analysis["legal_ai_status"], "available")
        self.assertEqual(analysis["legal_citations"][0]["id"], "S1")
        local_extraction.assert_called_once_with(fields["description"], step=0)

    def test_reportlab_generates_pdf_from_confirmed_draft(self):
        fields = complete_details()
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": fields,
            "evidence": [{"file_name": "receipt.pdf"}],
            "legal_review": {
                "summary_and_findings": "AI review summary",
            },
        }
        self.database.users.find_one.return_value = {
            "full_name": "Asha Rao",
            "email": "asha@example.test",
        }
        with TemporaryDirectory() as directory, patch.object(
            pdf_generator,
            "DOCUMENTS_DIR",
            Path(directory),
        ):
            with self._context(f"/api/complaints/drafts/{DRAFT_ID}/pdf", json_body={}):
                g.user_id = 23
                g.user_role = "customer"
                response, status = complaints.generate_complaint_draft_pdf.__wrapped__(DRAFT_ID)

            self.assertEqual(status, 200)
            self.assertTrue((Path(directory) / response.get_json()["pdf"]["file_name"]).is_file())
            self.assertEqual(self.database.complaint_drafts.update_one.call_args.args[1]["$set"]["pdf"]["dossier_id"], response.get_json()["pdf"]["dossier_id"])

    def test_submit_requires_conditional_details_and_generated_pdf(self):
        fields = complete_details(witnesses_exist=True, witness_details="")
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": fields,
            "evidence": [],
        }
        with self._context("/api/complaints", json_body={**fields, "draft_id": DRAFT_ID}):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.create_complaint.__wrapped__()
        self.assertEqual(status, 400)
        self.assertIn("witness", response.get_json()["error"].lower())
        self.database.complaints.insert_one.assert_not_called()

    def test_submit_registers_case_and_links_evidence_and_generated_pdf(self):
        fields = complete_details()
        with TemporaryDirectory() as directory:
            pdf_path = Path(directory) / "intake.pdf"
            pdf_path.write_bytes(b"%PDF-1.7")
            draft = {
                "draft_id": DRAFT_ID,
                "user_id": 23,
                "data": fields,
                "evidence": [{
                    "id": "b" * 32,
                    "file_name": "receipt.pdf",
                    "file_path": str(Path(directory) / "receipt.pdf"),
                    "content_type": "application/pdf",
                    "file_size": 100,
                }],
                "legal_review": {
                    "summary_and_findings": "AI review summary",
                },
                "pdf": {
                    "file_path": str(pdf_path),
                    "file_name": "intake.pdf",
                    "dossier_id": "LT-123",
                    "generated_at": datetime.now(timezone.utc),
                },
            }
            self.database.complaint_drafts.find_one.return_value = draft
            self.database.complaints.find_one.return_value = None
            self.database.users.find_one.return_value = {"id": 23}
            with (
                self._context(
                    "/api/complaints",
                    json_body={**fields, "draft_id": DRAFT_ID},
                ),
                patch.object(complaints, "DOCUMENTS_DIR", Path(directory)),
                patch.object(complaints, "extract_complaint", return_value={"keywords": []}),
                patch.object(complaints, "next_id", side_effect=[41, 5]),
            ):
                g.user_id = 23
                g.user_role = "customer"
                response, status = complaints.create_complaint.__wrapped__()

        payload = response.get_json()
        stored = self.database.complaints.insert_one.call_args.args[0]
        self.assertEqual(status, 201)
        self.assertEqual(payload["complaint"]["id"], 41)
        self.assertEqual(payload["complaint"]["status"], "submitted")
        self.assertEqual(payload["complaint"]["generated_pdf"]["id"], 5)
        self.assertEqual(stored["opposite_party_name"], "Example Store")
        self.assertEqual(stored["evidence"][0]["file_name"], "receipt.pdf")
        self.assertNotIn("file_path", payload["complaint"]["evidence"][0])
        self.database.generated_documents.update_one.assert_called_once()
        self.assertEqual(
            self.database.complaint_drafts.update_one.call_args.args[1]["$set"]["submitted_complaint_id"],
            41,
        )


if __name__ == "__main__":
    unittest.main()
