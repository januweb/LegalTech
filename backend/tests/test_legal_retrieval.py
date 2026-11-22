import json
import sys
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import legal_retrieval


class LegalRetrievalTests(unittest.TestCase):
    def test_evidence_json_parser_accepts_fenced_json_with_surrounding_text(self):
        decoded = legal_retrieval._decode_evidence_payload(
            'Search results:\n```json\n{"evidence": []}\n```\n'
        )

        self.assertEqual(decoded, {"evidence": []})

    def test_groq_browser_search_returns_validated_evidence(self):
        excerpt = (
            "An excerpt from a government legal source with sufficient length "
            "to pass the retrieval validation threshold."
        )
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {
                "choices": [{
                    "message": {
                        "content": json.dumps({
                            "evidence": [{
                                "title": "Consumer Protection Act",
                                "url": "https://example.gov/consumer-act",
                                "source": "Government",
                                "excerpt": excerpt,
                                "date": "2024-01-01",
                            }],
                        }),
                    },
                }],
            },
        )
        with patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}), patch.object(
            legal_retrieval.HTTP_SESSION,
            "post",
            return_value=response,
        ) as post:
            evidence = legal_retrieval.retrieve_legal_evidence(
                "What legal protections apply to consumers?",
            )

        self.assertEqual(len(evidence), 1)
        self.assertEqual(evidence[0]["id"], "S1")
        self.assertEqual(evidence[0]["excerpt"], excerpt)
        payload = post.call_args.kwargs["json"]
        self.assertEqual(payload["tools"], [{"type": "browser_search"}])
        self.assertEqual(payload["max_completion_tokens"], 2048)
        self.assertEqual(payload["reasoning_effort"], "low")
        self.assertEqual(
            post.call_args.args[0],
            "https://api.groq.com/openai/v1/chat/completions",
        )
        self.assertEqual(
            post.call_args.kwargs["headers"]["Authorization"],
            "Bearer test-key",
        )

    def test_retrieval_api_failure_is_distinguished_from_no_results(self):
        with patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}), patch.object(
            legal_retrieval.HTTP_SESSION,
            "post",
            side_effect=requests.ReadTimeout("timeout"),
        ):
            with self.assertRaises(legal_retrieval.LegalRetrievalUnavailable):
                legal_retrieval.retrieve_legal_evidence("Legal question")

    def test_missing_groq_key_is_a_retrieval_failure(self):
        with patch.dict("os.environ", {}, clear=True), patch.object(
            legal_retrieval.HTTP_SESSION,
            "post",
        ) as post:
            with self.assertRaises(legal_retrieval.LegalRetrievalUnavailable):
                legal_retrieval.retrieve_legal_evidence("Legal question")
        post.assert_not_called()

    def test_valid_empty_results_are_not_a_provider_failure(self):
        response = SimpleNamespace(
            raise_for_status=lambda: None,
            json=lambda: {
                "choices": [{
                    "message": {"content": '{"evidence": []}'},
                }],
            },
        )
        with patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}), patch.object(
            legal_retrieval.HTTP_SESSION,
            "post",
            return_value=response,
        ):
            self.assertEqual(
                legal_retrieval.retrieve_legal_evidence("Legal question"),
                [],
            )


if __name__ == "__main__":
    unittest.main()
