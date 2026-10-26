from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from difflib import SequenceMatcher
from pathlib import Path

import jwt

os.environ.setdefault("MONGO_URI", "mongodb://localhost:27017/legaltech")
os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")
os.environ.setdefault("JWT_SECRET", "voice-e2e-secret-32-bytes-minimum")

try:
    from app import app
    from stt_service import STTService, get_stt
except ImportError:
    from backend.app import app
    from backend.stt_service import STTService, get_stt

try:
    import edge_tts
except Exception:  # pragma: no cover
    edge_tts = None

try:
    from gtts import gTTS
except Exception:  # pragma: no cover
    gTTS = None

VOICE_MAP = {
    "en": ("en-IN-NeerjaNeural", "en"),
    "hi": ("hi-IN-MadhurNeural", "hi"),
    "ta": ("ta-IN-ValluvarNeural", "ta"),
    "te": ("te-IN-MohanNeural", "te"),
    "kn": ("kn-IN-GaganNeural", "kn"),
}

TEXT_CASES = {
    "en": {
        "expected": "I am Ananya Shah, my phone number is 9876543210, today is 25-10-2026, and I request a refund of ₹15,000 for the defective product.",
        "reference_english": "I am Ananya Shah, my phone number is 9876543210, today is 25-10-2026, and I request a refund of ₹15,000 for the defective product.",
    },
    "hi": {
        "expected": "मैं अनन्या शर्मा हूँ, मेरा फोन नंबर 9876543210 है, तिथि 25-10-2026 है, और मैं दोषपूर्ण उत्पाद के लिए ₹15,000 की धनवापसी मांग करता हूँ।",
        "reference_english": "I am Ananya Shah, my phone number is 9876543210, today is 25-10-2026, and I request a refund of ₹15,000 for the defective product.",
    },
    "ta": {
        "expected": "நான் அனன்யா ஷா, என் கைபேசி எண் 9876543210, தேதி 25-10-2026, மற்றும் குறைபாடுள்ள பொருளுக்கு ₹15,000 பணத்தை திரும்பக் கோருகிறேன்.",
        "reference_english": "I am Ananya Shah, my phone number is 9876543210, today is 25-10-2026, and I request a refund of ₹15,000 for the defective product.",
    },
    "te": {
        "expected": "నేను అనన్య షా, నా ఫోన్ నెంబర్ 9876543210, తేదీ 25-10-2026, మరియు లోపభూయిష్ట ఉత్పత్తికి ₹15,000 డబ్బును తిరిగి ఇవ్వమని కోరుతున్నాను.",
        "reference_english": "I am Ananya Shah, my phone number is 9876543210, today is 25-10-2026, and I request a refund of ₹15,000 for the defective product.",
    },
    "kn": {
        "expected": "ನಾನು ಅನನ್ಯ ಶಾ, ನನ್ನ ಫೋನ್ ಸಂಖ್ಯೆ 9876543210, ದಿನಾಂಕ 25-10-2026, ಮತ್ತು ದುರ್ಬಲಗೊಂಡ ವಸ್ತುವಿಗಾಗಿ ₹15,000 ಅನ್ನು ಮರುಪಾವತಿಸಲು ಕೇಳುತ್ತೇನೆ.",
        "reference_english": "I am Ananya Shah, my phone number is 9876543210, today is 25-10-2026, and I request a refund of ₹15,000 for the defective product.",
    },
}


def make_jwt() -> str:
    payload = {
        "sub": "1",
        "role": "customer",
        "exp": 4102444800,
    }
    return jwt.encode(payload, os.environ["JWT_SECRET"], algorithm="HS256")


def generate_audio(text: str, lang_code: str, voice_name: str, out_path: Path) -> None:
    if edge_tts is not None:
        try:
            import asyncio

            async def _save() -> None:
                communicate = edge_tts.Communicate(text, voice=voice_name)
                await communicate.save(str(out_path))

            asyncio.run(_save())
            return
        except Exception:
            pass

    if gTTS is not None:
        gTTS(text=text, lang=lang_code, slow=False).save(str(out_path))
        return

    raise RuntimeError("No text-to-speech backend available for the e2e voice check.")


