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
