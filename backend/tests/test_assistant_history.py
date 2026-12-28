"""Unit tests for Legal Assistant conversation persistence, history retrieval,
message deduplication, and ownership/privacy enforcement.
"""

from datetime import datetime, timezone
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch

import jwt

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BACKEND_DIR / "routes"))

from routes.assistant import (
    AssistantConversationNotFound,
    clean_title_from_prompt,
    generate_conversation_id,
    load_assistant_history,
    persist_assistant_turn,
)


class AssistantHistoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.jwt_secret = "test-secret-minimum-32-bytes-long-for-hmac-sha256"
        cls.environment = {
            "REDIS_URL": "redis://localhost:6379/0",
            "MONGO_URI": "mongodb://localhost:27017",
            "JWT_SECRET": cls.jwt_secret,
        }
        with (
            patch.dict(os.environ, cls.environment),
            patch("pymongo.MongoClient") as mongo_client_mock,
        ):
            cls.fake_db = MagicMock()
            mongo_client_mock.return_value.__getitem__.return_value = cls.fake_db
            import app
            cls.backend_app = app.app

    def setUp(self):
        self.env_patcher = patch.dict(os.environ, {"JWT_SECRET": self.jwt_secret})
        self.env_patcher.start()
        self.addCleanup(self.env_patcher.stop)
        self.fake_db = MagicMock()
        self.backend_app.extensions["mongo_db"] = self.fake_db
        self.client = self.backend_app.test_client()

    def _make_token(self, user_id=1, role="customer"):
        return jwt.encode(
            {"sub": str(user_id), "role": role, "exp": 4_000_000_000},
            self.jwt_secret,
            algorithm="HS256",
        )

    def test_clean_title_from_prompt(self):
        short_prompt = "What is consumer court?"
        self.assertEqual(clean_title_from_prompt(short_prompt), "What is consumer court?")

        long_prompt = "Can an employer terminate an employee without notice period when there is no misconduct proven under law?"
        title = clean_title_from_prompt(long_prompt)
        self.assertLessEqual(len(title), 50)
        self.assertTrue(title.endswith("..."))

    def test_list_conversations_for_user(self):
        token = self._make_token(user_id=10)
        mock_cursor = [
            {
                "id": "conv_1",
                "user_id": 10,
                "title": "Consumer Complaint Dispute",
                "created_at": "2026-10-28T10:00:00Z",
                "updated_at": "2026-10-28T10:30:00Z",
                "messages": [
                    {"id": "m1", "role": "user", "content": "How do I file?"},
                    {"id": "m2", "role": "assistant", "content": "File at e-Daakhil."},
                ],
            }
        ]
        self.fake_db.assistant_conversations.find.return_value.sort.return_value = mock_cursor

        response = self.client.get(
            "/api/assistant/conversations",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["status"], "success")
        self.assertEqual(len(data["conversations"]), 1)
        self.assertEqual(data["conversations"][0]["id"], "conv_1")
        self.assertEqual(data["conversations"][0]["message_count"], 2)
        self.assertEqual(data["conversations"][0]["last_message"], "File at e-Daakhil.")

        # Verified backend queried specifically for the authenticated user
        self.fake_db.assistant_conversations.find.assert_called_with(
            {"user_id": 10},
            {"_id": False},
        )

    def test_create_conversation(self):
        token = self._make_token(user_id=12)
        response = self.client.post(
            "/api/assistant/conversations",
            json={"title": "Property Tenancy Query", "response_language": "te"},
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 201)
        data = response.get_json()
        self.assertEqual(data["status"], "success")
        self.assertEqual(data["conversation"]["title"], "Property Tenancy Query")
        self.assertEqual(data["conversation"]["messages"], [])
        self.assertNotIn("response_language", data["conversation"])
        self.assertNotIn(
            "response_language",
            self.fake_db.assistant_conversations.insert_one.call_args.args[0],
        )
        self.fake_db.assistant_conversations.insert_one.assert_called_once()

    def test_response_language_preference_endpoint_is_removed(self):
        token = self._make_token(user_id=10)
        self.fake_db.assistant_conversations.find_one.return_value = {"user_id": 10}
        response = self.client.put(
            "/api/assistant/conversations/conv_1/language",
            json={"language": "kn"},
            headers={"Authorization": "Bearer " + str(token)},
        )
        self.assertEqual(response.status_code, 404)
        self.fake_db.assistant_conversations.find_one.assert_not_called()
        self.fake_db.assistant_conversations.update_one.assert_not_called()

    def test_response_language_endpoint_does_not_validate_obsolete_values(self):
        token = self._make_token(user_id=10)
        response = self.client.put(
            "/api/assistant/conversations/conv_1/language",
            json={"language": "xx"},
            headers={"Authorization": "Bearer " + str(token)},
        )
        self.assertEqual(response.status_code, 404)
        self.fake_db.assistant_conversations.find_one.assert_not_called()

    def test_get_conversation_by_id_owner_authorized(self):
        token = self._make_token(user_id=15)
        self.fake_db.assistant_conversations.find_one.return_value = {
            "id": "conv_15_abc",
            "user_id": 15,
            "title": "Bail Procedures",
            "response_language": "hi",
            "messages": [
                {"id": "m1", "role": "user", "content": "What is Section 482 BNSS?"},
                {
                    "id": "m2",
                    "role": "assistant",
                    "content": "Qwen says use GROQ_API_KEY=sample-secret.",
                    "provider": "qwen2.5:3b",
                    "model": "qwen2.5:3b",
                    "language": "hi",
                },
            ],
        }

        response = self.client.get(
            "/api/assistant/conversations/conv_15_abc",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["conversation"]["title"], "Bail Procedures")
        self.assertNotIn("response_language", data["conversation"])
        assistant_message = data["conversation"]["messages"][1]
        self.assertNotIn("provider", assistant_message)
        self.assertNotIn("model", assistant_message)
        self.assertNotIn("qwen", assistant_message["content"].lower())
        self.assertNotIn("sample-secret", response.get_data(as_text=True))

    def test_get_conversation_privacy_enforced_for_other_user(self):
        # Conversation belongs to user 20, but caller is user 99
        token = self._make_token(user_id=99)
        self.fake_db.assistant_conversations.find_one.return_value = {
            "id": "conv_private_20",
            "user_id": 20,
            "title": "Private Marital Dispute",
            "messages": [],
        }

        response = self.client.get(
            "/api/assistant/conversations/conv_private_20",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 403)
        data = response.get_json()
        self.assertEqual(data["status"], "error")
        self.assertIn("permission", data["message"].lower())

    def test_delete_conversation_privacy_enforced(self):
        # Conversation belongs to user 20, caller is user 99
        token = self._make_token(user_id=99)
        self.fake_db.assistant_conversations.find_one.return_value = {
            "id": "conv_20_del",
            "user_id": 20,
        }

        response = self.client.delete(
            "/api/assistant/conversations/conv_20_del",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 403)
        self.fake_db.assistant_conversations.delete_one.assert_not_called()

    def test_delete_conversation_success_for_owner(self):
        token = self._make_token(user_id=25)
        self.fake_db.assistant_conversations.find_one.return_value = {
            "id": "conv_25_del",
            "user_id": 25,
        }

        response = self.client.delete(
            "/api/assistant/conversations/conv_25_del",
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 200)
        self.fake_db.assistant_conversations.delete_one.assert_called_once_with({
            "id": "conv_25_del",
            "user_id": 25,
        })

    def test_add_message_deduplication(self):
        token = self._make_token(user_id=30)
        self.fake_db.assistant_conversations.find_one.return_value = {
            "id": "conv_30_dup",
            "user_id": 30,
            "messages": [{"id": "existing-msg-1", "role": "user", "content": "Hello"}],
        }

        response = self.client.post(
            "/api/assistant/conversations/conv_30_dup/messages",
            json={"id": "existing-msg-1", "role": "user", "content": "Hello"},
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["message"], "Message already saved.")
        self.fake_db.assistant_conversations.update_one.assert_not_called()

    def test_persist_assistant_turn_helper(self):
        mock_db = MagicMock()
        mock_db.assistant_conversations.find_one.return_value = None

        cid = persist_assistant_turn(
            mock_db,
            user_id=45,
            conversation_id=None,
            prompt="What is cyber financial fraud golden hour?",
            answer_payload={
                "answer": "## Summary\nReport the fraud promptly.\n\n## Recommended Actions\n- Contact 1930.",
                "citations": ["IT Act Section 66D"],
                "provider": "groq",
                "grounded": True,
                "language": "en",
            },
            user_msg_id="u-101",
            assistant_msg_id="a-102",
        )
        self.assertTrue(cid.startswith("conv_"))
        mock_db.assistant_conversations.insert_one.assert_called_once()
        mock_db.assistant_conversations.update_one.assert_called_once()
        update_args = mock_db.assistant_conversations.update_one.call_args[0]
        self.assertEqual(update_args[0]["id"], cid)
        self.assertEqual(update_args[0]["user_id"], 45)
        self.assertNotIn("response_language", update_args[1]["$set"])
        pushed_messages = update_args[1]["$push"]["messages"]["$each"]
        self.assertEqual(len(pushed_messages), 2)
        self.assertEqual(pushed_messages[0]["id"], "u-101")
        self.assertEqual(pushed_messages[1]["id"], "a-102")
        self.assertEqual(
            pushed_messages[1]["content"],
            "## Summary\nReport the fraud promptly.\n\n## Recommended Actions\n- Contact 1930.",
        )
        self.assertNotIn("language", pushed_messages[0])
        self.assertNotIn("language", pushed_messages[1])
        self.assertNotIn("provider", pushed_messages[1])
        self.assertNotIn("model", pushed_messages[1])

    def test_load_assistant_history_is_scoped_and_excludes_current_turn(self):
        database = MagicMock()
        database.assistant_conversations.find_one.return_value = {
            "messages": [
                {"id": "user-1", "role": "user", "content": "What is an FIR?"},
                {"id": "assistant-1", "role": "assistant", "content": "An FIR is a report."},
                {"id": "user-2", "role": "user", "content": "Why is it important?"},
                {"id": "assistant-2", "role": "assistant", "content": "It starts investigation."},
                {"id": "user-current", "role": "user", "content": "Current question"},
                {"id": "assistant-current", "role": "assistant", "content": ""},
                {"id": "error-1", "role": "assistant", "content": "Partial", "error": True},
            ],
        }

        history = load_assistant_history(
            database,
            user_id=23,
            conversation_id="conversation-a",
            current_user_msg_id="user-current",
            current_assistant_msg_id="assistant-current",
        )

        self.assertEqual(
            history,
            [
                {"role": "user", "content": "What is an FIR?"},
                {"role": "assistant", "content": "An FIR is a report."},
                {"role": "user", "content": "Why is it important?"},
                {"role": "assistant", "content": "It starts investigation."},
            ],
        )
        database.assistant_conversations.find_one.assert_called_once_with(
            {"id": "conversation-a", "user_id": 23},
            {"_id": False, "messages": True},
        )

    def test_load_assistant_history_rejects_missing_or_other_users_conversation(self):
        database = MagicMock()
        database.assistant_conversations.find_one.return_value = None

        with self.assertRaises(AssistantConversationNotFound):
            load_assistant_history(database, 23, "another-users-chat")


if __name__ == "__main__":
    unittest.main()
