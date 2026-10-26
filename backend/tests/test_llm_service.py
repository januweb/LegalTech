import sys
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import llm_service


SOURCE = {
    "id": "S1",
    "title": "Consumer Protection Act",
    "url": "https://example.gov/consumer-act",
    "source": "Government",
    "excerpt": "A verified excerpt containing enough context for this legal response.",
    "date": "",
    "retrieved_at": "2025-01-01T00:00:00Z",
}


def groq_response(content):
    return SimpleNamespace(
        raise_for_status=lambda: None,
        json=lambda: {"choices": [{"message": {"content": content}}]},
    )


class LegalAssistantTests(unittest.TestCase):
    def test_qwen_local_completion_uses_configured_ollama_model(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"response": "Local answer."},
        )
        with patch.object(llm_service.requests, "post", return_value=response) as post:
            answer = llm_service._generate_local_completion("Question")

        self.assertEqual(answer, "Local answer.")
        self.assertEqual(post.call_args.args[0], llm_service.OLLAMA_URL)
        self.assertEqual(post.call_args.kwargs["json"]["model"], "qwen2.5:3b")

    def test_empty_qwen_response_is_rejected(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"response": " "},
        )
        with patch.object(llm_service.requests, "post", return_value=response):
            with self.assertRaisesRegex(ValueError, "invalid response"):
                llm_service._generate_local_completion("Question")

    def test_groq_http_request_uses_existing_key_endpoint_and_model(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "GROQ_API_URL", "https://groq.example/v1/chat/completions"),
            patch.object(llm_service, "GROQ_MODEL", "test-answer-model"),
            patch.object(
                llm_service.requests,
                "post",
                return_value=groq_response("Answer."),
            ) as post,
        ):
            answer = llm_service._generate_groq_completion([
                {"role": "user", "content": "Question"},
            ])

        self.assertEqual(answer, "Answer.")
        self.assertEqual(post.call_args.args[0], "https://groq.example/v1/chat/completions")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer test-key")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "test-answer-model")

    def test_groq_http_api_error_is_reported_as_unavailable(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(
                llm_service.requests,
                "post",
                side_effect=requests.HTTPError("rate limit"),
            ),
        ):
            with self.assertRaises(llm_service.GroqUnavailable):
                llm_service._generate_groq_completion([
                    {"role": "user", "content": "Question"},
                ])

    def test_groq_answer_uses_retrieval_and_does_not_call_qwen_on_success(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[SOURCE]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value="According to the Act [S1], the consumer may file a complaint.",
            ) as groq,
            patch.object(llm_service, "_generate_local_completion") as qwen,
        ):
            result = llm_service.answer_legal_question(
                "What legal remedy does the consumer act provide?",
            )

        self.assertEqual(result["provider"], "groq")
        self.assertIn("consumer may file", result["answer"])
        self.assertEqual(result["citations"], [SOURCE])
        self.assertTrue(result["grounded"])
        self.assertIn("Original question:", groq.call_args.args[0][-1]["content"])
        self.assertIn("What legal remedy", groq.call_args.args[0][-1]["content"])
        self.assertIn(SOURCE["excerpt"], groq.call_args.args[0][-1]["content"])
        qwen.assert_not_called()

    def test_groq_timeout_falls_back_with_question_and_retrieved_context(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[SOURCE]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("timeout"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Qwen legal response.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question(
                "What legal remedy is available under the consumer act?",
            )

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertEqual(result["answer"], "Qwen legal response.")
        self.assertIn("What legal remedy", qwen.call_args.args[0])
        self.assertIn(SOURCE["excerpt"], qwen.call_args.args[0])

    def test_groq_api_error_falls_back_to_qwen(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("api error"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Qwen answer from its knowledge.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question("Explain this legal remedy.")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertIn("Qwen answer", result["answer"])
        self.assertIn("use your own model knowledge", qwen.call_args.args[0])

    def test_empty_groq_answer_falls_back_to_qwen(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service, "_generate_groq_completion", return_value="  "),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Fallback answer.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question("Question")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertEqual(result["answer"], "Fallback answer.")
        qwen.assert_called_once()

    def test_groq_cannot_answer_usable_question_falls_back_to_qwen(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[SOURCE]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value="I cannot answer based on the available information.",
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Qwen answer.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question("What legal remedy is available?")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertIn(SOURCE["excerpt"], qwen.call_args.args[0])
        self.assertIn("What legal remedy", qwen.call_args.args[0])

    def test_retrieval_failure_does_not_stop_groq_or_qwen_fallback(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(
                llm_service,
                "retrieve_legal_evidence",
                side_effect=requests.ReadTimeout("retrieval timeout"),
            ),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("no useful answer"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Knowledge-based Qwen answer.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question(
                "What legal remedy is available?",
            )

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertIn("What legal remedy", qwen.call_args.args[0])
        self.assertIn("use your own model knowledge", qwen.call_args.args[0])

    def test_missing_groq_key_uses_qwen_without_http_request(self):
        with (
            patch.dict("os.environ", {}, clear=True),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service, "requests") as http,
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Fallback answer.",
            ),
        ):
            result = llm_service.answer_legal_question("Question")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        http.post.assert_not_called()

    def test_both_providers_failing_returns_clear_error(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("api unavailable"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                side_effect=requests.ConnectionError("ollama unavailable"),
            ),
        ):
            with self.assertRaisesRegex(
                llm_service.AIProvidersUnavailable,
                "temporarily unavailable",
            ):
                llm_service.answer_legal_question("Question")

    def test_groq_stream_yields_answer_and_completion(self):
        def stream():
            yield "Groq "
            yield "stream."

        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service, "_stream_groq_completion", side_effect=lambda _: stream()),
            patch.object(llm_service, "stream_local_completion") as qwen,
        ):
            initial, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(initial, {"sources": []})
        self.assertEqual(events[:2], ["Groq ", "stream."])
        self.assertEqual(events[-1]["final"]["answer"], "Groq stream.")
        self.assertEqual(events[-1]["final"]["provider"], "groq")
        qwen.assert_not_called()

    def test_partial_groq_stream_failure_resets_before_qwen_fallback(self):
        def broken_stream():
            yield "Partial "
            raise llm_service.GroqUnavailable("stream failed")

        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service, "_stream_groq_completion", side_effect=lambda _: broken_stream()),
            patch.object(
                llm_service,
                "stream_local_completion",
                return_value=iter(["Qwen fallback"]),
            ),
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(events[0], "Partial ")
        self.assertEqual(events[1], {"reset": True})
        self.assertEqual(events[2], "Qwen fallback")
        self.assertEqual(events[-1]["final"]["answer"], "Qwen fallback")
        self.assertEqual(events[-1]["final"]["provider"], "qwen2.5:3b")

    def test_complaint_field_extraction_stays_on_local_qwen(self):
        with patch.object(
            llm_service,
            "_generate_local_completion",
            return_value=(
                '{"complainant_name":"Asha Rao","complainant_phone":"9876543210",'
                '"opposite_party_name":null,"opposite_party_address":null,'
                '"witnesses_exist":false,"witness_details":null}'
            ),
        ) as qwen, patch.object(llm_service.requests, "post") as http:
            fields = llm_service.extract_complaint_fields_local(
                "My name is Asha Rao, phone 9876543210. No witnesses.",
                1,
            )

        self.assertEqual(fields["complainant_name"], "Asha Rao")
        self.assertFalse(fields["witnesses_exist"])
        self.assertNotIn("title", fields)
        self.assertIn('"complainant_name"', qwen.call_args.args[0])
        http.assert_not_called()

    def test_invalid_local_extraction_json_is_reported(self):
        with patch.object(
            llm_service,
            "_generate_local_completion",
            return_value="not JSON",
        ):
            with self.assertRaisesRegex(ValueError, "invalid complaint field"):
                llm_service.extract_complaint_fields_local("English facts", 0)


class TranslateToEnglishTests(unittest.TestCase):
    def test_translate_to_english_groq_success(self):
        with (
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value="Faithful English translation.",
            ) as groq_mock,
            patch.object(llm_service, "_generate_local_completion") as local_mock,
        ):
            result = llm_service.translate_to_english("कच्ची शिकायत", "hi")

        self.assertEqual(result, "Faithful English translation.")
        groq_mock.assert_called_once()
        messages = groq_mock.call_args.args[0]
        self.assertEqual(messages[0]["role"], "system")
        self.assertIn("Translate this Hindi legal complaint text to English", messages[0]["content"])
        self.assertIn("Preserve all names, numbers, phone numbers, dates, amounts and legal terms exactly", messages[0]["content"])
        self.assertEqual(messages[1]["role"], "user")
        self.assertEqual(messages[1]["content"], "कच्ची शिकायत")
        local_mock.assert_not_called()

    def test_translate_to_english_groq_failure_ollama_fallback(self):
        with (
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("Groq down"),
            ) as groq_mock,
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Local English translation.",
            ) as local_mock,
        ):
            result = llm_service.translate_to_english("తీర్పు కోసం ఫిర్యాదు", "te")

        self.assertEqual(result, "Local English translation.")
        groq_mock.assert_called_once()
        local_mock.assert_called_once()
        prompt_arg = local_mock.call_args.args[0]
        self.assertIn("Translate this Telugu legal complaint text to English", prompt_arg)
        self.assertIn("తీర్పు కోసం ఫిర్యాదు", prompt_arg)
        self.assertEqual(local_mock.call_args.kwargs["options"]["temperature"], 0)

    def test_translate_to_english_both_failing_raises_error(self):
        with (
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("Groq API error"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                side_effect=requests.ConnectionError("Ollama connection refused"),
            ),
        ):
            with self.assertRaises(llm_service.AIProvidersUnavailable):
                llm_service.translate_to_english("ದೂರು ವಿವರ", "kn")

    def test_translate_to_english_chunking_over_1200_chars(self):
        sentence1 = "இது முதல் சட்டப்பூர்வ புகார் வாக்கியம். " * 20
        sentence2 = "இது இரண்டாவது சட்டப்பூர்வ புகார் வாக்கியம். " * 20
        long_text = sentence1 + sentence2
        self.assertGreater(len(long_text), 1200)

        chunks_translated = ["Translation of chunk 1.", "Translation of chunk 2."]
        with (
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=chunks_translated,
            ) as groq_mock,
        ):
            result = llm_service.translate_to_english(long_text, "ta")

        self.assertEqual(result, "Translation of chunk 1. Translation of chunk 2.")
        self.assertEqual(groq_mock.call_count, 2)


if __name__ == "__main__":
    unittest.main()
