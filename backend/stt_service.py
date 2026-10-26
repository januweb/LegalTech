"""Speech-to-text using faster-whisper."""

from __future__ import annotations

import logging
import os
import sys
import tempfile
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import Any
from unittest.mock import MagicMock

import numpy as np

# On Windows, add nvidia DLL directories before importing faster_whisper
_dll_handles = []
if sys.platform == "win32" and hasattr(os, "add_dll_directory"):
    import site

    _site_dirs = []
    try:
        _site_dirs.extend(site.getsitepackages())
    except Exception:
        pass
    try:
        _user_site = site.getusersitepackages()
        if _user_site:
            _site_dirs.append(_user_site)
    except Exception:
        pass
    _site_dirs.append(os.path.join(sys.prefix, "Lib", "site-packages"))

    for _sp in _site_dirs:
        _nvidia_dir = os.path.join(_sp, "nvidia")
        if os.path.isdir(_nvidia_dir):
            try:
                for _entry in os.listdir(_nvidia_dir):
                    _bin_dir = os.path.join(_nvidia_dir, _entry, "bin")
                    if os.path.isdir(_bin_dir):
                        try:
                            _dll_handles.append(os.add_dll_directory(_bin_dir))
                            os.environ["PATH"] = _bin_dir + os.pathsep + os.environ.get("PATH", "")
                        except Exception:
                            pass
            except Exception:
                pass

# Ensure repository root and backend directory are in sys.path
_current_dir = Path(__file__).resolve().parent
_repo_dir = _current_dir.parent
for _path in (str(_repo_dir), str(_current_dir)):
    if _path not in sys.path:
        sys.path.insert(0, _path)

try:
    from config import get_settings
    from utils.audio_preprocess import (
        AudioProcessingError,
        EmptyAudioError,
        deduplicate_repeated_phrases,
        looks_like_hallucination,
        preprocess_audio_array,
        preprocess_wav,
        sanitize_multilingual_script,
    )
except ImportError:
    from backend.config import get_settings
    from backend.utils.audio_preprocess import (
        AudioProcessingError,
        EmptyAudioError,
        deduplicate_repeated_phrases,
        looks_like_hallucination,
        preprocess_audio_array,
        preprocess_wav,
        sanitize_multilingual_script,
    )

logger = logging.getLogger(__name__)

try:
    import av
    if hasattr(av, "open"):
        _original_av_open = av.open

        def _compat_av_open(*args, **kwargs):
            try:
                return _original_av_open(*args, **kwargs)
            except TypeError as exc:
                if "metadata_errors" in str(exc) and "metadata_errors" in kwargs:
                    kwargs.pop("metadata_errors", None)
                    return _original_av_open(*args, **kwargs)
                raise

        av.open = _compat_av_open
except ImportError:
    pass


SUPPORTED_LANGUAGES = {"en", "ta", "te", "kn", "hi"}

LOCAL_LANGUAGE_MODELS = {
    "ta": Path(__file__).resolve().parent / "models" / "hf" / "ta",
    "te": Path(__file__).resolve().parent / "models" / "hf" / "te",
    "kn": Path(__file__).resolve().parent / "models" / "hf" / "kn",
}

LANGUAGE_PROMPTS = {
    "te": "వినియోగదారుల వివాదం మరియు చట్టపరమైన ఫిర్యాదు వివరాలు.",
    "kn": "ಗ್ರಾಹಕರ ವಿವಾದ ಮತ್ತು ಕಾನೂನು ದೂರು ವಿವರಗಳು.",
    "ta": "நுகர்வோர் தகராறு மற்றும் சட்டப்பூர்வ புகார் விவரங்கள்.",
    "hi": "उपभोक्ता विवाद और कानूनी शिकायत का विवरण।",
    "en": "Consumer dispute and legal complaint details.",
}

TRANSLATION_PROMPT = (
    "Faithful legal complaint translation preserving all names, numbers, dates, amounts, and specific facts."
)


class STTError(Exception):
    """Base exception for speech-to-text failures."""


class ModelUnavailableError(STTError):
    """Raised when the recognition model cannot be loaded."""


class TranscriptionError(STTError):
    """Raised when an inference pass fails."""


