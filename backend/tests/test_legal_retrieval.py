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
        self.assertEqual(payload["max_completion_tokens"], 300)
        self.assertEqual(
            post.call_args.args[0],
            "https://api.groq.com/openai/v1/chat/completions",
        )
        self.assertEqual(
            post.call_args.kwargs["headers"]["Authorization"],
            "Bearer test-key",
        )

    def test_retrieval_api_failure_returns_no_sources(self):
        with patch.dict("os.environ", {"GROQ_API_KEY": "test-key"}), patch.object(
            legal_retrieval.HTTP_SESSION,
            "post",
            side_effect=requests.ReadTimeout("timeout"),
        ):
            self.assertEqual(
                legal_retrieval.retrieve_legal_evidence("Legal question"),
                [],
            )

    def test_missing_groq_key_skips_retrieval_request(self):
        with patch.dict("os.environ", {}, clear=True), patch.object(
            legal_retrieval.HTTP_SESSION,
            "post",
        ) as post:
            self.assertEqual(
                legal_retrieval.retrieve_legal_evidence("Legal question"),
                [],
            )
        post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
