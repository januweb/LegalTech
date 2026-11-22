import sys
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from flask import Flask, g

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BACKEND_DIR / "routes"))

import complaints


class ComplaintAuthContextTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.database = SimpleNamespace(
            users=Mock(),
            counters=Mock(),
            complaints=Mock(),
            case_updates=Mock(),
        )
        self.app.extensions["mongo_db"] = self.database

    def test_create_complaint_uses_middleware_user_id_and_saves_original(self):
        fields = {
            "title": "Refund request",
            "description": "I recieved no refund for INR 1200.",
            "category": "consumer",
            "language": "en",
        }
        extraction = {
            "original_text": fields["description"],
            "corrected_text": "I received no refund for INR 1200.",
            "keywords": ["refund"],
            "entities": [],
            "possible_categories": ["consumer"],
        }
        self.database.users.find_one.return_value = {"_id": "user"}

        with self.app.test_request_context(
            "/api/complaints",
            method="POST",
            json=fields,
        ):
            g.user_id = 23
            g.user_role = "customer"
            with (
                patch.object(complaints, "next_id", return_value=41),
                patch.object(complaints, "extract_complaint", return_value=extraction),
            ):
                response, status = complaints.create_complaint.__wrapped__()

        saved = self.database.complaints.insert_one.call_args.args[0]
        self.assertEqual(status, 201)
        self.assertEqual(response.get_json()["complaint"]["user_id"], 23)
        self.assertEqual(saved["user_id"], 23)
        self.assertEqual(saved["description"], fields["description"])
        self.assertEqual(saved["extracted_data"], extraction)

    def test_list_complaints_scopes_customer_records_to_middleware_user(self):
        complaint = {
            "id": 41,
            "user_id": 23,
            "title": "Refund request",
            "description": "Original facts.",
            "status": "submitted",
        }
        self.database.complaints.find.return_value.sort.return_value = [complaint]

        with self.app.test_request_context("/api/complaints"):
            g.user_id = 23
            g.user_role = "customer"
            response, status = complaints.list_complaints.__wrapped__()

        self.assertEqual(status, 200)
        self.assertEqual(response.get_json()["complaints"][0]["id"], 41)
        self.assertEqual(
            self.database.complaints.find.call_args.args[0],
            {"user_id": 23},
        )

    def test_advocate_complaint_list_includes_per_advocate_view_state(self):
        self.database.complaints.find.return_value.sort.return_value = [
            {"id": 41, "viewed_by_advocates": [23]},
            {"id": 42, "viewed_by_advocates": [52]},
            {"id": 43},
        ]
        with self.app.test_request_context("/api/complaints"):
            g.user_id = 52
            g.user_role = "lawyer"
            response, status = complaints.list_complaints.__wrapped__()

        self.assertEqual(status, 200)
        requests = response.get_json()["complaints"]
        self.assertEqual(
            [item["viewed_by_me"] for item in requests],
            [False, True, False],
        )
        self.assertNotIn("viewed_by_advocates", requests[0])

    def test_mark_request_viewed_persists_advocate_id_without_accepting(self):
        self.database.complaints.update_one.return_value = SimpleNamespace(
            matched_count=1,
        )
        with self.app.test_request_context(
            "/api/complaints/41/view",
            method="POST",
            json={},
        ):
            g.user_id = 52
            g.user_role = "lawyer"
            response, status = complaints.mark_complaint_request_viewed.__wrapped__(41)

        self.assertEqual(status, 200)
        self.assertTrue(response.get_json()["viewed"])
        query, update = self.database.complaints.update_one.call_args.args
        self.assertEqual(query["id"], 41)
        self.assertEqual(query["status"]["$in"], ["submitted", "under_review"])
        self.assertEqual(update, {"$addToSet": {"viewed_by_advocates": 52}})
        self.assertFalse(self.database.complaints.find_one_and_update.called)

    def test_mark_request_viewed_rejects_unavailable_or_assigned_requests(self):
        self.database.complaints.update_one.return_value = SimpleNamespace(
            matched_count=0,
        )
        with self.app.test_request_context(
            "/api/complaints/41/view",
            method="POST",
        ):
            g.user_id = 52
            g.user_role = "lawyer"
            response, status = complaints.mark_complaint_request_viewed.__wrapped__(41)

        self.assertEqual(status, 404)
        self.assertEqual(response.get_json()["status"], "error")

    def test_accept_complaint_uses_middleware_lawyer_id(self):
        self.database.complaints.find_one_and_update.return_value = {
            "id": 41,
            "user_id": 23,
            "assigned_lawyer_id": 52,
            "title": "Refund request",
            "status": "assigned",
        }

        with self.app.test_request_context(
            "/api/complaints/41/accept",
            method="POST",
        ):
            g.user_id = 52
            g.user_role = "lawyer"
            with patch.object(complaints, "next_id", return_value=99):
                response, status = complaints.accept_complaint.__wrapped__(41)

        self.assertEqual(status, 200)
        self.assertEqual(response.get_json()["complaint"]["assigned_lawyer_id"], 52)
        self.assertEqual(
            self.database.complaints.find_one_and_update.call_args.args[0]["id"],
            41,
        )
        self.assertEqual(
            self.database.case_updates.insert_one.call_args.args[0]["updated_by"],
            52,
        )


if __name__ == "__main__":
    unittest.main()
