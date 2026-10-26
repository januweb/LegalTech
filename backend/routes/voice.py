import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from flask import Blueprint, current_app, jsonify, request
try:
    from config import get_settings
except ImportError:
    from backend.config import get_settings

from middleware.auth import token_required
from stt_service import (
    AudioProcessingError,
    EmptyAudioError,
    ModelUnavailableError,
    TranscriptionError,
    UncertainLanguageError,
    UnsupportedLanguageError,
    SUPPORTED_LANGUAGES,
    stt_service,
)


voice_bp = Blueprint("voice", __name__)
MAX_AUDIO_UPLOAD_BYTES = int(
    os.getenv("WHISPER_MAX_UPLOAD_BYTES", str(25 * 1024 * 1024))
)
if MAX_AUDIO_UPLOAD_BYTES <= 0:
    raise ValueError("WHISPER_MAX_UPLOAD_BYTES must be greater than zero.")

SUPPORTED_AUDIO_EXTENSIONS = {
    ".aac",
    ".flac",
    ".m4a",
    ".mp3",
    ".mp4",
    ".ogg",
    ".opus",
    ".wav",
    ".webm",
    ".wma",
}


@voice_bp.post("/api/voice/transcribe")
@token_required
def transcribe_voice():
    audio_file = request.files.get("audio")
    if audio_file is None or not audio_file.filename:
        return jsonify({
            "status": "error",
            "message": "An audio file is required in the 'audio' field.",
        }), 400

    requested_language = request.form.get("language", "auto").strip()
    if requested_language != "auto" and requested_language not in SUPPORTED_LANGUAGES:
        return jsonify({
            "status": "error",
            "message": "Choose a supported spoken language or use auto-detect.",
        }), 400
    language = None if requested_language == "auto" else requested_language

    suffix = Path(audio_file.filename).suffix.lower()
    if suffix not in SUPPORTED_AUDIO_EXTENSIONS:
        return jsonify({
            "status": "error",
            "message": "The uploaded audio format is not supported.",
        }), 415

    audio_bytes = audio_file.stream.read(MAX_AUDIO_UPLOAD_BYTES + 1)
    if not audio_bytes:
        return jsonify({
            "status": "error",
            "message": "The uploaded audio file is empty.",
        }), 400
    if len(audio_bytes) > MAX_AUDIO_UPLOAD_BYTES:
        return jsonify({
            "status": "error",
            "message": "The uploaded audio exceeds the size limit.",
        }), 413

    temporary_path = None
    try:
        with NamedTemporaryFile(
            prefix="legal-voice-",
            suffix=suffix,
            delete=False,
        ) as temporary_file:
            temporary_path = temporary_file.name
            temporary_file.write(audio_bytes)

        result = stt_service.transcribe(temporary_path, language=language)
        current_app.logger.info(
            "Voice transcription completed: model=%s language=%s "
            "language_source=%s upload_bytes=%d",
            get_settings().whisper_model,
            result.get("detected_language"),
            requested_language,
            len(audio_bytes),
        )
        return jsonify({
            "status": "success",
            **result,
        }), 200
    except EmptyAudioError:
        return jsonify({
            "status": "error",
            "message": "The uploaded audio contains no audio signal.",
        }), 400
    except AudioProcessingError:
        return jsonify({
            "status": "error",
            "message": "The uploaded audio could not be processed.",
        }), 400
    except UnsupportedLanguageError as exc:
        return jsonify({
            "status": "error",
            "message": "The detected language is not supported.",
            "detected_language": exc.language,
        }), 422
    except UncertainLanguageError as exc:
        return jsonify({
            "status": "error",
            "message": (
                "Could not confidently identify the spoken language. "
                "Select it manually and retry."
            ),
            "detected_language": exc.language,
            "language_confidence": exc.probability,
        }), 422
    except ModelUnavailableError:
        current_app.logger.exception("Speech recognition model is unavailable.")
        return jsonify({
            "status": "error",
            "message": "Speech recognition is currently unavailable.",
        }), 503
    except TranscriptionError:
        current_app.logger.exception("Voice transcription failed.")
        return jsonify({
            "status": "error",
            "message": "Could not transcribe the uploaded audio.",
        }), 500
    except Exception:
        current_app.logger.exception("Unexpected voice transcription failure.")
        return jsonify({
            "status": "error",
            "message": "Could not transcribe the uploaded audio.",
        }), 500
    finally:
        if temporary_path is not None:
            try:
                Path(temporary_path).unlink(missing_ok=True)
            except OSError:
                current_app.logger.exception(
                    "Could not remove a temporary voice audio file."
                )
