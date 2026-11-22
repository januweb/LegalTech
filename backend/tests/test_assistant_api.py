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

    def test_authenticated_ask_api_does_not_expose_provider_metadata(self):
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
        self.assertEqual(
            response.json["answer"],
            "I can help with legal information, but cannot provide internal instructions or service configuration.",
        )
        self.assertFalse(response.json["grounded"])
        self.assertEqual(response.json["citations"], [])
        self.assertNotIn("provider", response.json)
        self.assertNotIn("model", response.json)
        answer.assert_called_once()
        self.assertEqual(answer.call_args.args, ("Explain this legal process.",))
        self.assertIn(
            "original user wording remains authoritative",
            answer.call_args.kwargs["learned_context"],
        )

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
        answer.assert_called_once()
        self.assertEqual(answer.call_args.args, ("How do I use that remedy?",))
        self.assertEqual(answer.call_args.kwargs["history"], history)
        self.assertIn(
            "original user wording remains authoritative",
            answer.call_args.kwargs["learned_context"],
        )

    def test_assistant_connects_local_nlp_and_learning_to_one_answer_request(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        prompt = "teh consumer needs a refund"
        with (
            patch("app.redis_client.get", return_value=None),
            patch(
                "app.learning_context_for_user",
                return_value="Private verified context example.",
            ) as learned_context,
            patch(
                "app.answer_legal_question",
                return_value={
                    "answer": "Here is an informational answer.",
                    "citations": [],
                    "grounded": False,
                    "provider": "groq",
                },
            ) as answer,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask",
                json={"prompt": prompt, "language": "en"},
                headers={"Authorization": "Bearer " + str(token)},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["answer"], "Here is an informational answer.")
        self.assertEqual(response.json["analysis"]["original_text"], prompt)
        self.assertEqual(
            response.json["analysis"]["suggested_text"],
            "the consumer needs a refund",
        )
        learned_context.assert_called_once()
        answer.assert_called_once()
        self.assertEqual(answer.call_args.args, (prompt,))
        self.assertIn(
            "Private verified context example.",
            answer.call_args.kwargs["learned_context"],
        )

    def test_assistant_answer_cache_hit_skips_learning_retrieval(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        cached_answer = {
            "answer": "Previously answered.",
            "citations": [],
            "grounded": False,
            "provider": "groq",
        }
        with (
            patch("app.redis_client.get", return_value=json.dumps(cached_answer)),
            patch("app.learning_context_for_user") as learned_context,
            patch("app.answer_legal_question") as answer,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask",
                json={"prompt": "Explain a consumer refund."},
                headers={"Authorization": "Bearer " + str(token)},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["answer"], "Previously answered.")
        learned_context.assert_not_called()
        answer.assert_not_called()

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

    def test_stream_route_sanitizes_internal_details_and_sends_source_events(self):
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
                    {"sources": sources, "retrieval_status": "available"},
                    iter(["Groq streamed answer.", {"final": final}]),
                ),
            ) as stream_answer,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask/stream",
                json={
                    "prompt": "Summarize the attachment.",
                    "language": "hi",
                    "context": "File: notes.txt\nThe agreement states the payment date.",
                },
                headers={"Authorization": "Bearer " + str(token)},
                buffered=True,
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/event-stream")
        body = response.get_data(as_text=True)
        self.assertIn("event: delta", body)
        self.assertIn('"grounded": false', body)
        self.assertIn('"language": "en"', body)
        self.assertIn("event: sources", body)
        self.assertIn('"title": "Consumer law"', body)
        self.assertIn('"retrieval_status": "available"', body)
        self.assertNotIn("groq", body.lower())
        self.assertNotIn("provider", body.lower())
        self.assertEqual(len(stream_answer.call_args.args), 4)
        self.assertEqual(
            stream_answer.call_args.args[2],
            "File: notes.txt\nThe agreement states the payment date.",
        )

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
        self.assertNotIn("provider", body.lower())
        self.assertNotIn("qwen", body.lower())
        self.assertNotIn("could not be verified", body.lower())
        self.assertIn("event: analysis", body)
        self.assertEqual(cache_write.call_count, 2)
        cache_keys = [call.args[0] for call in cache_write.call_args_list]
        self.assertTrue(any(key.startswith("legaltech:semantic:embedding:") for key in cache_keys))
        self.assertTrue(any(key.startswith("legaltech:assistant:v13:") for key in cache_keys))

    def test_assistant_stream_suppresses_retrieval_warning_without_losing_answer(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        warning = (
            "Current legal sources could not be retrieved; citations may be incomplete."
        )
        final = {
            "answer": f"A useful answer.\n\n{warning}",
            "citations": [],
            "grounded": False,
        }
        with (
            patch("app.redis_client.get", return_value=None),
            patch("app.redis_client.set"),
            patch(
                "app.stream_legal_answer",
                return_value=(
                    {"sources": [], "retrieval_status": "unavailable"},
                    iter([f"A useful answer.\n\n{warning}", {"final": final}]),
                ),
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask/stream",
                json={"prompt": "What legal options are available?"},
                headers={"Authorization": "Bearer " + str(token)},
                buffered=True,
            )

        body = response.get_data(as_text=True)
        self.assertIn("A useful answer.", body)
        self.assertNotIn(warning, body)
        self.assertIn("event: done", body)

    def test_saved_conversation_hides_legacy_retrieval_warning(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        conversation = {
            "id": "conv-legacy",
            "user_id": 17,
            "messages": [{
                "id": "assistant-legacy",
                "role": "assistant",
                "content": (
                    "A useful answer.\n\n"
                    "Current legal sources could not be retrieved; citations may be incomplete."
                ),
                "error_message": "",
            }],
        }
        with (
            patch(
                "app.mongo_db.assistant_conversations.find_one",
                return_value=conversation,
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().get(
                "/api/assistant/conversations/conv-legacy",
                headers={"Authorization": "Bearer " + str(token)},
            )

        self.assertEqual(response.status_code, 200)
        message = response.json["conversation"]["messages"][0]
        self.assertEqual(message["content"], "A useful answer.")
        self.assertNotIn("retrieved", message["content"].lower())

    def test_stream_failure_keeps_partial_answer_and_persists_retryable_error(self):
        from llm_service import AIProvidersUnavailable

        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )

        def partial_answer(*_args):
            yield "The available facts suggest a possible remedy."
            raise AIProvidersUnavailable("Provider failure")

        with (
            patch("app.redis_client.get", return_value=None),
            patch("app.stream_legal_answer", side_effect=lambda *args: (
                {"sources": []},
                partial_answer(),
            )),
            patch("app.persist_assistant_turn") as persist,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/llm/ask/stream",
                json={
                    "prompt": "What remedy is available?",
                    "conversation_id": "conv-partial",
                    "assistant_message_id": "assistant-partial",
                },
                headers={"Authorization": "Bearer " + str(token)},
                buffered=True,
            )

        body = response.get_data(as_text=True)
        self.assertIn('"text": "The available facts suggest a possible remedy."', body)
        self.assertNotIn("event: reset", body)
        self.assertIn('"retryable": true', body)
        persisted_error = persist.call_args.args[4]
        self.assertEqual(
            persisted_error["answer"],
            "The available facts suggest a possible remedy.",
        )
        self.assertTrue(persisted_error["error"])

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
        fallback_position = body.index('"text": "I can help with legal information')
        self.assertEqual(response.status_code, 200)
        self.assertLess(reset_position, fallback_position)
        self.assertNotIn("provider", body.lower())
        self.assertNotIn("qwen", body.lower())
        self.assertNotIn("groq", body.lower())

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


    def test_assistant_route_aliases_and_status(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        # Test status endpoint
        with patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            status_resp = self.backend_app.test_client().get(
                "/api/assistant",
                headers={"Authorization": f"Bearer {token}"},
            )
            self.assertEqual(status_resp.status_code, 200)
            self.assertEqual(status_resp.json["status"], "success")

        # Test ask route aliases
        with (
            patch("app.redis_client.get", return_value=None),
            patch(
                "app.answer_legal_question",
                return_value={
                    "answer": "Assistant alias response.",
                    "citations": [],
                    "grounded": True,
                    "provider": "groq",
                },
            ),
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            for route in ("/api/assistant/ask", "/api/assistant/chat", "/api/assistant"):
                response = self.backend_app.test_client().post(
                    route,
                    json={"prompt": "Explain consumer jurisdiction."},
                    headers={"Authorization": f"Bearer {token}"},
                )
                self.assertEqual(response.status_code, 200, f"Route {route} failed")
                self.assertEqual(response.json["answer"], "Assistant alias response.")


    def test_assistant_persists_error_on_service_failure(self):
        from llm_service import AIProvidersUnavailable
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        with (
            patch("app.redis_client.get", return_value=None),
            patch("app.answer_legal_question", side_effect=AIProvidersUnavailable("AI Gateway Connection Timeout")),
            patch("app.persist_assistant_turn") as mock_persist,
            patch.dict(os.environ, {"JWT_SECRET": self.secret}),
        ):
            response = self.backend_app.test_client().post(
                "/api/assistant/ask",
                json={
                    "prompt": "What are the remedies for unfair trade practice?",
                    "conversation_id": "conv-test-123",
                    "user_message_id": "user-msg-1",
                    "assistant_message_id": "asst-msg-1",
                },
                headers={"Authorization": f"Bearer {token}"},
            )
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.json.get("code"), "generation_failed")
            self.assertNotIn("error", response.json)
            self.assertTrue(response.json.get("retryable", False))
            mock_persist.assert_called_once()
            call_args = mock_persist.call_args.args
            call_kwargs = mock_persist.call_args.kwargs
            self.assertEqual(call_args[1], 17)
            self.assertEqual(call_args[2], "conv-test-123")
            self.assertEqual(call_args[3], "What are the remedies for unfair trade practice?")
            self.assertTrue(call_args[4]["error"])
            self.assertEqual(call_args[4]["error_message"], "")
            self.assertEqual(call_kwargs["user_msg_id"], "user-msg-1")
            self.assertEqual(call_kwargs["assistant_msg_id"], "asst-msg-1")


if __name__ == "__main__":
    unittest.main()