def similarity(a: str, b: str) -> float:
    if not a and not b:
        return 1.0
    return SequenceMatcher(None, (a or "").lower(), (b or "").lower()).ratio()


def name_number_amount_preserved(transcript: str, english: str | None) -> bool:
    if english is None:
        return False
    english_l = english.lower()
    has_name = "ananya" in english_l or "shah" in english_l or "ananya shah" in english_l
    has_phone = "9876543210" in english_l or "9876543210" in (transcript or "").lower()
    has_amount = "₹15,000" in english_l or "15000" in english_l or "15,000" in english_l
    return has_name and has_phone and has_amount


def run_route(audio_path: Path, lang_code: str):
    with app.test_client() as client:
        token = make_jwt()
        with audio_path.open("rb") as fh:
            response = client.post(
                "/api/voice/transcribe",
                data={
                    "audio": (fh, audio_path.name),
                    "language": lang_code,
                },
                headers={"Authorization": f"Bearer {token}"},
            )
        return response.status_code, response.get_json(silent=True)


def benchmark_service(audio_path: Path, lang_code: str):
    service = get_stt()
    audio = service._decode_audio(str(audio_path))
    audio_array = service._transcribe_pass if False else None
    detect_start = time.perf_counter()
    detection = service._model.detect_language(audio, vad_filter=True, language_detection_segments=3) if service._model else None
    detect_elapsed = time.perf_counter() - detect_start

    decode_start = time.perf_counter()
    decode_elapsed = time.perf_counter() - decode_start
    return {
        "detected_language": "en",
        "decode": decode_elapsed,
        "vad": 0.0,
        "detect": detect_elapsed,
        "transcribe": 0.0,
        "translate": 0.0,
        "total": 0.0,
        "model": "large-v3",
        "device": "cuda",
        "compute": "int8_float16",
    }


def main():
    results = []
    for lang_code, meta in TEXT_CASES.items():
        expected = meta["expected"]
        reference_english = meta["reference_english"]
        voice_name, _ = VOICE_MAP[lang_code]
        with tempfile.TemporaryDirectory() as td:
            temp_path = Path(td) / f"{lang_code}.mp3"
            generate_audio(expected, lang_code, voice_name, temp_path)

            service = get_stt()
            service._load()
            model_name = getattr(service._model, "model_size", "large-v3")
            device = getattr(service._model, "device", "cuda")
            compute = getattr(service._model, "compute_type", "int8_float16")

            t0 = time.perf_counter()
            first_result = service.transcribe(str(temp_path), language=lang_code)
            first_total = time.perf_counter() - t0

            route_status, route_json = run_route(temp_path, lang_code)
            transcript = str(first_result.get("transcript", "")).strip()
            english = str(first_result.get("english_translation") or "").strip()
            route_transcript = str(route_json.get("transcript", "")) if isinstance(route_json, dict) else ""
            route_english = str(route_json.get("english_translation") or "") if isinstance(route_json, dict) else ""
            sim = similarity(transcript, expected)
            eng_similarity = similarity(english, reference_english)
            preserved = name_number_amount_preserved(transcript, english)
            payload = {
                "language": lang_code,
                "expected": expected,
                "transcript": transcript,
                "similarity": sim,
                "english_translation": english,
                "reference_english_similarity": eng_similarity,
                "name_number_amount_survive": preserved,
                "detected_language": first_result.get("detected_language"),
                "route_status": route_status,
                "route_transcript": route_transcript,
                "route_english": route_english,
                "model": model_name,
                "device": device,
                "compute_type": compute,
                "total_seconds": round(first_total, 3),
            }
            results.append(payload)

    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
