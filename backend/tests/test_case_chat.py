import sys
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from flask import Flask, g, jsonify

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "routes"))

import case_management


class CaseChatTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.database = SimpleNamespace(
            case_chat_sessions=Mock(),
            learning_records=Mock(),
            learning_meta=Mock(),
        )
        self.database.case_chat_sessions.find_one.return_value = {
            "messages": [],
        }
        self.app.extensions["mongo_db"] = self.database

    def _post_chat(self, answer_mock):
        with self.app.test_request_context(
            "/api/complaints/12/chat",
            method="POST",
            json={"message": "What does this law require?"},
        ):
            g.user_id = 4
            g.user_role = "customer"
            with (
                patch.object(
                    case_management,
                    "_get_authorized_complaint",
                    return_value=(
                        {
                            "id": 12,
                            "user_id": 4,
                            "title": "Consumer dispute",
                            "description": "A consumer case.",
                        },
                        None,
                    ),
                ),
                patch.object(
                    case_management,
                    "answer_legal_question",
                    answer_mock,
                ),
            ):
                return case_management.legal_chat.__wrapped__(12)

    def test_chat_persists_answer_with_official_source_metadata(self):
        source = {"id": "S1", "url": "https://law.example.test/act"}
        answer = Mock(return_value={
            "answer": "An informational answer [S1].",
            "citations": [source],
            "grounded": True,
        })
        response, status = self._post_chat(answer)

        payload = response.get_json()
        self.assertEqual(status, 200)
        self.assertEqual(payload["answer"], "An informational answer [S1].")
        self.assertEqual(payload["citations"], [source])
        self.assertTrue(payload["grounded"])
        saved_messages = (
            self.database.case_chat_sessions.update_one
            .call_args.args[1]["$push"]["messages"]["$each"]
        )
        self.assertEqual([item["role"] for item in saved_messages], [
            "user",
            "assistant",
        ])
        self.assertEqual(saved_messages[1]["citations"], [source])
        answer.assert_called_once()
        self.assertIn("Case title: Consumer dispute", answer.call_args.args[0])
        self.assertIn("Question: What does this law require?", answer.call_args.args[0])

    def test_chat_stops_before_local_model_when_case_access_is_denied(self):
        with self.app.test_request_context(
            "/api/complaints/12/chat",
            method="POST",
            json={"message": "What does this law require?"},
        ):
            g.user_id = 99
            with (
                patch.object(
                    case_management,
                    "_get_authorized_complaint",
                    return_value=(
                        None,
                        (jsonify({
                            "status": "error",
                            "message": "Forbidden",
                        }), 403),
                    ),
                ),
                patch.object(
                    case_management,
                    "answer_legal_question",
                ) as answer,
            ):
                response, status = case_management.legal_chat.__wrapped__(12)

        self.assertEqual(status, 403)
        self.assertEqual(response.get_json()["message"], "Forbidden")
        answer.assert_not_called()

    def test_chat_history_returns_only_the_current_users_thread(self):
        messages = [{
            "role": "assistant",
            "content": "Prior case response.",
        }]
        self.database.case_chat_sessions.find_one.return_value = {
            "messages": messages,
        }
        with self.app.test_request_context(
            "/api/complaints/12/chat",
            method="GET",
        ):
            g.user_id = 4
            g.user_role = "customer"
            with patch.object(
                case_management,
                "_get_authorized_complaint",
                return_value=({"id": 12, "user_id": 4}, None),
            ):
                response, status = case_management.legal_chat.__wrapped__(12)

        self.assertEqual(status, 200)
        self.assertEqual(response.get_json()["messages"], messages)
        self.database.case_chat_sessions.find_one.assert_called_once_with(
            {"complaint_id": 12, "user_id": 4},
            {"_id": False, "messages": True},
        )


if __name__ == "__main__":
    unittest.main()
