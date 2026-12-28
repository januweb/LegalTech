import json
import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import jwt
from flask import Flask

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from routes.learning import (
    _cached_embedding,
    learning_bp,
    learning_context_for_user,
    store_private_document_instance,
    store_research_instance,
)
from semantic_learning import retrieve_similar_records


class LearningRecordCollection:
    def __init__(self):
        self.records = []
        self.last_query = None

    def insert_one(self, record):
        self.records.append(dict(record))

    def find_one(self, query, projection=None):
        return next(
            (
                record for record in self.records
                if all(record.get(key) == value for key, value in query.items())
            ),
            None,
        )

    def find(self, query, projection):
        self.last_query = query
        if "$or" in query:
            clauses = query["$or"]
            rows = [
                record
                for record in self.records
                if any(
                    all(record.get(key) == value for key, value in clause.items())
                    for clause in clauses
                )
            ]
        else:
            rows = [
                record for record in self.records
                if all(record.get(key) == value for key, value in query.items())
            ]
        return RecordCursor(rows)


class RecordCursor(list):
    def limit(self, size):
        return RecordCursor(self[:size])

    def sort(self, key, direction):
        return self


class LearningApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.secret = "learning-api-test-secret-with-at-least-32-bytes"

    def setUp(self):
        self.database = SimpleNamespace(
            learning_records=LearningRecordCollection(),
            learning_feedback=Mock(),
            learning_meta=Mock(),
            complaints=Mock(),
            case_chat_sessions=Mock(),
            case_direct_messages=Mock(),
            generated_documents=Mock(),
        )
        self.database.case_chat_sessions.find.return_value = RecordCursor([])
        self.database.case_direct_messages.find.return_value = RecordCursor([])
        self.database.generated_documents.find.return_value = RecordCursor([])
        self.database.learning_meta.find_one.return_value = {"version": 1}
        self.database.learning_records.update_one = Mock()
        self.database.learning_records.delete_one = Mock()
        self.app = Flask(__name__)
        self.app.register_blueprint(learning_bp)
        self.app.extensions["mongo_db"] = self.database
        self.app.extensions["redis_client"] = Mock()
        self.app.extensions["redis_client"].get.return_value = None
        self.client = self.app.test_client()

    def _headers(self, user_id=23, role="customer"):
        token = jwt.encode(
            {"sub": str(user_id), "role": role, "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        return {"Authorization": f"Bearer {token}"}

    def test_submit_correction_persists_private_pending_instance(self):
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/learning/records",
                json={
                    "question": "How do I request a refund?",
                    "answer": "My receipt shows the purchase date.",
                    "source_type": "user_correction",
                },
                headers=self._headers(),
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["record"]["verification_status"], "pending")
        record = self.database.learning_records.records[0]
        self.assertEqual(record["owner_user_id"], 23)
        self.assertEqual(record["visibility"], "private")
        self.assertEqual(record["verification_status"], "pending")
        self.assertEqual(len(record["embedding"]), 384)
        self.database.learning_meta.update_one.assert_called_once()

    def test_persisted_instance_is_retrievable_after_a_fresh_service_read(self):
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            saved = self.client.post(
                "/api/learning/records",
                json={
                    "question": "How do I request a refund?",
                    "answer": "My receipt shows the purchase date.",
                },
                headers=self._headers(),
            )

        self.assertEqual(saved.status_code, 201)
        matches = retrieve_similar_records(
            self.database.learning_records,
            "How can I get my money back?",
            user_id=23,
        )
        self.assertEqual(matches[0]["record_id"], saved.json["record"]["record_id"])

    def test_feedback_and_explicit_correction_are_stored_separately_and_pending(self):
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/learning/feedback",
                json={
                    "question": "Can I request a refund?",
                    "answer": "Check the applicable consumer law.",
                    "feedback": "not_helpful",
                    "corrected_answer": "I want a refund because the product was defective.",
                },
                headers=self._headers(),
            )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["correction_status"], "pending")
        self.database.learning_feedback.insert_one.assert_called_once()
        correction = self.database.learning_records.records[0]
        self.assertEqual(correction["owner_user_id"], 23)
        self.assertEqual(correction["verification_status"], "pending")
        self.assertEqual(correction["usable_in_answers"], True)

    def test_unverified_records_cannot_be_approved_by_lawyers(self):
        self.database.learning_records.update_one.return_value.matched_count = 1
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/learning/records/pending-id/verify",
                json={
                    "confirm": True,
                    "source_url": "https://example.gov/legal",
                    "verification_note": "Reviewed source and supporting legal context.",
                },
                headers=self._headers(role="lawyer"),
            )

        self.assertEqual(response.status_code, 403)
        self.database.learning_records.update_one.assert_not_called()

    def test_admin_verification_requires_explicit_source_and_review(self):
        self.database.learning_records.update_one.return_value.matched_count = 1
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/learning/records/pending-id/verify",
                json={
                    "confirm": True,
                    "source_url": "https://example.gov/consumer-law",
                    "verification_note": "Reviewed source and supporting legal context.",
                },
                headers=self._headers(role="admin"),
            )

        self.assertEqual(response.status_code, 200)
        update = self.database.learning_records.update_one.call_args.args[1]["$set"]
        self.assertEqual(update["visibility"], "shared")
        self.assertEqual(update["verification_status"], "verified")
        self.assertEqual(update["confidence"], 1.0)
        self.assertEqual(update["verified_by"], 23)

    def test_admin_queue_lists_only_shared_or_explicitly_submitted_review_records(self):
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.get(
                "/api/learning/records",
                headers=self._headers(role="admin"),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.database.learning_records.last_query,
            {"visibility": {"$in": ["review", "shared"]}},
        )

    def test_record_delete_is_scoped_to_owner(self):
        self.database.learning_records.delete_one.return_value.deleted_count = 0
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.delete(
                "/api/learning/records/another-users-record",
                headers=self._headers(user_id=99),
            )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            self.database.learning_records.delete_one.call_args.args[0],
            {"record_id": "another-users-record", "owner_user_id": 99},
        )

    def test_semantic_search_scopes_customer_cases_to_their_account(self):
        self.database.complaints.find.return_value = RecordCursor([{
            "id": 41,
            "user_id": 23,
            "title": "Refund for defective goods",
            "description": "The seller did not return my money.",
            "category": "consumer",
        }])
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/semantic-search",
                json={"query": "How can I get a refund for a damaged product?"},
                headers=self._headers(user_id=23, role="customer"),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.database.complaints.find.call_args.args[0],
            {"user_id": 23},
        )
        self.assertTrue(any(item["type"] == "authorized_case" for item in response.json["results"]))

    def test_semantic_search_returns_relevant_learning_for_typed_query(self):
        self.database.learning_records.insert_one({
            "record_id": "verified-refund",
            "question": "How can a consumer request a refund?",
            "answer": "Submit a complaint with the purchase receipt.",
            "embedding": [1.0, 0.0],
            "visibility": "private",
            "owner_user_id": 23,
            "usable_in_answers": True,
            "verification_status": "verified",
            "confidence": 0.95,
        })
        self.database.complaints.find.return_value = RecordCursor([])
        with (
            unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}),
            unittest.mock.patch(
                "routes.learning._cached_embedding",
                return_value=[1.0, 0.0],
            ),
        ):
            response = self.client.post(
                "/api/semantic-search",
                json={
                    "query": "What is the refund process for a consumer?",
                    "language": "en",
                },
                headers=self._headers(user_id=23, role="customer"),
            )

        self.assertEqual(response.status_code, 200)
        result = response.json["results"][0]
        self.assertEqual(result["type"], "learned_knowledge")
        self.assertEqual(result["record_id"], "verified-refund")
        self.assertIn("purchase receipt", result["text"])
        self.assertGreaterEqual(result["similarity"], 0.18)

    def test_assistant_context_uses_semantic_retrieval_for_user_prompt(self):
        self.database.learning_records.insert_one({
            "record_id": "consumer-refund",
            "question": "How can I request a refund?",
            "answer": "Keep the receipt and file a consumer complaint.",
            "embedding": [1.0, 0.0],
            "visibility": "private",
            "owner_user_id": 23,
            "usable_in_answers": True,
            "verification_status": "verified",
            "confidence": 0.95,
        })
        with unittest.mock.patch(
            "routes.learning._cached_embedding",
            return_value=[1.0, 0.0],
        ):
            context = learning_context_for_user(
                self.database,
                self.app.extensions["redis_client"],
                23,
                "How can I get my money back?",
                "en",
            )

        self.assertIn("Keep the receipt", context)
        self.assertIn("How can I request a refund?", context)
        self.assertIn("private user-supplied context", context.lower())

    def test_semantic_search_scopes_lawyer_cases_to_assigned_matters(self):
        self.database.complaints.find.return_value = RecordCursor([])
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/semantic-search",
                json={"query": "tenant eviction"},
                headers=self._headers(user_id=31, role="lawyer"),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.database.complaints.find.call_args.args[0],
            {"assigned_lawyer_id": 31},
        )

    def test_semantic_search_rejects_removed_language_codes(self):
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/semantic-search",
                json={"query": "consumer rights", "language": "fr"},
                headers=self._headers(),
            )

        self.assertEqual(response.status_code, 400)

    def test_nlp_api_returns_original_and_safe_corrections_without_authored_text_changes(self):
        text = "teh claimant Asha Rao cites Section 12 of the Act."
        with unittest.mock.patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post(
                "/api/nlp/analyze",
                json={"text": text, "language": "en"},
                headers=self._headers(),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["analysis"]["original_text"], text)
        self.assertIn("Asha Rao", response.json["analysis"]["suggested_text"])
        self.assertIn("Section 12 of the Act", response.json["analysis"]["suggested_text"])
        self.assertEqual(response.json["analysis"]["corrections"][0]["suggested"], "the")

    def test_cited_research_is_persisted_privately_and_marked_unverified(self):
        store_research_instance(
            self.database,
            23,
            "customer",
            "What is the remedy for a consumer refund dispute?",
            {
                "answer": "Check the applicable law.",
                "citations": [{
                    "title": "Consumer law",
                    "url": "https://example.gov/consumer",
                    "source": "Government",
                    "date": "2026-10-01",
                }],
                "grounded": True,
            },
        )

        record = self.database.learning_records.update_one.call_args.args[1]["$setOnInsert"]
        refresh = self.database.learning_records.update_one.call_args.args[1]["$set"]
        self.assertEqual(record["owner_user_id"], 23)
        self.assertEqual(record["visibility"], "private")
        self.assertEqual(record["source_type"], "legal_research")
        self.assertEqual(record["verification_status"], "pending")
        self.assertIn("verify current law", refresh["freshness"])
        self.assertFalse(set(record) & set(refresh))
        self.assertIn("answer", refresh)
        self.assertIn("embedding", refresh)

    def test_persisted_research_is_retrievable_after_learning_service_restart(self):
        question = "What is the consumer remedy for a delayed refund?"
        answer = {
            "answer": "A consumer may pursue the available complaint process.",
            "citations": [{
                "title": "Consumer protection law",
                "url": "https://example.gov/consumer",
                "source": "Government",
                "date": "2026-10-01",
            }],
            "grounded": True,
        }
        with unittest.mock.patch.object(
            self.database.learning_records,
            "update_one",
        ) as persist:
            store_research_instance(
                self.database,
                23,
                "customer",
                question,
                answer,
            )

        query, update = persist.call_args.args[:2]
        durable_record = {
            **update["$setOnInsert"],
            **update["$set"],
        }
        self.assertEqual(query, {"record_id": durable_record["record_id"]})

        restarted_database = SimpleNamespace(
            learning_records=LearningRecordCollection(),
            learning_meta=Mock(),
        )
        restarted_database.learning_records.insert_one(durable_record)
        with unittest.mock.patch(
            "routes.learning._cached_embedding",
            return_value=durable_record["embedding"],
        ):
            context = learning_context_for_user(
                restarted_database,
                Mock(),
                23,
                question,
            )

        self.assertIn(question, context)
        self.assertIn(answer["answer"], context)
        self.assertIn("private user-supplied context", context.lower())

    def test_embedding_cache_accepts_valid_local_model_dimensions(self):
        vector = [0.25, 0.5, 0.75]
        self.app.extensions["redis_client"].get.return_value = (
            json.dumps(vector)
        )

        with unittest.mock.patch("routes.learning.embed_text") as embed_text:
            result = _cached_embedding(
                self.database,
                self.app.extensions["redis_client"],
                "A semantic question",
                "en",
            )

        self.assertEqual(result, vector)
        embed_text.assert_not_called()

    def test_authorized_document_instance_is_private_and_never_auto_verified(self):
        store_private_document_instance(
            self.database,
            23,
            "customer",
            41,
            "receipt-1",
            "receipt.txt",
            "Purchase date 2026-01-03; defective item.",
        )

        record = self.database.learning_records.update_one.call_args.args[1]["$setOnInsert"]
        self.assertEqual(record["owner_user_id"], 23)
        self.assertEqual(record["source_type"], "application_document")
        self.assertEqual(record["verification_status"], "pending")
        self.assertEqual(record["visibility"], "private")
        self.assertTrue(record["usable_in_answers"])


if __name__ == "__main__":
    unittest.main()
