"""Unit tests for Knowledge Base categories, topics, and verified statutory repositories."""

from pathlib import Path
from copy import deepcopy
import sys
import unittest
from flask import Flask
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
sys.path.insert(0, str(BACKEND_DIR / "routes"))

from llm_service import AIProvidersUnavailable
from routes.knowledge import (
    KNOWLEDGE_CATEGORIES,
    _TRANSLATION_CACHE,
    knowledge_bp,
)


class KnowledgeApiTests(unittest.TestCase):
    def setUp(self):
        _TRANSLATION_CACHE.clear()
        self.app = Flask(__name__)
        self.app.register_blueprint(knowledge_bp)
        self.client = self.app.test_client()

    def test_all_seven_required_categories_present(self):
        response = self.client.get("/api/knowledge/categories")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["status"], "success")

        category_ids = {c["id"] for c in data["categories"]}
        required_ids = {
            "consumer",
            "employment",
            "property",
            "family",
            "criminal",
            "civil",
            "cybercrime",
        }
        self.assertEqual(required_ids, category_ids)

    def test_category_schema_and_verified_statutes(self):
        response = self.client.get("/api/knowledge/categories")
        data = response.get_json()

        for category in data["categories"]:
            self.assertIn("id", category)
            self.assertIn("name", category)
            self.assertIn("icon", category)
            self.assertIn("description", category)
            self.assertIn("governing_statutes", category)
            self.assertIn("topics", category)
            self.assertGreater(len(category["topics"]), 0)

            for topic in category["topics"]:
                self.assertIn("id", topic)
                self.assertIn("title", topic)
                self.assertIn("summary", topic)
                self.assertIn("verified_statutes", topic)
                self.assertIn("key_rights", topic)
                self.assertIn("procedure", topic)
                self.assertGreater(len(topic["verified_statutes"]), 0)
                self.assertGreater(len(topic["key_rights"]), 0)
                self.assertGreater(len(topic["procedure"]), 0)

                for statute in topic["verified_statutes"]:
                    self.assertIn("act", statute)
                    self.assertIn("section", statute)
                    self.assertIn("summary", statute)

    def test_category_filtering(self):
        response = self.client.get("/api/knowledge/categories?category=cybercrime")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(len(data["categories"]), 1)
        self.assertEqual(data["categories"][0]["id"], "cybercrime")

    def test_topic_keyword_search(self):
        response = self.client.get("/api/knowledge/categories?q=POSH")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertTrue(any(c["id"] == "employment" for c in data["categories"]))

    def test_get_single_category_by_id(self):
        response = self.client.get("/api/knowledge/categories/consumer")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["category"]["id"], "consumer")

    def test_get_single_category_not_found(self):
        response = self.client.get("/api/knowledge/categories/nonexistent_law")
        self.assertEqual(response.status_code, 404)
        data = response.get_json()
        self.assertEqual(data["status"], "error")

    def test_get_topic_by_id(self):
        response = self.client.get("/api/knowledge/topics/fir-registration-zero-fir")
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["topic"]["id"], "fir-registration-zero-fir")
        self.assertEqual(data["category"]["id"], "criminal")


    def test_knowledge_base_route_aliases(self):
        for route in (
            "/api/knowledge",
            "/api/knowledge/",
            "/api/knowledge/categories",
            "/api/knowledge/categories/",
            "/api/knowledge-base",
            "/api/knowledge-base/",
            "/api/knowledge-base/categories",
        ):
            response = self.client.get(route)
            self.assertEqual(response.status_code, 200, f"Route {route} failed")
            data = response.get_json()
            self.assertEqual(data["status"], "success")
            self.assertEqual(data["total_categories"], 7)

        # Category and topic aliases
        cat_resp = self.client.get("/api/knowledge-base/categories/consumer")
        self.assertEqual(cat_resp.status_code, 200)
        self.assertEqual(cat_resp.get_json()["category"]["id"], "consumer")

        top_resp = self.client.get("/api/knowledge-base/topics/fir-registration-zero-fir")
        self.assertEqual(top_resp.status_code, 200)
        self.assertEqual(top_resp.get_json()["topic"]["id"], "fir-registration-zero-fir")

    def test_five_supported_language_selections_localize_full_category_content(self):
        languages = ("en", "hi", "kn", "te", "ta")

        def fake_translation(content, language, **kwargs):
            def mark(value):
                if isinstance(value, dict):
                    return {key: mark(item) for key, item in value.items()}
                if isinstance(value, list):
                    return [mark(item) for item in value]
                return f"[{language}] {value}"

            return mark(deepcopy(content)), "qwen2.5:3b"

        for language in languages:
            with self.subTest(language=language), patch(
                "routes.knowledge.translate_knowledge_content",
                side_effect=fake_translation,
            ):
                response = self.client.get(
                    f"/api/knowledge/categories?language={language}",
                )

            self.assertEqual(response.status_code, 200)
            data = response.get_json()
            self.assertEqual(data["language"], language)
            self.assertEqual(
                data["translation_status"],
                "complete",
            )
            self.assertNotIn("translation_provider", data)
            self.assertNotIn("translation_model", data)
            for category in data["categories"]:
                topic = category["topics"][0]
                if language == "en":
                    self.assertFalse(category["name"].startswith("[en]"))
                    self.assertFalse(topic["summary"].startswith("[en]"))
                else:
                    self.assertTrue(category["name"].startswith(f"[{language}]"))
                    self.assertTrue(topic["title"].startswith(f"[{language}]"))
                    self.assertTrue(topic["summary"].startswith(f"[{language}]"))
                    self.assertTrue(topic["key_rights"][0].startswith(f"[{language}]"))
                    self.assertTrue(topic["procedure"][0].startswith(f"[{language}]"))
                    self.assertTrue(
                        topic["verified_statutes"][0]["summary"].startswith(f"[{language}]")
                    )
                self.assertNotIn(f"[{language}]", topic["verified_statutes"][0]["act"])
                self.assertNotIn(f"[{language}]", topic["verified_statutes"][0]["section"])

    def test_unavailable_translation_is_explicitly_marked_as_english_fallback(self):
        with patch(
            "routes.knowledge.translate_knowledge_content",
            side_effect=AIProvidersUnavailable("translation unavailable"),
        ):
            response = self.client.get(
                "/api/knowledge/categories/consumer?language=hi",
            )

        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertEqual(data["category"]["translation_status"], "incomplete")
        self.assertEqual(data["category"]["language"], "en")
        self.assertIn("English source content", data["category"]["translation_notice"])

    def test_metadata_only_localizes_category_tabs_without_topic_payload(self):
        def fake_translation(content, language):
            return {
                "categories": [
                    {
                        key: f"[{language}] {value}"
                        for key, value in category.items()
                    }
                    for category in content["categories"]
                ],
            }, "qwen2.5:3b"

        with patch(
            "routes.knowledge.translate_knowledge_content",
            side_effect=fake_translation,
        ):
            response = self.client.get(
                "/api/knowledge/categories?language=hi&metadata_only=true",
            )

        self.assertEqual(response.status_code, 200)
        categories = response.get_json()["categories"]
        self.assertEqual(len(categories), 7)
        self.assertTrue(categories[0]["name"].startswith("[hi]"))
        self.assertEqual(categories[0]["topics"], [])
        self.assertGreater(categories[0]["topic_count"], 0)

    def test_unsupported_knowledge_language_is_rejected(self):
        response = self.client.get("/api/knowledge/categories?language=xx")
        self.assertEqual(response.status_code, 400)

    def test_removed_languages_are_rejected(self):
        for language in ("ml", "bn", "mr", "gu", "pa", "fr", "sa"):
            with self.subTest(language=language):
                response = self.client.get(
                    f"/api/knowledge/categories?language={language}",
                )
                self.assertEqual(response.status_code, 400)


    def test_knowledge_sources_endpoint(self):
        for route in ("/api/knowledge/sources", "/api/knowledge-base/sources"):
            with self.subTest(route=route):
                response = self.client.get(route)
                self.assertEqual(response.status_code, 200)
                data = response.get_json()
                self.assertEqual(data["status"], "success")
                self.assertGreater(data["total_sources"], 20)
                self.assertIn("sources", data)
                self.assertIn("last_verified_at", data)
                self.assertEqual(data["jurisdiction"], "Republic of India")

                first_source = data["sources"][0]
                self.assertIn("title", first_source)
                self.assertIn("url", first_source)
                self.assertIn("reference", first_source)
                self.assertIn("document_details", first_source)
                self.assertIn("retrieval_date", first_source)
                self.assertTrue(first_source["url"].startswith("http"))

        # Test filtering by category
        filtered_resp = self.client.get("/api/knowledge/sources?category=consumer")
        self.assertEqual(filtered_resp.status_code, 200)
        fdata = filtered_resp.get_json()
        self.assertTrue(all(s["category_id"] == "consumer" for s in fdata["sources"]))
        self.assertGreater(len(fdata["sources"]), 0)


if __name__ == "__main__":
    unittest.main()