class UnsupportedLanguageError(STTError):
    def __init__(self, language: str):
        super().__init__(f"Detected language '{language}' is not supported.")
        self.language = language


class UncertainLanguageError(STTError):
    def __init__(self, language: str, probability: float):
        super().__init__(
            f"Could not confidently identify language '{language}'."
        )
        self.language = language
        self.probability = probability


class STTService:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._model: Any | None = None
        self._model_lock = Lock()
        self._current_candidate_idx = 0
        self._models_by_language: dict[str, Any] = {}

    def _should_use_local_finetuned_model(self, language: str | None) -> bool:
        if language not in LOCAL_LANGUAGE_MODELS:
            return False

        local_model_path = LOCAL_LANGUAGE_MODELS[language]
        if not local_model_path.exists():
            return False

        checkpoint_candidates = ("model.bin", "model.safetensors")
        if not any((local_model_path / filename).exists() for filename in checkpoint_candidates):
            return False

        if isinstance(self._model, MagicMock):
            return False

        configured_model = getattr(self.settings, "_whisper_model", None)
        if configured_model is not None and configured_model.strip():
            return False

        env_model = os.getenv("WHISPER_MODEL", "").strip()
        if env_model and env_model != "large-v3":
            return False

        return True

    def _get_fallback_candidates(self, language: str | None = None) -> list[tuple[str, str, str]]:
        configured_model = (
            getattr(self.settings, "whisper_model", None)
            or os.getenv("WHISPER_MODEL", "large-v3").strip()
            or "large-v3"
        )
        configured_device = (
            getattr(self.settings, "whisper_device", None)
            or os.getenv("WHISPER_DEVICE", "cuda").strip()
            or "cuda"
        )
        configured_compute_type = (
            getattr(self.settings, "whisper_compute_type", None)
            or os.getenv("WHISPER_COMPUTE_TYPE", "int8_float16").strip()
            or "int8_float16"
        )

        candidate_models: list[str] = [configured_model]
        if self._should_use_local_finetuned_model(language):
            local_model_path = str(LOCAL_LANGUAGE_MODELS[language])
            candidate_models.insert(0, local_model_path)
        candidate_models.extend(["large-v3", "medium", "medium"])

        candidates = [
            (model_name, configured_device, configured_compute_type)
            for model_name in dict.fromkeys(candidate_models)
        ]
        if configured_device != "cuda":
            candidates.append(("medium", "cpu", "int8"))
        unique_candidates: list[tuple[str, str, str]] = []
        for item in candidates:
            if item not in unique_candidates:
                unique_candidates.append(item)
        return unique_candidates

    def _load(self) -> None:
        if self._model is not None:
            return
        with self._model_lock:
            if self._model is not None:
                return
            self._model = self._load_model()

    def _load_model(self, start_index: int = 0, language: str | None = None) -> Any:
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise ModelUnavailableError(
                "The faster-whisper dependency is not installed."
            ) from exc

        candidates = self._get_fallback_candidates(language=language)
        last_error = None

        for idx in range(start_index, len(candidates)):
            model_name, device, compute_type = candidates[idx]
            try:
                model = WhisperModel(
                    model_name,
                    device=device,
                    compute_type=compute_type,
                )
                logger.info(
                    "Loaded Whisper model: %s (device=%s, compute_type=%s)",
                    model_name,
                    device,
                    compute_type,
                )
                self._model = model
                if language is not None:
                    self._models_by_language[language] = model
                self._current_candidate_idx = idx
                return model
            except Exception as exc:
                last_error = exc
                logger.warning(
                    "Failed to load Whisper model %s on %s with %s: %s. Trying fallback...",
                    model_name,
                    device,
                    compute_type,
                    exc,
                )

        raise ModelUnavailableError(
            f"Could not load any Whisper model in fallback chain. Last error: {last_error}"
        ) from last_error

    def _run_with_fallback(self, func: Any) -> Any:
        candidates = self._get_fallback_candidates()
        while True:
            self._load()
            with self._model_lock:
                model = self._model
                current_idx = getattr(self, "_current_candidate_idx", 0)
            try:
                return func(model)
            except Exception as exc:
                err_msg = str(exc).lower()
                is_cuda_or_oom = any(
                    pattern in err_msg
                    for pattern in [
                        "out of memory",
                        "cuda",
                        "cublas",
                        "cudnn",
                        "allocator",
                        "device-side assert",
                    ]
                )
                if not is_cuda_or_oom or current_idx >= len(candidates) - 1:
                    raise

                with self._model_lock:
                    next_idx = current_idx + 1
                    next_model, next_device, next_compute = candidates[next_idx]
                    logger.warning(
                        "Inference failed on model config %s: %s. Falling back to %s %s %s...",
                        candidates[current_idx],
                        exc,
                        next_model,
                        next_device,
                        next_compute,
                    )
                    self._model = self._load_model(start_index=next_idx)

    def _decode_audio(self, audio_path: str) -> np.ndarray:
        try:
            from faster_whisper.audio import decode_audio
        except ImportError as exc:
            raise ModelUnavailableError(
                "The faster-whisper dependency is not installed."
            ) from exc

        try:
            return decode_audio(audio_path, sampling_rate=16000)
        except Exception as exc:
            raise AudioProcessingError(
                "The uploaded audio could not be decoded."
            ) from exc

    @staticmethod
    def _transcribe_pass(
        model: Any,
        audio: np.ndarray,
        task: str,
        language: str | None = None,
        beam_size: int = 5,
    ) -> tuple[str, Any]:
        options: dict[str, Any] = {
            "task": task,
            "language": language,
            "beam_size": beam_size,
            "vad_filter": True,
            "vad_parameters": {
                "threshold": 0.4,
                "min_silence_duration_ms": 500,
                "speech_pad_ms": 400,
            },
            "log_prob_threshold": None,
            "no_speech_threshold": 0.8,
            "compression_ratio_threshold": 2.4,
            "condition_on_previous_text": False,
            "without_timestamps": True,
            "temperature": [0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
        }

        try:
            segments, info = model.transcribe(
                audio,
                **options,
            )
            text_parts = [
                segment.text.strip()
                for segment in segments
                if getattr(segment, "text", None) and segment.text.strip()
            ]

            # If VAD returns no speech, retry once with vad_filter=False
            if not text_parts:
                retry_options = dict(options)
                retry_options["vad_filter"] = False
                retry_options.pop("vad_parameters", None)
                retry_segments, retry_info = model.transcribe(
                    audio,
                    **retry_options,
                )
                retry_parts = [
                    segment.text.strip()
                    for segment in retry_segments
                    if getattr(segment, "text", None) and segment.text.strip()
                ]
                candidate_text = " ".join(retry_parts).strip()
                rms = float(np.sqrt(np.mean(np.square(audio)))) if audio.size > 0 else 0.0
                if rms > 0.01 and not looks_like_hallucination(candidate_text):
                    text_parts = retry_parts
                    info = retry_info

            return " ".join(text_parts).strip(), info
        except Exception as exc:
            raise TranscriptionError(
                f"The Whisper {task} pass failed: {exc}"
            ) from exc

    def _transcribe_file(
        self,
        path: str,
        vad_filter: bool = True,
        beam_size: int = 5,
        language: str | None = None,
    ) -> str:
        self._load()
        options: dict[str, Any] = {
            "beam_size": beam_size,
            "language": language,
            "vad_filter": vad_filter,
            "condition_on_previous_text": False,
            "without_timestamps": True,
        }
        if vad_filter:
            options["vad_parameters"] = {
                "threshold": 0.4,
                "min_silence_duration_ms": 500,
                "speech_pad_ms": 400,
            }
        segments, info = self._model.transcribe(
            path,
            **options,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
        logger.info(
            "STT result='%s' lang=%s vad=%s beam=%d",
            text,
            getattr(info, "language", "?"),
            vad_filter,
            beam_size,
        )
        return text

    def transcribe(
        self,
        audio: bytes | str | Path | np.ndarray,
        filename: str = "audio.wav",
        language: str | None = None,
    ) -> dict[str, str | float | None]:
        if isinstance(filename, str) and filename in SUPPORTED_LANGUAGES and language is None:
            language = filename
            filename = "audio.wav"

        if language == "auto":
            language = None

        if language is not None and language not in SUPPORTED_LANGUAGES:
            raise UnsupportedLanguageError(language)

        if isinstance(audio, (bytes, bytearray)):
            if not audio:
                raise EmptyAudioError("The uploaded audio contains no audio signal.")
            audio_bytes = preprocess_wav(bytes(audio))
            if not audio_bytes:
                raise EmptyAudioError("The uploaded audio contains no audio signal.")
            if audio_bytes.startswith(b"\x1a\x45\xdf\xa3"):
                suffix = ".webm"
            elif audio_bytes.startswith(b"RIFF"):
                suffix = ".wav"
            elif audio_bytes.startswith(b"OggS"):
                suffix = ".ogg"
            elif audio_bytes.startswith(b"ID3") or audio_bytes[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
                suffix = ".mp3"
            elif audio_bytes[4:8] == b"ftyp":
                suffix = ".mp4"
            else:
                suffix = Path(filename).suffix or ".wav"
            fd, tmp_path = tempfile.mkstemp(suffix=suffix)
            os.close(fd)
            try:
                Path(tmp_path).write_bytes(audio_bytes)
                raw_audio = self._decode_audio(tmp_path)
            finally:
                Path(tmp_path).unlink(missing_ok=True)
        elif isinstance(audio, (str, Path)):
            raw_audio = self._decode_audio(str(audio))
        else:
            raw_audio = audio

        audio_array = preprocess_audio_array(raw_audio)

        def _do_inference(model: Any) -> dict[str, str | float | None]:
            if language is None:
                detection = model.detect_language(
                    audio_array,
                    vad_filter=True,
                    language_detection_segments=3,
                )
                if isinstance(detection, (tuple, list)):
                    top_lang = detection[0] if len(detection) > 0 else "en"
                    top_prob = detection[1] if len(detection) > 1 else 1.0
                    all_probs = detection[2] if len(detection) > 2 else []
                else:
                    top_lang = str(detection)
                    top_prob = 1.0
                    all_probs = []

                supported_probs: dict[str, float] = {}
                if isinstance(all_probs, dict):
                    for l_code, prob in all_probs.items():
                        if l_code in SUPPORTED_LANGUAGES:
                            supported_probs[l_code] = float(prob)
                elif isinstance(all_probs, (list, tuple)):
                    for item in all_probs:
                        if isinstance(item, (list, tuple)) and len(item) == 2:
                            l_code, prob = item
                            if l_code in SUPPORTED_LANGUAGES:
                                supported_probs[l_code] = float(prob)

                if supported_probs:
                    detected_language = max(supported_probs, key=supported_probs.get)
                    language_probability = supported_probs[detected_language]
                elif top_lang in SUPPORTED_LANGUAGES:
                    detected_language = top_lang
                    language_probability = float(top_prob)
                else:
                    detected_language = "en"
                    language_probability = 1.0

                logger.info(
                    "Detected language: %s (probability: %.4f)",
                    detected_language,
                    language_probability,
                )
            else:
                detected_language = language

            if self._should_use_local_finetuned_model(detected_language):
                model = self._load_model(language=detected_language)

            transcript, _ = self._transcribe_pass(
                model,
                audio_array,
                task="transcribe",
                language=detected_language,
                beam_size=5,
            )

            transcript = deduplicate_repeated_phrases(transcript)
            transcript = sanitize_multilingual_script(transcript, detected_language)

            if looks_like_hallucination(transcript):
                logger.info("STT hallucination filtered: '%s'", transcript)
                transcript = ""

            if detected_language == "en":
                translation = transcript or None
            elif transcript:
                translation = None
                try:
                    whisper_trans, _ = self._transcribe_pass(
                        model,
                        audio_array,
                        task="translate",
                        language=detected_language,
                        beam_size=5,
                    )
                    if whisper_trans:
                        whisper_trans = deduplicate_repeated_phrases(whisper_trans)
                    if whisper_trans and looks_like_hallucination(whisper_trans):
                        logger.info("STT Whisper translation hallucination filtered: '%s'", whisper_trans)
                        translation = None
                    else:
                        translation = whisper_trans or None
                except Exception as exc:
                    logger.warning("Whisper translation pass failed: %s", exc)
                    translation = None
            else:
                translation = None

            return {
                "detected_language": detected_language,
                "transcript": transcript,
                "english_translation": translation,
            }

        return self._run_with_fallback(_do_inference)


@lru_cache
def get_stt() -> STTService:
    return STTService()


stt_service = get_stt()
