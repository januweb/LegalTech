import sys
import unittest
from pathlib import Path
from datetime import datetime, timedelta, timezone

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from semantic_learning import (
    EMBEDDING_DIMENSIONS,
    analyze_text,
    build_answer_context,
    cosine_similarity,
    embed_text,
    retrieve_similar_records,
)


class _Cursor(list):
    def limit(self, size):
        return _Cursor(self[:size])


class _LearningCollection:
    def __init__(self, records):
        self.records = records
        self.query = None

    def find(self, query, projection):
        self.query = query
        clauses = query["$or"]
        allowed = []
        for record in self.records:
            if (
                record.get("visibility") == "shared"
                and record.get("verification_status") == "verified"
            ):
                allowed.append(record)
            elif any(
                record.get("visibility") == clause.get("visibility")
                and record.get("owner_user_id") == clause.get("owner_user_id")
                and record.get("usable_in_answers") is True
                for clause in clauses
                if clause.get("visibility") == "private"
            ):
                allowed.append(record)
        return _Cursor(allowed)


class SemanticLearningTests(unittest.TestCase):
    def test_hash_embeddings_are_repeatable_and_normalized(self):
        first = embed_text("consumer refund and defective product")
        second = embed_text("consumer refund and defective product")

        self.assertEqual(len(first), EMBEDDING_DIMENSIONS)
        self.assertEqual(first, second)
        self.assertAlmostEqual(sum(value * value for value in first), 1.0, places=5)

    def test_cross_language_legal_concepts_retrieve_related_instances(self):
        english = embed_text("consumer refund for defective goods")
        hindi = embed_text("उपभोक्ता धनवापसी खराब सामान")
        unrelated = embed_text("family divorce child custody")

        self.assertGreater(cosine_similarity(english, hindi), 0.1)
        self.assertGreater(
            cosine_similarity(english, hindi),
            cosine_similarity(english, unrelated),
        )

    def test_instance_learning_retrieves_similar_example_with_provenance(self):
        records = [{
            "record_id": "verified-refund",
            "visibility": "shared",
            "verification_status": "verified",
            "expires_at": datetime.now(timezone.utc) + timedelta(days=30),
            "usable_in_answers": True,
            "question": "How can a customer get money back for a defective item?",
            "answer": "Follow the reviewed consumer-protection guidance.",
            "source": "Authorized legal research review",
            "source_url": "https://example.gov/consumer",
            "confidence": 1.0,
            "freshness": "Reviewed 2026-10-01",
            "embedding": embed_text(
                "How can a customer get money back for a defective item?"
            ),
        }]
        collection = _LearningCollection(records)

        matches = retrieve_similar_records(
            collection,
            "consumer refund for a defective product",
            user_id=8,
        )

        self.assertEqual(matches[0]["record_id"], "verified-refund")
        self.assertGreaterEqual(matches[0]["similarity"], 0.18)
        context = build_answer_context(matches)
        self.assertIn("Authorized legal research review", context)
        self.assertIn("Reviewed 2026-10-01", context)
        self.assertIn("explicitly reviewed and verified", context)

    def test_private_examples_are_scoped_to_the_owner(self):
        record = {
            "record_id": "private-correction",
            "visibility": "private",
            "verification_status": "pending",
            "usable_in_answers": True,
            "owner_user_id": 7,
            "question": "What is my filing deadline?",
            "answer": "My personal note says to check the notice date.",
            "source": "Explicit user correction",
            "confidence": 0.5,
            "freshness": "Not independently verified",
            "embedding": embed_text("What is my filing deadline?"),
        }
        collection = _LearningCollection([record])

        own_results = retrieve_similar_records(
            collection,
            "filing deadline",
            user_id=7,
        )
        other_results = retrieve_similar_records(
            collection,
            "filing deadline",
            user_id=9,
        )

        self.assertEqual(len(own_results), 1)
        self.assertEqual(other_results, [])
        self.assertIn(
            "not independently verified legal authority",
            build_answer_context(own_results),
        )
        self.assertIn({"visibility": "private", "owner_user_id": 9, "usable_in_answers": True}, collection.query["$or"])

    def test_correction_suggestions_preserve_identifiers_and_original_text(self):
        original = (
            "teh tenant Asha Rao filed Case No. ABC-123 under Section 420 of IPC "
            "on 2024-01-02 for ₹1,200."
        )
        result = analyze_text(original, "en")

        self.assertEqual(result["original_text"], original)
        self.assertIn("the tenant", result["suggested_text"])
        self.assertIn("Asha Rao", result["suggested_text"])
        self.assertIn("ABC-123", result["suggested_text"])
        self.assertIn("Section 420 of IPC", result["suggested_text"])
        self.assertIn("2024-01-02", result["suggested_text"])
        self.assertIn("₹1,200", result["suggested_text"])
        self.assertEqual(result["corrections"][0]["original"], "teh")
        self.assertTrue(result["corrections"][0]["auto_applicable"])

    def test_non_english_analysis_does_not_apply_english_dictionary_rules(self):
        text = "plaintee"
        result = analyze_text(text, "fr")

        self.assertEqual(result["original_text"], text)
        self.assertEqual(result["suggested_text"], text)
        self.assertEqual(result["corrections"], [])

    def test_invalid_language_falls_back_to_english(self):
        self.assertEqual(analyze_text("Hello", "invalid")["language"], "en")

    def test_ambiguous_spelling_is_only_suggested_in_legal_context(self):
        sculpture = analyze_text("The statue in the park is damaged.", "en")
        legal_text = analyze_text("The statue is cited under this law.", "en")

        self.assertEqual(sculpture["suggested_text"], sculpture["original_text"])
        self.assertEqual(sculpture["corrections"], [])
        self.assertIn("statute", legal_text["suggested_text"])
        self.assertEqual(legal_text["corrections"][0]["confidence"], 0.82)


if __name__ == "__main__":
    unittest.main()
