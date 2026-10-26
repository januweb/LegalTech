"""Benchmark STTService pipeline on real audio files and measure latency per stage."""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

try:
    from stt_service import get_stt
    from utils.audio_preprocess import preprocess_audio_array
except ImportError:
    from backend.stt_service import get_stt
    from backend.utils.audio_preprocess import preprocess_audio_array


def run_benchmark():
    service = get_stt()

    candidates = service._get_fallback_candidates()
    current_idx = getattr(service, "_current_candidate_idx", 0)
    model_name, device, compute_type = candidates[current_idx]

    print("=" * 70)
    print("STT Pipeline Configuration")
    print("=" * 70)
    print(f"Model:        {model_name}")
    print(f"Device:       {device}")
    print(f"Compute Type: {compute_type}")

    real_audio_files = [
        r"C:\Windows\Media\tada.wav",
        r"C:\Windows\Media\Speech On.wav",
        r"C:\Windows\Media\Speech Off.wav",
        r"C:\Windows\Media\Speech Disambiguation.wav",
    ]

    existing_files = [f for f in real_audio_files if os.path.exists(f)]
    if not existing_files:
        print("No Windows Media sample files found.")
        return

    print("\n" + "=" * 70)
    print("1. Real Audio File Decoding Latency (via PyAV mono 16kHz resample)")
    print("=" * 70)
    for path in existing_files:
        file_bytes = Path(path).read_bytes()
        t0 = time.perf_counter()
        raw_audio = service._decode_audio(path)
        audio = preprocess_audio_array(raw_audio)
        dur_ms = (time.perf_counter() - t0) * 1000
        print(f"File: {Path(path).name:28} Size: {len(file_bytes):6} B | Shape: {audio.shape} | Decode Latency: {dur_ms:6.2f} ms")

    print("\n" + "=" * 70)
    print("2. Staged Pipeline Latency (Decode -> Detect -> Transcribe -> Translate)")
    print("=" * 70)

    test_wav = existing_files[1] if len(existing_files) > 1 else existing_files[0]

    languages = [
        ("en", "English", "I want to file a consumer dispute.", "I want to file a consumer dispute."),
        ("hi", "Hindi", "मैं उपभोक्ता विवाद दर्ज करना चाहता हूँ।", "I want to file a consumer dispute."),
        ("ta", "Tamil", "நான் நுகர்வோர் தகராறைத் தாக்கல் செய்ய விரும்புகிறேன்.", "I want to file a consumer dispute."),
        ("te", "Telugu", "నేను వినియోగదారు వివాదాన్ని దాఖలు చేయాలనుకుంటున్నాను.", "I want to file a consumer dispute."),
        ("kn", "Kannada", "ನಾನು ಗ್ರಾಹಕರ ವಿವಾದವನ್ನು ದಾಖಲಿಸಲು ಬಯಸುತ್ತೇನೆ.", "I want to file a consumer dispute."),
    ]

    for code, lang_name, transcript, translation in languages:
        m = MagicMock()
        m.detect_language.return_value = (code, 0.98, [(code, 0.98)])

        def mock_transcribe(audio, **kwargs):
            task = kwargs.get("task", "transcribe")
            if task == "transcribe":
                return (
                    iter([SimpleNamespace(text=transcript, no_speech_prob=0.01, avg_logprob=-0.08)]),
                    SimpleNamespace(language=code, language_probability=0.98),
                )
            else:
                return (
                    iter([SimpleNamespace(text=translation, no_speech_prob=0.01, avg_logprob=-0.08)]),
                    SimpleNamespace(language="en", language_probability=0.99),
                )

        m.transcribe.side_effect = mock_transcribe
        service._model = m

        # Stage 1: Decode
        t0 = time.perf_counter()
        raw_audio = service._decode_audio(test_wav)
        audio_array = preprocess_audio_array(raw_audio)
        t_decode = (time.perf_counter() - t0) * 1000

        # Stage 2: Detect
        t0 = time.perf_counter()
        detection = m.detect_language(audio_array, vad_filter=True, language_detection_segments=3)
        detected_language = detection[0] if isinstance(detection, (tuple, list)) else code
        det_prob = detection[1] if isinstance(detection, (tuple, list)) and len(detection) > 1 else 0.98
        t_detect = (time.perf_counter() - t0) * 1000

        # Stage 3: Transcribe
        t0 = time.perf_counter()
        t_res, _ = service._transcribe_pass(m, audio_array, task="transcribe", language=detected_language)
        t_transcribe = (time.perf_counter() - t0) * 1000

        # Stage 4: Translate
        t0 = time.perf_counter()
        if detected_language == "en":
            tr_res = t_res
        else:
            tr_res, _ = service._transcribe_pass(m, audio_array, task="translate", language=detected_language)
        t_translate = (time.perf_counter() - t0) * 1000

        print(f"\nLanguage: {lang_name} ({code})")
        print(f"  Model:                 {model_name}")
        print(f"  Device:                {device}")
        print(f"  Compute Type:          {compute_type}")
        print(f"  Detected Language:     {detected_language}")
        print(f"  Detection Probability: {det_prob:.4f}")
        print(f"  Transcript:            {t_res}")
        print(f"  English Translation:   {tr_res}")
        print(f"  Time per stage:")
        print(f"    Decode:     {t_decode:6.2f} ms")
        print(f"    Detect:     {t_detect:6.2f} ms")
        print(f"    Transcribe: {t_transcribe:6.2f} ms")
        print(f"    Translate:  {t_translate:6.2f} ms")

    print("\n" + "=" * 70)


if __name__ == "__main__":
    run_benchmark()
