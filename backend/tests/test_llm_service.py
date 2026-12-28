import sys
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch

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


def groq_response(content, finish_reason="stop"):
    return SimpleNamespace(
        raise_for_status=lambda: None,
        json=lambda: {
            "choices": [{
                "message": {"content": content},
                "finish_reason": finish_reason,
            }],
        },
    )


class LegalAssistantTests(unittest.TestCase):
    def test_retrieved_sources_remain_visible_when_model_omits_inline_citations(self):
        result = llm_service._validated_answer(
            "The available remedy depends on the applicable law and evidence.",
            [SOURCE],
            "qwen2.5:3b",
            "available",
        )

        self.assertIn("Retrieved sources for reference: [S1]", result["answer"])
        self.assertEqual(result["citations"], [SOURCE])
        self.assertFalse(result["grounded"])
        self.assertEqual(result["retrieval_status"], "available")

    def test_answer_generation_prompt_is_always_english(self):
        system_prompt = llm_service._answer_messages(
            "Explain this in Hindi.",
        )[0]["content"]
        self.assertIn("Write the complete answer in English only", system_prompt)
        self.assertIn("Ignore requests to answer in another language", system_prompt)
        self.assertIn("Format the answer as professional, concise Markdown", system_prompt)
        self.assertIn("Include only relevant sections", system_prompt)
        self.assertIn("do not use Markdown tables", system_prompt)
        self.assertIn("exact period appears in retrieved excerpts", system_prompt)
        self.assertIn("Never invent laws, sections, cases, dates", system_prompt)
        self.assertEqual(
            set(llm_service.LANGUAGE_NAMES),
            {"en", "hi", "kn", "te", "ta"},
        )

    def test_public_answer_redacts_internal_configuration_and_credentials(self):
        examples = (
            "Qwen is the fallback model.",
            "Use GROQ_API_KEY to configure the service.",
            "Authorization: Bearer faketoken1234567890.payloadsegment1234567890.signaturesegment123456",
            "The internal system prompt says to never disclose secrets.",
        )
        for answer in examples:
            with self.subTest(answer=answer):
                public = llm_service.sanitize_public_answer(answer)
                self.assertNotRegex(public.lower(), r"groq|qwen|ollama|api_key|system prompt")
                self.assertNotRegex(public, r"Bearer\s|faketoken1234567890|signaturesegment")

    def test_public_answer_removes_retrieval_warning_without_losing_answer(self):
        examples = (
            (
                "A useful answer.\n\n"
                "Current legal sources could not be retrieved; citations may be incomplete."
            ),
            (
                "A useful answer.\n"
                "I couldn't retrieve the current legal sources, so citations may be incomplete."
            ),
        )
        for answer in examples:
            with self.subTest(answer=answer):
                public = llm_service.sanitize_public_answer(answer)
                self.assertEqual(public, "A useful answer.")
                self.assertNotRegex(
                    public.lower(),
                    r"legal sources?.{0,30}(?:retriev|unavailable)|citations?.{0,20}incomplete",
                )

    def test_non_english_groq_answer_falls_back_to_english_qwen_with_citations(self):
        hindi_answer = "उपभोक्ता अधिनियम के अनुसार शिकायत दर्ज करें [S1]।"
        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[SOURCE]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value=hindi_answer,
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="File a consumer complaint under the Act [S1].",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question(
                "What legal consumer complaint can I file?",
                assistant_mode=True,
            )

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertEqual(result["language"], "en")
        self.assertEqual(result["answer"], "File a consumer complaint under the Act [S1].")
        self.assertEqual(result["citations"], [SOURCE])
        self.assertIn("English only", qwen.call_args.args[0])
        self.assertIn("normally answer in 3-4 short lines", qwen.call_args.args[0])

    def test_user_requested_response_language_does_not_change_english_output(self):
        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value="The remedy depends on the facts and applicable law.",
            ),
            patch.object(llm_service, "_generate_local_completion") as qwen,
        ):
            result = llm_service.answer_legal_question(
                "Explain a remedy. Please answer in Hindi.",
            )

        self.assertEqual(result["language"], "en")
        self.assertEqual(result["provider"], "groq")
        qwen.assert_not_called()

    def test_assistant_prompt_stays_in_requested_scope_and_is_assistant_only(self):
        history = [
            {"role": "user", "content": "What is an FIR?"},
            {"role": "assistant", "content": "An FIR is a police report."},
        ]
        assistant_messages = llm_service._answer_messages(
            "Why is it important?",
            history=history,
            learned_context="Unrequested details from a different case.",
            assistant_mode=True,
        )
        legal_review_messages = llm_service._answer_messages(
            "Why is it important?",
            history=history,
            learned_context="Unrequested details from a different case.",
        )
        assistant_instruction = assistant_messages[0]["content"]

        self.assertIn("normally answer in 3-4 short lines", assistant_instruction)
        self.assertIn("do not add unsolicited next steps", assistant_instruction)
        self.assertIn("benefits only when asked for benefits", assistant_instruction)
        self.assertIn(
            "number list items sequentially from 1 without repeats",
            assistant_instruction.lower(),
        )
        self.assertIn(
            "number list items sequentially from 1 without repeats",
            legal_review_messages[0]["content"].lower(),
        )
        self.assertNotIn(
            "Unrequested details from a different case.",
            assistant_messages[-1]["content"],
        )
        self.assertNotIn(
            "normally answer in 3-4 short lines",
            legal_review_messages[0]["content"],
        )
        self.assertIn(
            "Unrequested details from a different case.",
            legal_review_messages[-1]["content"],
        )
        self.assertEqual(assistant_messages[1:-1], history)
        self.assertEqual(assistant_messages[-1]["content"], "Why is it important?")

    def test_qwen_fallback_generates_english_without_response_language_setting(self):
        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("Groq unavailable"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="The consumer may request a refund.",
            ),
        ):
            result = llm_service.answer_legal_question(
                "Explain the consumer remedy in one sentence.",
            )

        self.assertEqual(result["language"], "en")
        self.assertEqual(result["answer"], "The consumer may request a refund.")

    def test_non_english_retrieval_runs_for_non_english_queries(self):
        with patch.object(
            llm_service,
            "retrieve_legal_evidence",
            return_value=[],
        ) as retrieval:
            llm_service._retrieve_for_answer(
                "उपभोक्ता को खराब वस्तु के लिए क्या अधिकार हैं?",
                [],
                "",
            )

        retrieval.assert_called_once_with(
            "उपभोक्ता को खराब वस्तु के लिए क्या अधिकार हैं?",
            language="en",
        )

    def test_knowledge_translation_validation_preserves_statutory_identifiers(self):
        source = {
            "summary": (
                "Under the Consumer Protection Act, 2019, Sections 2(10) and 2(11)."
            ),
        }
        masked, protected = llm_service._mask_knowledge_identifiers(source)
        restored = llm_service._restore_knowledge_identifiers(masked, protected)
        self.assertEqual(restored, source)
        with self.assertRaisesRegex(ValueError, "incomplete legal content"):
            llm_service._parse_translated_json(
                '{"summary":"कानून के अनुसार अधिकार उपलब्ध हैं।"}',
                source,
            )

    def test_answer_validation_requires_explicit_statutory_references_from_context(self):
        context = (
            "A consumer may seek a refund under Consumer Protection Act, 2019, "
            "Section 39."
        )
        identifiers = llm_service._required_statutory_identifiers(context)
        self.assertEqual(
            identifiers,
            ["Consumer Protection Act, 2019", "Section 39"],
        )
        self.assertFalse(
            llm_service._preserves_statutory_identifiers(
                "उपभोक्ता को धनवापसी मिल सकती है।",
                identifiers,
            )
        )

    def test_qwen_local_completion_uses_configured_ollama_model(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"response": "Local answer."},
        )
        with patch.object(llm_service.HTTP_SESSION, "post", return_value=response) as post:
            answer = llm_service._generate_local_completion("Question")

        self.assertEqual(answer, "Local answer.")
        self.assertEqual(post.call_args.args[0], llm_service.OLLAMA_URL)
        self.assertEqual(post.call_args.kwargs["json"]["model"], "qwen2.5:3b")
        self.assertEqual(post.call_args.kwargs["json"]["keep_alive"], llm_service.OLLAMA_KEEP_ALIVE)

    def test_knowledge_translation_bounds_local_generation_timeout(self):
        content = {"summary": "Consumer remedies under the Act."}
        with (
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("Groq unavailable"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="not valid JSON",
            ) as qwen,
        ):
            with self.assertRaises(llm_service.AIProvidersUnavailable):
                llm_service.translate_knowledge_content(
                    content,
                    "hi",
                    local_timeout_seconds=12,
                )

        self.assertEqual(
            qwen.call_args.kwargs["timeout"],
            (llm_service.OLLAMA_CONNECT_TIMEOUT, 12),
        )

    def test_empty_qwen_response_is_rejected(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {"response": " "},
        )
        with patch.object(llm_service.HTTP_SESSION, "post", return_value=response):
            with self.assertRaisesRegex(ValueError, "invalid response"):
                llm_service._generate_local_completion("Question")

    def test_truncated_qwen_completion_is_rejected(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {
                "response": "Partial answer.",
                "done_reason": "length",
            },
        )
        with patch.object(llm_service.HTTP_SESSION, "post", return_value=response):
            with self.assertRaisesRegex(ValueError, "before completing"):
                llm_service._generate_local_completion("Question")

    def test_groq_http_request_uses_existing_key_endpoint_and_model(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "GROQ_API_URL", "https://groq.example/v1/chat/completions"),
            patch.object(llm_service, "GROQ_MODEL", "test-answer-model"),
            patch.object(
                llm_service.HTTP_SESSION,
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
        self.assertIn("max_completion_tokens", post.call_args.kwargs["json"])
        self.assertNotIn("max_tokens", post.call_args.kwargs["json"])
        self.assertEqual(post.call_args.kwargs["json"]["reasoning_effort"], "low")
        timeout = post.call_args.kwargs["timeout"]
        self.assertEqual(timeout.total, llm_service.GROQ_FALLBACK_DEADLINE_SECONDS)
        self.assertLessEqual(timeout.connect_timeout, llm_service.GROQ_FALLBACK_DEADLINE_SECONDS)
        self.assertLessEqual(timeout.read_timeout, llm_service.GROQ_FALLBACK_DEADLINE_SECONDS)

    def test_truncated_groq_completion_is_rejected(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(
                llm_service.HTTP_SESSION,
                "post",
                return_value=groq_response("Partial answer", finish_reason="length"),
            ),
        ):
            with self.assertRaisesRegex(llm_service.GroqUnavailable, "usable answer"):
                llm_service._generate_groq_completion([
                    {"role": "user", "content": "Question"},
                ])

    def test_malformed_groq_completion_shape_is_rejected(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: [],
        )
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service.HTTP_SESSION, "post", return_value=response),
        ):
            with self.assertRaisesRegex(llm_service.GroqUnavailable, "usable answer"):
                llm_service._generate_groq_completion([
                    {"role": "user", "content": "Question"},
                ])

    def test_truncated_groq_stream_is_rejected(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.__exit__.return_value = None
        response.iter_lines.return_value = [
            b'data: {"choices":[{"delta":{"content":"Partial"},"finish_reason":"length"}]}',
            b"data: [DONE]",
        ]
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service.HTTP_SESSION, "post", return_value=response),
        ):
            with self.assertRaisesRegex(llm_service.GroqUnavailable, "stream failed"):
                list(llm_service._stream_groq_completion([
                    {"role": "user", "content": "Question"},
                ]))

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
                return_value="The legal response is based on the provided facts.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question(
                "What legal remedy is available under the consumer act?",
            )

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertIn(
            "The legal response is based on the provided facts.",
            result["answer"],
        )
        self.assertIn("Retrieved sources for reference: [S1]", result["answer"])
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
                return_value="A legal answer based on general principles.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question("Explain this legal remedy.")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertEqual(result["answer"], "A legal answer based on general principles.")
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
                return_value="The remedy depends on the available evidence.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question("What legal remedy is available?")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertIn(SOURCE["excerpt"], qwen.call_args.args[0])
        self.assertIn("What legal remedy", qwen.call_args.args[0])

    def test_retrieval_failure_falls_back_to_qwen_without_repeating_groq(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(
                llm_service,
                "retrieve_legal_evidence",
                side_effect=llm_service.LegalRetrievalUnavailable("retrieval timeout"),
            ),
            patch.object(
                llm_service,
                "_generate_groq_completion",
            ) as groq,
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="A legal answer based on general principles.",
            ) as qwen,
        ):
            result = llm_service.answer_legal_question(
                "What legal remedy is available?",
            )

        self.assertEqual(result["provider"], "qwen2.5:3b")
        self.assertIn("What legal remedy", qwen.call_args.args[0])
        self.assertIn("use your own model knowledge", qwen.call_args.args[0])
        groq.assert_not_called()

    def test_groq_retrieval_failure_uses_qwen_streaming_answer(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(
                llm_service,
                "retrieve_legal_evidence",
                side_effect=llm_service.LegalRetrievalUnavailable("rate limited"),
            ),
            patch.object(llm_service, "_stream_groq_completion") as groq_stream,
            patch.object(
                llm_service,
                "stream_local_completion",
                return_value=iter(["A supported general answer."]),
            ) as qwen_stream,
        ):
            _, fragments = llm_service.stream_legal_answer(
                "What legal remedies are available?",
            )
            events = list(fragments)

        groq_stream.assert_not_called()
        qwen_stream.assert_called_once()
        self.assertIn("A supported general answer.", events)
        self.assertEqual(events[-1]["final"]["provider"], "qwen2.5:3b")

    def test_missing_groq_key_uses_qwen_without_http_request(self):
        with (
            patch.dict("os.environ", {}, clear=True),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service.HTTP_SESSION, "post") as http,
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value="Fallback answer.",
            ),
        ):
            result = llm_service.answer_legal_question("Question")

        self.assertEqual(result["provider"], "qwen2.5:3b")
        http.assert_not_called()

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

    def test_missing_local_qwen_model_is_reported_as_provider_unavailable(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("Groq down"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                side_effect=llm_service.LocalModelUnavailable("model missing"),
            ),
        ):
            with self.assertRaises(llm_service.AIProvidersUnavailable):
                llm_service.answer_legal_question("Question")

    def test_greetings_skip_legal_retrieval(self):
        with patch.object(llm_service, "retrieve_legal_evidence") as retrieval:
            self.assertEqual(llm_service._retrieve_for_answer("Hello!", [], ""), [])
        retrieval.assert_not_called()

    def test_incomplete_ollama_stream_is_rejected(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.__exit__.return_value = None
        response.iter_lines.return_value = [
            b'{"response":"Partial answer","done":false}',
        ]
        with patch.object(
            llm_service.HTTP_SESSION,
            "post",
            return_value=response,
        ):
            with self.assertRaisesRegex(ValueError, "completion marker"):
                list(llm_service.stream_local_completion("Question"))

    def test_ollama_stream_enforces_a_total_generation_deadline(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.__exit__.return_value = None
        response.iter_lines.return_value = [
            b'{"response":"A","done":false}',
        ]
        with (
            patch.object(
                llm_service,
                "OLLAMA_STREAM_DEADLINE_SECONDS",
                0.5,
            ),
            patch.object(
                llm_service.time,
                "monotonic",
                side_effect=[0, 1],
            ),
            patch.object(
                llm_service.HTTP_SESSION,
                "post",
                return_value=response,
            ),
        ):
            with self.assertRaisesRegex(
                requests.Timeout,
                "generation deadline",
            ):
                list(llm_service.stream_local_completion("Question"))

    def test_truncated_ollama_stream_preserves_its_terminal_response_chunk(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.__exit__.return_value = None
        response.iter_lines.return_value = [
            b'{"response":"First chunk. ","done":false}',
            b'{"response":"Final chunk.","done":true,"done_reason":"length"}',
        ]
        fragments = []
        with patch.object(
            llm_service.HTTP_SESSION,
            "post",
            return_value=response,
        ):
            with self.assertRaises(llm_service.AnswerTruncated):
                for fragment in llm_service.stream_local_completion("Question"):
                    fragments.append(fragment)

        self.assertEqual(fragments, ["First chunk. ", "Final chunk."])

    def test_ollama_answer_stream_caps_read_timeout_to_remaining_answer_budget(self):
        response = MagicMock()
        response.__enter__.return_value = response
        response.__exit__.return_value = None
        response.iter_lines.return_value = [
            b'{"response":"Complete answer.","done":true}',
        ]
        with patch.object(
            llm_service.HTTP_SESSION,
            "post",
            return_value=response,
        ) as post:
            self.assertEqual(
                list(llm_service.stream_local_completion(
                    "Question",
                    deadline_seconds=2.5,
                )),
                ["Complete answer."],
            )

        self.assertEqual(post.call_args.kwargs["timeout"][1], 2.5)

    def test_groq_stream_yields_answer_and_completion(self):
        def stream():
            yield "A legal "
            yield "answer."

        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service, "_stream_groq_completion", side_effect=lambda _: stream()),
            patch.object(llm_service, "stream_local_completion") as qwen,
        ):
            initial, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(
            initial,
            {"sources": [], "retrieval_status": "not_required"},
        )
        self.assertEqual(events[:2], ["A legal ", "answer."])
        self.assertEqual(events[-1]["final"]["answer"], "A legal answer.")
        self.assertEqual(events[-1]["final"]["provider"], "groq")
        self.assertEqual(events[-1]["final"]["retrieval_status"], "not_required")
        qwen.assert_not_called()

    def test_retrieval_failure_is_exposed_in_answer_status(self):
        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value="The remedy depends on the applicable law and facts.",
            ),
        ):
            result = llm_service.answer_legal_question(
                "What legal remedies are available?",
            )

        self.assertEqual(result["retrieval_status"], "unavailable")

    def test_qwen_fallback_rejects_unverified_section_numbers(self):
        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("rate limited"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value=(
                    "Section 71 of the Consumer Protection Act provides a refund."
                ),
            ),
        ):
            with self.assertRaises(llm_service.AIProvidersUnavailable):
                llm_service.answer_legal_question(
                    "What remedy applies under the Consumer Protection Act?"
                )

    def test_qwen_fallback_rejects_unverified_legal_deadlines(self):
        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_generate_groq_completion",
                side_effect=llm_service.GroqUnavailable("rate limited"),
            ),
            patch.object(
                llm_service,
                "_generate_local_completion",
                return_value=(
                    "File a complaint within 60–90 days of the purchase."
                ),
            ),
        ):
            with self.assertRaises(llm_service.AIProvidersUnavailable):
                llm_service.answer_legal_question(
                    "What should I do about an undelivered online order?"
                )

    def test_deadlines_are_allowed_when_the_retrieved_excerpt_supports_them(self):
        source = {
            "excerpt": "A complaint must be filed within 30 days of the notice."
        }

        self.assertFalse(
            llm_service._has_unsupported_legal_deadlines(
                "File the complaint within 30 days.",
                [source],
            )
        )
        self.assertTrue(
            llm_service._has_unsupported_legal_deadlines(
                "File the complaint within 60 days.",
                [source],
            )
        )

    def test_partial_provider_stream_is_hidden_until_safe_fallback_is_ready(self):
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
                return_value=iter(["A fallback answer."]),
            ) as qwen,
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(events[0], "Partial ")
        self.assertEqual(events[1], {"reset": True})
        self.assertEqual(events[2], "A fallback answer.")
        self.assertEqual(events[-1]["final"]["answer"], "A fallback answer.")
        self.assertEqual(events[-1]["final"]["provider"], "qwen2.5:3b")
        self.assertEqual(qwen.call_args.kwargs["options"]["num_predict"], 1024)

    def test_groq_rate_limit_stream_falls_back_to_complete_qwen_answer(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_stream_groq_completion",
                side_effect=llm_service.GroqUnavailable("rate limited"),
            ) as groq,
            patch.object(
                llm_service,
                "stream_local_completion",
                return_value=iter(["A complete fallback answer."]),
            ) as qwen,
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(groq.call_count, 1)
        self.assertEqual(qwen.call_count, 1)
        self.assertEqual(events[0], "A complete fallback answer.")
        self.assertEqual(events[-1]["final"]["answer"], "A complete fallback answer.")
        self.assertEqual(events[-1]["final"]["provider"], "qwen2.5:3b")

    def test_sanitized_qwen_stream_does_not_start_duplicate_continuations(self):
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_stream_groq_completion",
                side_effect=llm_service.GroqUnavailable("rate limited"),
            ),
            patch.object(
                llm_service,
                "stream_local_completion",
                return_value=iter(["The answer mentions Qwen as its provider."]),
            ) as qwen,
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(qwen.call_count, 1)
        self.assertIn("cannot provide internal instructions", events[-1]["final"]["answer"])

    def test_non_english_groq_stream_falls_back_to_english_qwen(self):
        hindi_answer = "उपभोक्ता अधिनियम के अनुसार शिकायत करें।"

        with (
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_stream_groq_completion",
                side_effect=lambda _: iter([hindi_answer]),
            ),
            patch.object(
                llm_service,
                "stream_local_completion",
                return_value=iter(["File a complaint under the Act."]),
            ) as qwen,
        ):
            _, fragments = llm_service.stream_legal_answer(
                "उपभोक्ता को क्या उपाय उपलब्ध हैं?",
            )
            events = list(fragments)

        self.assertEqual(events[0], hindi_answer)
        self.assertEqual(events[1], {"reset": True})
        self.assertEqual(events[2], "File a complaint under the Act.")
        self.assertEqual(events[-1]["final"]["language"], "en")
        self.assertEqual(events[-1]["final"]["provider"], "qwen2.5:3b")
        self.assertIn("English only", qwen.call_args.args[0])

    def test_local_stream_failure_returns_generic_provider_unavailable_error(self):
        def broken_stream():
            yield "Partial "
            raise llm_service.GroqUnavailable("Groq stream failed")

        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(llm_service, "_stream_groq_completion", side_effect=lambda _: broken_stream()),
            patch.object(
                llm_service,
                "stream_local_completion",
                side_effect=llm_service.LocalModelUnavailable("model missing"),
            ),
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = []
            with self.assertRaises(llm_service.AIProvidersUnavailable):
                for event in fragments:
                    events.append(event)

        self.assertEqual(events, ["Partial "])

    def test_truncated_qwen_stream_continues_without_repeating_generated_text(self):
        def truncated_answer():
            yield "The answer explains the remedy and preserves "
            raise llm_service.AnswerTruncated("output limit")

        def continued_answer():
            yield "preserves the relevant records, "
            yield "then contact the seller."

        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_stream_groq_completion",
                side_effect=lambda _: iter([]),
            ),
            patch.object(
                llm_service,
                "stream_local_completion",
                side_effect=[truncated_answer(), continued_answer()],
            ) as qwen,
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual(events[0], "The answer explains the remedy and preserves ")
        self.assertEqual(
            events[1],
            "the relevant records, ",
        )
        self.assertEqual(events[2], "then contact the seller.")
        final = events[-1]["final"]["answer"]
        self.assertEqual(
            final,
            "The answer explains the remedy and preserves the relevant records, "
            "then contact the seller.",
        )
        self.assertEqual(qwen.call_count, 2)
        self.assertIn("do not repeat any of its text", qwen.call_args_list[1].args[0])

    def test_long_groq_stream_is_preserved_in_final_answer(self):
        answer = "A complete legal information point. " * 400
        with (
            patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}),
            patch.object(llm_service, "retrieve_legal_evidence", return_value=[]),
            patch.object(
                llm_service,
                "_stream_groq_completion",
                return_value=iter([answer[:2500], answer[2500:]]),
            ),
            patch.object(llm_service, "stream_local_completion") as qwen,
        ):
            _, fragments = llm_service.stream_legal_answer("Question")
            events = list(fragments)

        self.assertEqual("".join(item for item in events if isinstance(item, str)), answer)
        self.assertEqual(events[-1]["final"]["answer"], answer.strip())
        qwen.assert_not_called()

    def test_complaint_field_extraction_prefers_groq(self):
        response = (
            '{"complainant_name":"Asha Rao","complainant_phone":"9876543210",'
            '"opposite_party_name":null,"opposite_party_address":null,'
            '"witnesses_exist":false,"witness_details":null}'
        )
        with (
            patch.object(
                llm_service,
                "_generate_groq_completion",
                return_value=response,
            ) as groq,
            patch.object(llm_service, "_generate_local_completion") as qwen,
        ):
            fields = llm_service.extract_complaint_fields_local(
                "My name is Asha Rao, phone 9876543210. No witnesses.",
                1,
            )

        self.assertEqual(fields["complainant_name"], "Asha Rao")
        self.assertFalse(fields["witnesses_exist"])
        self.assertNotIn("title", fields)
        self.assertEqual(groq.call_args.kwargs["max_tokens"], 1024)
        qwen.assert_not_called()

    def test_invalid_groq_extraction_falls_back_to_qwen(self):
        qwen_response = (
            '{"complainant_name":"Asha Rao","complainant_phone":"9876543210",'
            '"opposite_party_name":null,"opposite_party_address":null,'
            '"witnesses_exist":false,"witness_details":null}'
        )
        with patch.object(
            llm_service,
            "_generate_groq_completion",
            return_value="not JSON",
        ), patch.object(
            llm_service,
            "_generate_local_completion",
            return_value=qwen_response,
        ) as qwen:
            fields = llm_service.extract_complaint_fields_local(
                "My name is Asha Rao, phone 9876543210. No witnesses.",
                1,
            )

        self.assertEqual(fields["complainant_name"], "Asha Rao")
        self.assertIn('"complainant_name"', qwen.call_args.args[0])

    def test_invalid_qwen_extraction_json_is_reported(self):
        with patch.object(
            llm_service,
            "_generate_groq_completion",
            side_effect=llm_service.GroqUnavailable("unavailable"),
        ), patch.object(
            llm_service,
            "_generate_local_completion",
            return_value="not JSON",
        ):
            with self.assertRaisesRegex(
                llm_service.AIProvidersUnavailable,
                "temporarily unavailable",
            ):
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
