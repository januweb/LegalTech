from datetime import datetime, timezone
from io import BytesIO
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import jwt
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

    def test_review_query_includes_details_from_all_filing_steps_as_supplied(self):
        fields = complete_details(
            incident_date="2026-02-14",
            incident_location="Mysuru",
            complainant_name="Asha Rao",
            opposite_party_name="Example Store",
            witness_details="Ravi saw the delivery.",
            witnesses_exist=True,
            evidence_types=["bills_receipts", "messages"],
            opposite_party_response="The store denied receiving the complaint.",
        )

        query = complaints.build_legal_review_query(fields, {})

        for supplied_detail in (
            '"incident_date": "2026-02-14"',
            '"incident_location": "Mysuru"',
            '"complainant_name": "Asha Rao"',
            '"opposite_party_name": "Example Store"',
            '"witness_details": "Ravi saw the delivery."',
            '"bills_receipts"',
            '"messages"',
            "The store denied receiving the complaint.",
            "Do not describe a\nprovided value as missing.",
        ):
            with self.subTest(supplied_detail=supplied_detail):
                self.assertIn(supplied_detail, query)

    def test_factual_gap_report_uses_actual_form_data_and_witness_details(self):
        fields = complete_details(
            incident_date="2026-02-14",
            incident_location="Mysuru",
            witnesses_exist=True,
            witness_details="Ravi saw the delivery.",
        )

        facts, gaps = complaints.complaint_fact_completeness(fields)
        review = complaints.append_complaint_fact_completeness(
            "Legal review summary.",
            fields,
        )

        self.assertIn("Incident date: 2026-02-14", facts)
        self.assertIn("Incident location: Mysuru", facts)
        self.assertIn("Witness details: Ravi saw the delivery.", facts)
        self.assertEqual(gaps, [])
        self.assertIn("Ravi saw the delivery.", review)
        self.assertIn("No gaps identified in the submitted form fields.", review)
        self.assertNotIn("Incident date", "\n".join(gaps))
        self.assertNotIn("Witness details", "\n".join(gaps))

    def test_factual_gap_report_marks_only_blank_or_unanswered_form_fields(self):
        fields = complete_details(
            incident_date="",
            incident_location="",
            witnesses_exist=None,
            witness_details="",
            supporting_documents_exist=None,
            contacted_opposite_party=None,
            opposite_party_response="",
        )

        facts, gaps = complaints.complaint_fact_completeness(fields)

        self.assertIn("Witness information: not provided.", facts)
        self.assertIn("Incident date", gaps)
        self.assertIn("Incident location", gaps)
        self.assertIn("Whether witnesses exist and any witness details", gaps)
        self.assertIn("Whether supporting documents exist", gaps)
        self.assertIn("Whether the opposite party was contacted", gaps)
        self.assertNotIn("Complainant name", gaps)
        self.assertNotIn("Opposite party", gaps)

    def test_no_witnesses_is_not_reported_as_missing_witness_information(self):
        fields = complete_details(
            witnesses_exist=False,
            witness_details="",
        )

        facts, gaps = complaints.complaint_fact_completeness(fields)

        self.assertTrue(any("no witnesses were reported" in fact for fact in facts))
        self.assertFalse(any("witness" in gap.lower() for gap in gaps))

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

    def test_restoring_saved_legal_review_removes_legacy_retrieval_warning(self):
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": complete_details(),
            "legal_review": {
                "legal_ai_status": "available",
                "legal_review": (
                    "Preserve the receipt.\n\n"
                    "Current legal sources could not be retrieved; citations may be incomplete."
                ),
                "summary_and_findings": (
                    "Preserve the receipt.\n\n"
                    "Current legal sources could not be retrieved; citations may be incomplete."
                ),
            },
        }
        with self._context(f"/api/complaints/drafts/{DRAFT_ID}", method="GET"):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.get_complaint_draft.__wrapped__(DRAFT_ID)

        self.assertEqual(status, 200)
        legal_review = response.get_json()["draft"]["legal_review"]
        self.assertEqual(legal_review["legal_review"], "Preserve the receipt.")
        self.assertEqual(legal_review["summary_and_findings"], "Preserve the receipt.")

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
        self.assertEqual(payload["analysis"]["legal_retrieval_status"], "available")
        self.assertNotIn("legal_ai_provider", payload["analysis"])
        self.assertTrue(
            payload["analysis"]["legal_review"].startswith("LLM legal summary [S1]")
        )
        self.assertIn("Incident date: 2026-01-03", payload["analysis"]["legal_review"])
        self.assertIn("Incident location: Bengaluru", payload["analysis"]["legal_review"])
        self.assertIn(
            "Witness details: not provided; the form records that no witnesses were reported.",
            payload["analysis"]["legal_review"],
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
        self.assertEqual(payload["analysis"]["legal_retrieval_status"], "unavailable")
        self.assertNotIn("citations", payload["analysis"])
        self.assertEqual(payload["analysis"]["ai_extraction_status"], "unavailable")
        self.assertNotIn("ai_extraction_error", payload["analysis"])
        self.assertNotIn("legal_ai_error", payload["analysis"])
        self.assertNotIn("temporarily unavailable", response.get_data(as_text=True))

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

    def test_streamed_legal_review_returns_progressive_answer_when_retrieval_fails(self):
        final = {
            "answer": "Preserve your receipt and seller communications.",
            "citations": [],
            "retrieval_status": "unavailable",
        }
        with (
            self._context(
                "/api/complaints/analyze/stream",
                json_body=complete_details(),
            ),
            patch.object(
                complaints,
                "extract_complaint",
                return_value={"original_text": "The product was never delivered."},
            ),
            patch.object(
                complaints,
                "extract_complaint_fields_local",
                return_value={"title": "Missing delivery"},
            ),
            patch.object(complaints, "analyze_text", return_value={}),
            patch.object(complaints, "learning_context_for_user", return_value=""),
            patch.object(
                complaints,
                "stream_legal_answer",
                return_value=(
                    {"sources": [], "retrieval_status": "unavailable"},
                    iter([
                        "Preserve your ",
                        "receipt and seller communications.",
                        {"final": final},
                    ]),
                ),
            ),
            patch.object(complaints, "store_research_instance"),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response = complaints.analyze_complaint.__wrapped__()
            body = response.get_data(as_text=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn('"retrieval_status": "unavailable"', body)
        self.assertIn('"text": "Preserve your "', body)
        self.assertIn('"text": "receipt and seller communications."', body)
        self.assertIn('"legal_ai_status": "available"', body)
        self.assertNotIn("Current legal sources could not be retrieved", body)

    def test_streamed_legal_review_suppresses_generated_retrieval_warning(self):
        disclaimer = (
            "Current legal sources could not be retrieved; citations may be incomplete."
        )
        final = {
            "answer": f"Preserve the receipt.\n\n{disclaimer}",
            "citations": [],
            "retrieval_status": "unavailable",
        }
        with (
            self._context(
                "/api/complaints/analyze/stream",
                json_body=complete_details(),
            ),
            patch.object(
                complaints,
                "extract_complaint",
                return_value={"original_text": "The product was never delivered."},
            ),
            patch.object(
                complaints,
                "extract_complaint_fields_local",
                return_value={"title": "Missing delivery"},
            ),
            patch.object(complaints, "analyze_text", return_value={}),
            patch.object(complaints, "learning_context_for_user", return_value=""),
            patch.object(
                complaints,
                "stream_legal_answer",
                return_value=(
                    {"sources": [], "retrieval_status": "unavailable"},
                    iter([
                        f"Preserve the receipt.\n\n{disclaimer}",
                        {"final": final},
                    ]),
                ),
            ),
            patch.object(complaints, "store_research_instance"),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response = complaints.analyze_complaint.__wrapped__()
            body = response.get_data(as_text=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn("Preserve the receipt.", body)
        self.assertNotIn(disclaimer, body)
        self.assertIn('"legal_ai_status": "available"', body)

    def test_failed_stream_persists_partial_legal_review_for_retry(self):
        def partial_answer():
            yield "The available facts indicate a possible remedy."
            raise complaints.AIProvidersUnavailable("Provider failure")

        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
        }
        with (
            self._context(
                "/api/complaints/analyze/stream",
                json_body={**complete_details(), "draft_id": DRAFT_ID},
            ),
            patch.object(
                complaints,
                "extract_complaint",
                return_value={"original_text": "The product was never delivered."},
            ),
            patch.object(
                complaints,
                "extract_complaint_fields_local",
                return_value={"title": "Missing delivery"},
            ),
            patch.object(complaints, "analyze_text", return_value={}),
            patch.object(complaints, "learning_context_for_user", return_value=""),
            patch.object(
                complaints,
                "stream_legal_answer",
                return_value=(
                    {"sources": [], "retrieval_status": "unavailable"},
                    partial_answer(),
                ),
            ),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response = complaints.analyze_complaint.__wrapped__()
            body = response.get_data(as_text=True)

        self.assertIn('"text": "The available facts indicate a possible remedy."', body)
        self.assertNotIn("event: reset", body)
        self.assertIn("event: error", body)
        saved = self.database.complaint_drafts.update_one.call_args.args[1]["$set"]["legal_review"]
        self.assertEqual(saved["legal_ai_status"], "failed")
        self.assertEqual(
            saved["legal_review"],
            "The available facts indicate a possible remedy.",
        )

    def test_streamed_legal_review_preserves_retrieved_citations(self):
        source = {
            "id": "S1",
            "title": "Consumer Protection Act",
            "url": "https://example.gov/consumer-act",
            "source": "Government",
            "excerpt": "Official legal excerpt.",
        }
        final = {
            "answer": "Review the official source [S1].",
            "citations": [source],
            "retrieval_status": "available",
        }
        with (
            self._context(
                "/api/complaints/analyze/stream",
                json_body=complete_details(),
            ),
            patch.object(
                complaints,
                "extract_complaint",
                return_value={"original_text": "Complaint facts."},
            ),
            patch.object(
                complaints,
                "extract_complaint_fields_local",
                return_value={"title": "Complaint"},
            ),
            patch.object(complaints, "analyze_text", return_value={}),
            patch.object(complaints, "learning_context_for_user", return_value=""),
            patch.object(
                complaints,
                "stream_legal_answer",
                return_value=(
                    {"sources": [source], "retrieval_status": "available"},
                    iter(["Review the official source [S1].", {"final": final}]),
                ),
            ),
            patch.object(complaints, "store_research_instance"),
        ):
            g.user_id = 23
            g.user_role = "customer"
            response = complaints.analyze_complaint.__wrapped__()
            body = response.get_data(as_text=True)

        self.assertEqual(response.status_code, 200)
        self.assertIn('"retrieval_status": "available"', body)
        self.assertIn('"id": "S1"', body)
        self.assertIn('"legal_citations"', body)

    def test_reportlab_generates_pdf_from_confirmed_draft(self):
        fields = complete_details()
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": fields,
            "evidence": [{"file_name": "receipt.pdf"}],
            "legal_review": {
                "legal_ai_status": "available",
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

    def test_pdf_generation_requires_a_completed_legal_review(self):
        self.database.complaint_drafts.find_one.return_value = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": complete_details(
                supporting_documents_exist=False,
                evidence_types=[],
            ),
            "evidence": [],
            "legal_review": {
                "legal_ai_status": "failed",
                "legal_review": "Partial legal review.",
            },
        }
        with self._context(f"/api/complaints/drafts/{DRAFT_ID}/pdf", json_body={}):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.generate_complaint_draft_pdf.__wrapped__(
                DRAFT_ID,
            )

        self.assertEqual(status, 400)
        self.assertIn("legal review", response.get_json()["error"].lower())
        self.database.users.find_one.assert_not_called()

    def test_generated_draft_pdf_is_saved_and_returned_by_download_route(self):
        fields = complete_details()
        draft = {
            "draft_id": DRAFT_ID,
            "user_id": 23,
            "data": fields,
            "evidence": [{"file_name": "receipt.pdf"}],
            "legal_review": {
                "legal_ai_status": "available",
                "legal_review": "Completed legal review.",
            },
        }
        self.database.complaint_drafts.find_one.return_value = draft
        self.database.users.find_one.return_value = {
            "full_name": "Asha Rao",
            "email": "asha@example.test",
        }

        with TemporaryDirectory() as directory:
            documents_dir = Path(directory)
            self.app.register_blueprint(complaints.complaints_bp)
            client = self.app.test_client()
            token = jwt.encode(
                {
                    "sub": "23",
                    "role": "customer",
                    "exp": int(datetime.now(timezone.utc).timestamp()) + 300,
                },
                "pdf-workflow-test-secret-0123456789",
                algorithm="HS256",
            )
            headers = {"Authorization": f"Bearer {token}"}
            with (
                patch.object(pdf_generator, "DOCUMENTS_DIR", documents_dir),
                patch.object(complaints, "DOCUMENTS_DIR", documents_dir),
                patch.dict("os.environ", {"JWT_SECRET": "pdf-workflow-test-secret-0123456789"}),
            ):
                generated = client.post(
                    f"/api/complaints/drafts/{DRAFT_ID}/pdf",
                    json={},
                    headers=headers,
                )
                payload = generated.get_json()
                self.assertEqual(generated.status_code, 200)
                self.assertEqual(payload["status"], "success")
                pdf_path = documents_dir / payload["pdf"]["file_name"]
                self.assertTrue(pdf_path.is_file())
                self.assertEqual(payload["pdf"]["dossier_id"], self.database.complaint_drafts.update_one.call_args.args[1]["$set"]["pdf"]["dossier_id"])

                draft["pdf"] = {
                    **payload["pdf"],
                    "file_path": str(pdf_path),
                }
                downloaded = client.get(
                    f"/api/complaints/drafts/{DRAFT_ID}/pdf",
                    headers=headers,
                )

                self.assertEqual(downloaded.status_code, 200)
                self.assertEqual(downloaded.mimetype, "application/pdf")
                try:
                    self.assertTrue(downloaded.data.startswith(b"%PDF-"))
                    self.assertTrue(downloaded.headers["Content-Disposition"].startswith("inline;"))
                finally:
                    downloaded.close()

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
                    "legal_ai_status": "available",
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
