import io
import os
import sys
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
import wave
from unittest.mock import MagicMock, patch

import jwt
import numpy as np
from flask import Flask

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from routes.voice import voice_bp
from stt_service import (
    EmptyAudioError,
    STTService,
    TranscriptionError,
    UncertainLanguageError,
    UnsupportedLanguageError,
)


class STTServiceTests(unittest.TestCase):
    def setUp(self):
        self.service = STTService()
        self.service._decode_audio = MagicMock(
            return_value=np.ones(16000, dtype=np.float32)
        )

    def test_transcribes_supported_languages_and_translates_separately(self):
        for language in ("ta", "te", "kn", "hi"):
            with self.subTest(language=language):
                model = MagicMock()
                model.detect_language.return_value = (
                    language,
                    0.95,
                    [(language, 0.95)],
                )
                model.transcribe.side_effect = [
                    (
                        iter([SimpleNamespace(
                            text="original words",
                            no_speech_prob=0.1,
                            avg_logprob=-0.2,
                        )]),
                        SimpleNamespace(language=language),
                    ),
                    (
                        iter([SimpleNamespace(
                            text="English words",
                            no_speech_prob=0.1,
                            avg_logprob=-0.2,
                        )]),
                        SimpleNamespace(language="en"),
                    ),
                ]
                self.service._model = model

                result = self.service.transcribe("sample.wav")

                self.assertEqual(result, {
                    "detected_language": language,
                    "transcript": "original words",
                    "english_translation": "English words",
                })
                self.assertEqual(model.transcribe.call_count, 2)
                original_call, translation_call = (
                    model.transcribe.call_args_list
                )
                self.assertEqual(original_call.kwargs["task"], "transcribe")
                self.assertEqual(original_call.kwargs["language"], language)
                self.assertEqual(original_call.kwargs["beam_size"], 5)
                self.assertEqual(translation_call.kwargs["task"], "translate")
                self.assertEqual(
                    translation_call.kwargs["language"],
                    language,
                )
                self.assertEqual(translation_call.kwargs["beam_size"], 5)
                self.assertIs(
                    original_call.args[0],
                    translation_call.args[0],
                )

    def test_english_transcript_does_not_run_translation_pass(self):
        model = MagicMock()
        model.detect_language.return_value = (
            "en",
            0.99,
            [("en", 0.99)],
        )
        model.transcribe.return_value = (
            iter([SimpleNamespace(
                text="English transcript",
                no_speech_prob=0.1,
                avg_logprob=-0.2,
            )]),
            SimpleNamespace(language="en"),
        )
        self.service._model = model

        result = self.service.transcribe("sample.wav")

        self.assertEqual(result["detected_language"], "en")
        self.assertEqual(result["transcript"], "English transcript")
        self.assertEqual(
            result["english_translation"],
            "English transcript",
        )
        model.transcribe.assert_called_once()
        self.assertEqual(model.transcribe.call_args.kwargs["beam_size"], 5)
        model.detect_language.assert_called_once()

    def test_empty_original_transcript_is_not_translated(self):
        model = MagicMock()
        model.detect_language.return_value = (
            "hi",
            0.95,
            [("hi", 0.95)],
        )
        model.transcribe.return_value = (
            iter([]),
            SimpleNamespace(language="hi"),
        )
        self.service._model = model

        result = self.service.transcribe("silent.wav")

        self.assertEqual(result, {
            "detected_language": "hi",
            "transcript": "",
            "english_translation": None,
        })
        self.assertEqual(model.transcribe.call_count, 2)

    @patch("llm_service.translate_to_english")
    def test_non_english_translation_uses_whisper_only(self, mock_translate_to_english):
        model = MagicMock()
        model.detect_language.return_value = (
            "hi",
            0.95,
            [("hi", 0.95)],
        )
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(
                    text="मुझे कानूनी मदद चाहिए",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="hi"),
            ),
            (
                iter([SimpleNamespace(
                    text="I need legal help",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="en"),
            ),
        ]
        self.service._model = model

        result = self.service.transcribe("sample.wav")

        self.assertEqual(result["detected_language"], "hi")
        self.assertEqual(result["transcript"], "मुझे कानूनी मदद चाहिए")
        self.assertEqual(result["english_translation"], "I need legal help")
        mock_translate_to_english.assert_not_called()

    def test_manual_language_selection_skips_automatic_detection(self):
        model = MagicMock()
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(
                    text="ಕನ್ನಡದ ಮೂಲ ಪಠ್ಯ",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="kn", language_probability=1.0),
            ),
            (
                iter([SimpleNamespace(
                    text="Faithful English translation",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="en", language_probability=1.0),
            ),
        ]
        self.service._model = model

        result = self.service.transcribe("sample.wav", language="kn")

        self.assertEqual(result["detected_language"], "kn")
        self.assertEqual(result["transcript"], "ಕನ್ನಡದ ಮೂಲ ಪಠ್ಯ")
        self.assertEqual(
            result["english_translation"],
            "Faithful English translation",
        )
        model.detect_language.assert_not_called()
        original_call, translation_call = model.transcribe.call_args_list
        self.assertEqual(original_call.kwargs["language"], "kn")
        self.assertEqual(translation_call.kwargs["task"], "translate")
        self.assertEqual(translation_call.kwargs["language"], "kn")

    def test_low_confidence_language_detection_picks_best_supported_in_auto_mode(self):
        model = MagicMock()
        model.detect_language.return_value = (
            "hi",
            0.42,
            [("hi", 0.42), ("en", 0.20)],
        )
        model.transcribe.return_value = (
            iter([SimpleNamespace(
                text="uncertain transcript",
                no_speech_prob=0.1,
                avg_logprob=-0.2,
            )]),
            SimpleNamespace(language="hi", language_probability=0.42),
        )
        self.service._model = model

        result = self.service.transcribe("uncertain.wav")
        self.assertEqual(result["detected_language"], "hi")
        self.assertEqual(result["transcript"], "uncertain transcript")

    def test_rejects_unsupported_manual_language_before_decoding(self):
        with self.assertRaises(UnsupportedLanguageError):
            self.service.transcribe("sample.wav", language="fr")

        self.service._decode_audio.assert_not_called()

    def test_transcribes_segments_without_manual_filter(self):
        model = MagicMock()
        model.detect_language.return_value = ("en", 0.99, [("en", 0.99)])
        model.transcribe.return_value = (
            iter([
                SimpleNamespace(
                    text="first words",
                    no_speech_prob=0.9,
                    avg_logprob=-1.5,
                ),
                SimpleNamespace(
                    text="spoken words",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                ),
            ]),
            SimpleNamespace(language="en"),
        )
        self.service._model = model

        result = self.service.transcribe("sample.wav")

        self.assertEqual(result["transcript"], "first words spoken words")

    def test_unsupported_detected_language_filters_to_supported_language(self):
        model = MagicMock()
        model.detect_language.return_value = (
            "fr",
            0.85,
            [("fr", 0.85), ("en", 0.15)],
        )
        model.transcribe.return_value = (
            iter([SimpleNamespace(
                text="transcript",
                no_speech_prob=0.1,
                avg_logprob=-0.2,
            )]),
            SimpleNamespace(language="en"),
        )
        self.service._model = model

        result = self.service.transcribe("sample.wav")
        self.assertEqual(result["detected_language"], "en")

    def test_translation_failure_returns_transcript_with_none_translation(self):
        model = MagicMock()
        model.detect_language.return_value = ("ta", 0.95, [("ta", 0.95)])
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(
                    text="original words",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="ta"),
            ),
            RuntimeError("whisper translation failed"),
        ]
        self.service._model = model

        result = self.service.transcribe("sample.wav")

        self.assertEqual(result, {
            "detected_language": "ta",
            "transcript": "original words",
            "english_translation": None,
        })

    def test_transcribe_uses_whisper_translation_when_available(self):
        model = MagicMock()
        model.detect_language.return_value = ("ta", 0.95, [("ta", 0.95)])
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(
                    text="original words",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="ta"),
            ),
            (
                iter([SimpleNamespace(
                    text="English translation words",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="en"),
            ),
        ]
        self.service._model = model

        result = self.service.transcribe("sample.wav")

        self.assertEqual(result, {
            "detected_language": "ta",
            "transcript": "original words",
            "english_translation": "English translation words",
        })
        self.assertEqual(model.transcribe.call_count, 2)
        self.assertEqual(model.transcribe.call_args_list[1].kwargs["task"], "translate")

    def test_rejects_empty_decoded_audio_before_inference(self):
        self.service._decode_audio.return_value = np.zeros(
            0,
            dtype=np.float32,
        )
        model = MagicMock()
        self.service._model = model

        with self.assertRaises(EmptyAudioError):
            self.service.transcribe("empty.wav")

        model.transcribe.assert_not_called()

    def test_reuses_configured_cpu_int8_model(self):
        model = MagicMock()
        model.detect_language.return_value = ("en", 0.99, [("en", 0.99)])
        model.transcribe.side_effect = [
            (
                iter([SimpleNamespace(
                    text="first transcript",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="en"),
            ),
            (
                iter([SimpleNamespace(
                    text="second transcript",
                    no_speech_prob=0.1,
                    avg_logprob=-0.2,
                )]),
                SimpleNamespace(language="en"),
            ),
        ]
        service = STTService()
        service._decode_audio = MagicMock(return_value=np.ones(16000, dtype=np.float32))
        with (
            patch.dict(os.environ, {
                "WHISPER_MODEL": "base",
                "WHISPER_DEVICE": "cpu",
                "WHISPER_COMPUTE_TYPE": "int8",
            }),
            patch(
                "faster_whisper.WhisperModel",
                return_value=model,
            ) as model_factory,
        ):
            service.transcribe("first.wav")
            service.transcribe("second.wav")

        model_factory.assert_called_once_with(
            "base",
            device="cpu",
            compute_type="int8",
        )
        self.assertEqual(model.transcribe.call_count, 2)

    def test_defaults_to_large_v3_model(self):
        model = MagicMock()
        service = STTService()
        with patch.dict(os.environ):
            os.environ.pop("WHISPER_MODEL", None)
            os.environ.pop("WHISPER_DEVICE", None)
            os.environ.pop("WHISPER_COMPUTE_TYPE", None)
            with patch(
                "faster_whisper.WhisperModel",
                return_value=model,
            ) as model_factory:
                loaded_model = service._load_model()

        self.assertIs(loaded_model, model)
        model_factory.assert_called_once_with(
            "large-v3",
            device="cuda",
            compute_type="int8_float16",
        )

    def test_audio_decoder_resamples_to_mono_sixteen_kilohertz(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            audio_path = Path(temp_dir) / "recording.wav"
            with wave.open(str(audio_path), "wb") as recording:
                recording.setnchannels(1)
                recording.setsampwidth(2)
                recording.setframerate(8000)
                recording.writeframes(b"\x00\x00" * 800)

            decoded_audio = STTService()._decode_audio(str(audio_path))

        self.assertEqual(decoded_audio.shape, (1600,))


class VoiceRouteTests(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.config["TESTING"] = True
        app.register_blueprint(voice_bp)
        self.client = app.test_client()
        self.secret = "voice-test-secret-with-at-least-32-bytes"

    def authorization_headers(self):
        token = jwt.encode(
            {"sub": "17", "role": "customer", "exp": 4_000_000_000},
            self.secret,
            algorithm="HS256",
        )
        return {"Authorization": f"Bearer {token}"}

    def post_audio(
        self,
        filename="recording.wav",
        data=b"audio bytes",
        language=None,
    ):
        upload = {"audio": (io.BytesIO(data), filename)}
        if language is not None:
            upload["language"] = language
        with patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            return self.client.post(
                "/api/voice/transcribe",
                data=upload,
                content_type="multipart/form-data",
                headers=self.authorization_headers(),
            )

    @patch("routes.voice.stt_service.transcribe")
    def test_returns_transcript_and_translation(self, transcribe):
        transcribe.return_value = {
            "detected_language": "ta",
            "transcript": "Tamil transcript",
            "english_translation": "English translation",
        }

        response = self.post_audio()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["detected_language"], "ta")
        self.assertEqual(response.json["transcript"], "Tamil transcript")
        self.assertEqual(
            response.json["english_translation"],
            "English translation",
        )
        transcribe.assert_called_once()
        self.assertIsNone(transcribe.call_args.kwargs["language"])
        self.assertFalse(Path(transcribe.call_args.args[0]).exists())

    @patch("routes.voice.stt_service.transcribe")
    def test_passes_selected_language_to_stt_service(self, transcribe):
        transcribe.return_value = {
            "detected_language": "kn",
            "transcript": "ಕನ್ನಡದ ಮೂಲ ಪಠ್ಯ",
            "english_translation": "Faithful English translation",
        }

        response = self.post_audio(language="kn")

        self.assertEqual(response.status_code, 200)
        transcribe.assert_called_once()
        self.assertEqual(transcribe.call_args.kwargs["language"], "kn")

    @patch("routes.voice.stt_service.transcribe")
    def test_rejects_unsupported_spoken_language(self, transcribe):
        response = self.post_audio(language="fr")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json["status"], "error")
        transcribe.assert_not_called()

    @patch(
        "routes.voice.stt_service.transcribe",
        side_effect=UncertainLanguageError("kn", 0.42),
    )
    def test_uncertain_language_requests_manual_selection(self, transcribe):
        response = self.post_audio()

        self.assertEqual(response.status_code, 422)
        self.assertIn("Select it manually", response.json["message"])
        self.assertEqual(response.json["detected_language"], "kn")
        self.assertEqual(response.json["language_confidence"], 0.42)
        self.assertFalse(Path(transcribe.call_args.args[0]).exists())

    @patch("routes.voice.stt_service.transcribe", side_effect=EmptyAudioError())
    def test_empty_audio_returns_client_error(self, transcribe):
        response = self.post_audio()

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json["status"], "error")
        self.assertFalse(Path(transcribe.call_args.args[0]).exists())

    @patch("routes.voice.stt_service.transcribe", side_effect=RuntimeError("failure"))
    def test_transcription_failure_is_reported_and_temp_file_removed(
        self,
        transcribe,
    ):
        response = self.post_audio()

        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json["status"], "error")
        self.assertFalse(Path(transcribe.call_args.args[0]).exists())

    def test_requires_non_empty_supported_audio_upload(self):
        with patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            missing = self.client.post(
                "/api/voice/transcribe",
                headers=self.authorization_headers(),
            )
        empty = self.post_audio(data=b"")
        unsupported = self.post_audio(filename="notes.txt")

        self.assertEqual(missing.status_code, 400)
        self.assertEqual(empty.status_code, 400)
        self.assertEqual(unsupported.status_code, 415)

    def test_requires_existing_authentication(self):
        with patch.dict(os.environ, {"JWT_SECRET": self.secret}):
            response = self.client.post("/api/voice/transcribe")

        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
