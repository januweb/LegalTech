import os
import json
import sys
from pathlib import Path
import unittest
from unittest.mock import MagicMock, patch

import jwt

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))


class AssistantApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        environment = {
            "REDIS_URL": "redis://localhost:6379/0",
            "MONGO_URI": "mongodb://localhost:27017",
            "JWT_SECRET": "assistant-test-secret-with-a-minimum-of-32-bytes",
        }
        with (
            patch.dict(os.environ, environment),
            patch("pymongo.MongoClient") as mongo_client_class,
        ):
            fake_database = MagicMock()
            fake_database.__getitem__.return_value.find_one.return_value = None
            mongo_client_class.return_value.__getitem__.return_value = fake_database
            import app

        cls.backend_app = app.app
        cls.secret = environment["JWT_SECRET"]

    def test_authenticated_ask_api_returns_groq_answer_with_provider(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        with (
            patch("app.redis_client.get", return_value=None),
            patch(
                "app.answer_legal_question",
                return_value={
                    "answer": "Groq explanation.",
                    "citations": [],
                    "grounded": False,
                    "provider": "groq",
                },
            ) as answer,
        ):
            with patch.dict(os.environ, {"JWT_SECRET": self.secret}):
                response = self.backend_app.test_client().post(
                    "/api/llm/ask",
                    json={"prompt": "Explain this legal process."},
                    headers={"Authorization": f"Bearer {token}"},
                )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["answer"], "Groq explanation.")
        self.assertFalse(response.json["grounded"])
        self.assertEqual(response.json["citations"], [])
        self.assertEqual(response.json["provider"], "groq")
        answer.assert_called_once_with("Explain this legal process.")

    def test_ask_api_requires_authentication(self):
        with patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.backend_app.test_client().post(
                "/api/llm/ask",
                json={"prompt": "Question"},
            )
        self.assertEqual(response.status_code, 401)

    def test_ask_api_passes_recent_conversation_to_assistant(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        history = [
            {"role": "user", "content": "What does the law say?"},
            {"role": "assistant", "content": "It describes a remedy."},
        ]
        with (
            patch("app.redis_client.get", return_value=None),
            patch(
                "app.answer_legal_question",
                return_value={"answer": "Here is the follow-up answer.", "citations": [], "grounded": False},
            ) as answer,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask",
                json={"prompt": "How do I use that remedy?", "history": history},
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 200)
        answer.assert_called_once_with(
            "How do I use that remedy?",
            history=history,
        )

    def test_legal_research_compatibility_route_does_not_require_web_sources(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        with (
            patch("app.redis_client.get", return_value=None),
            patch(
                "app.answer_legal_question",
                return_value={
                    "answer": "The assistant explains this remedy.",
                    "citations": [],
                    "grounded": False,
                    "provider": "groq",
                },
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/legal/research",
                json={"prompt": "Explain this remedy"},
                headers={"Authorization": "Bearer " + str(token)},
            )

        self.assertEqual(response.status_code, 200, response.get_json())
        self.assertFalse(response.json["grounded"])
        self.assertEqual(response.json["citations"], [])

    def test_stream_route_sends_groq_answer_and_source_events(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        final = {
            "answer": "Groq streamed answer.",
            "citations": [],
            "grounded": False,
            "provider": "groq",
        }
        sources = [{
            "id": "S1",
            "title": "Consumer law",
            "url": "https://example.gov/law",
            "source": "Government",
            "excerpt": "Relevant excerpt",
        }]
        with (
            patch("app.redis_client.get", return_value=None),
            patch("app.redis_client.set"),
            patch(
                "app.stream_legal_answer",
                return_value=(
                    {"sources": sources},
                    iter(["Groq streamed answer.", {"final": final}]),
                ),
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask/stream",
                json={"prompt": "Question"},
                headers={"Authorization": "Bearer " + str(token)},
                buffered=True,
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/event-stream")
        self.assertIn("event: delta", response.get_data(as_text=True))
        self.assertIn('"grounded": false', response.get_data(as_text=True))
        self.assertIn("event: sources", response.get_data(as_text=True))
        self.assertIn('"title": "Consumer law"', response.get_data(as_text=True))

    def test_stream_route_keeps_direct_qwen_answer_without_sources(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        final = {
            "answer": "A contract is an agreement that creates obligations.",
            "citations": [],
            "grounded": False,
            "provider": "qwen2.5:3b",
        }
        with (
            patch("app.redis_client.get", return_value=None),
            patch("app.redis_client.set") as cache_write,
            patch(
                "app.stream_legal_answer",
                return_value=(
                    {"sources": []},
                    iter([
                        "A contract is an agreement ",
                        "that creates obligations.",
                        {"final": final},
                    ]),
                ),
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask/stream",
                json={"prompt": "What is a contract?"},
                headers={"Authorization": "Bearer " + str(token)},
                buffered=True,
            )

        body = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 200)
        self.assertIn('"text": "A contract is an agreement "', body)
        self.assertIn('"text": "that creates obligations."', body)
        self.assertIn('"grounded": false', body)
        self.assertIn('"provider": "qwen2.5:3b"', body)
        self.assertNotIn("could not be verified", body.lower())
        cache_write.assert_called_once()

    def test_stream_route_resets_partial_groq_output_before_qwen_fallback(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        final = {
            "answer": "Qwen answer",
            "citations": [],
            "grounded": False,
            "provider": "qwen2.5:3b",
        }
        with (
            patch("app.redis_client.get", return_value=None),
            patch("app.redis_client.set"),
            patch(
                "app.stream_legal_answer",
                return_value=(
                    {},
                    iter(["Partial Groq text", {"reset": True}, "Qwen answer", {"final": final}]),
                ),
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask/stream",
                json={"prompt": "Question"},
                headers={"Authorization": "Bearer " + str(token)},
                buffered=True,
            )

        body = response.get_data(as_text=True)
        reset_position = body.index("event: reset")
        fallback_position = body.index('"text": "Qwen answer"')
        self.assertEqual(response.status_code, 200)
        self.assertLess(reset_position, fallback_position)
        self.assertIn('"provider": "qwen2.5:3b"', body)

    def test_ask_api_rejects_invalid_conversation_messages(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        with (
            patch("app.answer_legal_question") as answer,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask",
                json={"prompt": "Question", "history": [{"role": [], "content": "Earlier"}]},
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("invalid message", response.json["error"])
        answer.assert_not_called()

    def test_ask_api_uses_cached_response_without_calling_models(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        cached = {
            "answer": "Cached legal information.",
            "citations": [],
            "grounded": False,
        }
        with (
            patch("app.redis_client.get", return_value=json.dumps(cached)),
            patch("app.answer_legal_question") as answer,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask",
                json={"prompt": "Cached question."},
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["answer"], "Cached legal information.")
        self.assertIn("citations", response.json)
        answer.assert_not_called()


if __name__ == "__main__":
    unittest.main()
