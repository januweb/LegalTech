import sys
from pathlib import Path
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "routes"))

from flask import Flask, g
from routes.notifications import notifications_bp, create_notification
from routes.case_management import case_management_bp


class NotificationsApiTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config["TESTING"] = True
        self.app.register_blueprint(notifications_bp)
        self.app.register_blueprint(case_management_bp)

        self.mock_notifications = MagicMock()
        self.mock_counters = MagicMock()
        self.mock_complaints = MagicMock()
        self.mock_users = MagicMock()
        self.mock_case_messages = MagicMock()

        self.database = SimpleNamespace(
            notifications=self.mock_notifications,
            counters=self.mock_counters,
            complaints=self.mock_complaints,
            users=self.mock_users,
            case_direct_messages=self.mock_case_messages,
        )
        self.app.extensions["mongo_db"] = self.database
        self.app.extensions["redis_client"] = None

    def test_create_notification_helper(self):
        self.mock_counters.find_one_and_update.return_value = {"sequence": 5}
        notif = create_notification(
            database=self.database,
            user_id=1,
            title="Matter Update",
            message="Your case has been updated.",
            category="Case Assignment",
            type_="case_accepted",
            case_id=42,
        )
        self.assertIsNotNone(notif)
        self.assertEqual(notif["id"], 5)
        self.assertEqual(notif["user_id"], 1)
        self.assertEqual(notif["case_id"], 42)
        self.assertEqual(notif["type"], "case_accepted")
        self.assertFalse(notif["is_read"])
        self.mock_notifications.insert_one.assert_called_once()

    def test_get_notifications(self):
        self.mock_notifications.find.return_value.sort.return_value.limit.return_value = [
            {"id": 1, "title": "Test 1", "is_read": False},
            {"id": 2, "title": "Test 2", "is_read": True},
        ]
        self.mock_notifications.count_documents.return_value = 1

        with self.app.test_request_context("/api/notifications", method="GET"):
            g.user_id = 1
            g.user_role = "customer"
            resp, code = self.app.view_functions["notifications.get_notifications"].__wrapped__()
            self.assertEqual(code, 200)
            data = resp.get_json()
            self.assertEqual(data["status"], "success")
            self.assertEqual(len(data["notifications"]), 2)
            self.assertEqual(data["unread_count"], 1)

    def test_mark_notification_read(self):
        self.mock_notifications.update_one.return_value = SimpleNamespace(matched_count=1)
        self.mock_notifications.count_documents.return_value = 0

        with self.app.test_request_context("/api/notifications/5/read", method="POST"):
            g.user_id = 1
            g.user_role = "customer"
            resp, code = self.app.view_functions["notifications.mark_notification_read"].__wrapped__(5)
            self.assertEqual(code, 200)
            data = resp.get_json()
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["unread_count"], 0)

    def test_mark_all_notifications_read(self):
        with self.app.test_request_context("/api/notifications/read-all", method="POST"):
            g.user_id = 1
            g.user_role = "customer"
            resp, code = self.app.view_functions["notifications.mark_all_notifications_read"].__wrapped__()
            self.assertEqual(code, 200)
            data = resp.get_json()
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["unread_count"], 0)

    def test_message_reaction_endpoint(self):
        self.mock_complaints.find_one.return_value = {"id": 10, "user_id": 1, "assigned_lawyer_id": 2}
        self.mock_users.find_one.return_value = {"id": 1, "full_name": "Client User"}
        self.mock_case_messages.find_one.return_value = {
            "id": 100,
            "complaint_id": 10,
            "reactions": []
        }

        with self.app.test_request_context(
            "/api/complaints/10/direct-messages/100/reaction",
            method="POST",
            json={"emoji": "⚖️"}
        ):
            g.user_id = 1
            g.user_role = "customer"
            resp, code = self.app.view_functions["case_management.message_reaction"].__wrapped__(10, 100)
            self.assertEqual(code, 200)
            data = resp.get_json()
            self.assertEqual(data["status"], "success")
            self.assertEqual(len(data["reactions"]), 1)
            self.assertEqual(data["reactions"][0]["emoji"], "⚖️")

    def test_chat_presence_endpoint(self):
        self.mock_complaints.find_one.return_value = {"id": 10, "user_id": 1, "assigned_lawyer_id": 2}

        with self.app.test_request_context(
            "/api/complaints/10/presence",
            method="POST",
            json={"is_typing": True}
        ):
            g.user_id = 1
            g.user_role = "customer"
            resp, code = self.app.view_functions["case_management.chat_presence"].__wrapped__(10)
            self.assertEqual(code, 200)
            data = resp.get_json()
            self.assertEqual(data["status"], "success")


if __name__ == "__main__":
    unittest.main()
