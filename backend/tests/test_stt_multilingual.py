"""Multilingual, regression, and latency tests for STTService."""

from __future__ import annotations

import io
import os
import sys
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

try:
    from config import get_settings
    from stt_service import (
        EmptyAudioError,
        STTService,
        TranscriptionError,
        UncertainLanguageError,
        UnsupportedLanguageError,
        get_stt,
        stt_service,
        TRANSLATION_PROMPT,
    )
    from utils.audio_preprocess import (
        deduplicate_repeated_phrases,
        looks_like_hallucination,
        preprocess_wav,
        sanitize_multilingual_script,
    )
except ImportError:
    from backend.config import get_settings
    from backend.stt_service import (
        EmptyAudioError,
        STTService,
        TranscriptionError,
        UncertainLanguageError,
        UnsupportedLanguageError,
        get_stt,
        stt_service,
        TRANSLATION_PROMPT,
    )
    from backend.utils.audio_preprocess import (
        deduplicate_repeated_phrases,
        looks_like_hallucination,
        preprocess_wav,
        sanitize_multilingual_script,
    )


class STTServiceMultilingualTests(unittest.TestCase):
    def setUp(self):
        self.service = STTService()
        self.dummy_audio = np.ones(16000, dtype=np.float32)
        self.service._decode_audio = MagicMock(return_value=self.dummy_audio)

    def test_get_stt_returns_singleton(self):
        instance1 = get_stt()
        instance2 = get_stt()
        self.assertIs(instance1, instance2)
        self.assertIsInstance(stt_service, STTService)

    def test_automatic_language_detection_single_pass(self):
        model = MagicMock()
        model.detect_language.return_value = (
            "hi",
            0.97,
            [("hi", 0.97), ("en", 0.03)],
        )
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(text="नमस्ते दुनिया", no_speech_prob=0.01, avg_logprob=-0.1)]),
                SimpleNamespace(language="hi", language_probability=0.97),
            ),
            (
                iter([SimpleNamespace(text="Hello world", no_speech_prob=0.01, avg_logprob=-0.1)]),
                SimpleNamespace(language="en"),
            ),
        ]
        self.service._model = model

        start = time.perf_counter()
        result = self.service.transcribe("sample.wav")
        duration = time.perf_counter() - start

        self.assertEqual(result["detected_language"], "hi")
        self.assertEqual(result["transcript"], "नमस्ते दुनिया")
        self.assertEqual(result["english_translation"], "Hello world")
        self.assertEqual(model.transcribe.call_count, 2)

        transcribe_call, translate_call = model.transcribe.call_args_list
        self.assertEqual(transcribe_call.kwargs["task"], "transcribe")
        self.assertEqual(transcribe_call.kwargs["language"], "hi")
        self.assertEqual(transcribe_call.kwargs["beam_size"], 5)

        self.assertEqual(translate_call.kwargs["task"], "translate")
        self.assertEqual(translate_call.kwargs["language"], "hi")
        self.assertEqual(translate_call.kwargs["beam_size"], 5)

    def test_telugu_mixed_script_and_repetition_regression(self):
        """Verify the exact previously failing Telugu scenario:
        Raw model generated repeated text and rogue Devanagari script.
        The service must deduplicate repetitions, remove rogue script, preserve Telugu,
        preserve English code-switching ('complaint', 'refund') and amounts ('₹5,000'),
        and translate faithfully into English.
        """
        raw_telugu_hallucination = (
            "నేను నేను నేను ఆన్‌లైన్‌లో फोन ఆర్డర్ చేశాను. "
            "ఆర్డర్ చేశాను. ఆర్డర్ చేశాను. ₹5,000 refund కోసం complaint చేశాను."
        )
        faithful_english = "I ordered online and filed a complaint for a ₹5,000 refund."

        model = MagicMock()
        model.detect_language.return_value = (
            "te",
            0.96,
            [("te", 0.96)],
        )
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(text=raw_telugu_hallucination, no_speech_prob=0.01, avg_logprob=-0.1)]),
                SimpleNamespace(language="te", language_probability=0.96),
            ),
            (
                iter([SimpleNamespace(text=faithful_english, no_speech_prob=0.01, avg_logprob=-0.1)]),
                SimpleNamespace(language="en"),
            ),
        ]
        self.service._model = model

        result = self.service.transcribe("telugu_test.wav")

        self.assertEqual(result["detected_language"], "te")
        # Check that repetitive words and phrases were deduplicated
        self.assertNotIn("నేను నేను", result["transcript"])
        self.assertNotIn("ఆర్డర్ చేశాను. ఆర్డర్ చేశాను.", result["transcript"])
        # Check that rogue Devanagari 'फोन' was sanitized
        self.assertNotIn("फोन", result["transcript"])
        # Check that Telugu text and code-switching English ('refund', 'complaint') and amounts ('₹5,000') are preserved
        self.assertIn("ఆన్‌లైన్‌లో", result["transcript"])
        self.assertIn("₹5,000", result["transcript"])
        self.assertIn("refund", result["transcript"])
        self.assertIn("complaint", result["transcript"])
        # Check that faithful translation was preserved
        self.assertEqual(result["english_translation"], faithful_english)

        transcribe_call, translate_call = model.transcribe.call_args_list
        self.assertEqual(translate_call.kwargs["task"], "translate")
        self.assertEqual(translate_call.kwargs["language"], "te")
        self.assertEqual(translate_call.kwargs["beam_size"], 5)
        self.assertNotIn("initial_prompt", translate_call.kwargs)

    def test_transcribe_with_bytes_input(self):
        model = MagicMock()
        model.detect_language.return_value = ("en", 0.99, [("en", 0.99)])
        model.transcribe.return_value = (
            iter([SimpleNamespace(text="Valid audio speech", no_speech_prob=0.05, avg_logprob=-0.2)]),
            SimpleNamespace(language="en", language_probability=0.99),
        )
        self.service._model = model

        fake_wav = b"RIFF" + b"\x00" * 40
        result = self.service.transcribe(fake_wav, filename="test.wav")
        self.assertEqual(result["detected_language"], "en")
        self.assertEqual(result["transcript"], "Valid audio speech")
        self.assertEqual(result["english_translation"], "Valid audio speech")

    def test_hallucination_filtering(self):
        model = MagicMock()
        model.detect_language.return_value = ("en", 0.99, [("en", 0.99)])
        model.transcribe.return_value = (
            iter([SimpleNamespace(text="Thank you for watching.", no_speech_prob=0.05, avg_logprob=-0.2)]),
            SimpleNamespace(language="en", language_probability=0.99),
        )
        self.service._model = model

        result = self.service.transcribe("hallucination.wav")
        self.assertEqual(result["transcript"], "")
        self.assertIsNone(result["english_translation"])

    def test_multilingual_all_supported_languages(self):
        cases = [
            ("en", "Legal complaint description", "Legal complaint description"),
            ("hi", "यह एक कानूनी शिकायत है", "This is a legal complaint"),
            ("ta", "இது ஒரு சட்டப்பூர்வ புகார்", "This is a legal complaint"),
            ("te", "ఇది ఒక చట్టపరమైన ఫిర్యాదు", "This is a legal complaint"),
            ("kn", "ಇದು ಕಾನೂನು ದೂರು", "This is a legal complaint"),
        ]

        for lang, text, translation in cases:
            with self.subTest(language=lang):
                model = MagicMock()
                model.detect_language.return_value = (lang, 0.95, [(lang, 0.95)])
                if lang == "en":
                    model.transcribe.return_value = (
                        iter([SimpleNamespace(text=text, no_speech_prob=0.02, avg_logprob=-0.1)]),
                        SimpleNamespace(language="en", language_probability=0.98),
                    )
                else:
                    model.transcribe.side_effect = [
                        (
                            iter([SimpleNamespace(text=text, no_speech_prob=0.02, avg_logprob=-0.1)]),
                            SimpleNamespace(language=lang, language_probability=0.95),
                        ),
                        (
                            iter([SimpleNamespace(text=translation, no_speech_prob=0.02, avg_logprob=-0.1)]),
                            SimpleNamespace(language="en"),
                        ),
                    ]
                self.service._model = model

                res = self.service.transcribe("audio.wav")
                self.assertEqual(res["detected_language"], lang)
                self.assertEqual(res["transcript"], text)
                self.assertEqual(res["english_translation"], translation)

    def test_transcribe_file_helper_method(self):
        model = MagicMock()
        model.transcribe.return_value = (
            iter([
                SimpleNamespace(text="First chunk"),
                SimpleNamespace(text="Second chunk"),
            ]),
            SimpleNamespace(language="en"),
        )
        self.service._model = model
        text = self.service._transcribe_file("file.wav", beam_size=5)
        self.assertEqual(text, "First chunk Second chunk")


if __name__ == "__main__":
    unittest.main()
