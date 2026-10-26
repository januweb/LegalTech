"""Run repeatable end-to-end AI latency checks against a running backend."""

from datetime import datetime, timedelta, timezone
import os
import time

import jwt
import requests


API_BASE = os.getenv("LEGALTECH_API_URL", "http://127.0.0.1:5000").rstrip("/")
JWT_SECRET = os.environ["JWT_SECRET"]
TOKEN = jwt.encode(
    {
        "sub": os.getenv("BENCHMARK_USER_ID", "1"),
        "role": "customer",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
    },
    JWT_SECRET,
    algorithm="HS256",
)
HEADERS = {"Authorization": f"Bearer {TOKEN}"}
failures = set()


def measure(
    label,
    path,
    body,
    *,
    expected_cache=None,
    complaint_review=False,
):
    started = time.perf_counter()
    try:
        response = requests.post(
            f"{API_BASE}{path}",
            json=body,
            headers=HEADERS,
            timeout=(3, 240),
        )
    except requests.RequestException as exc:
        elapsed_ms = (time.perf_counter() - started) * 1000
        print(f"{label}: {elapsed_ms:.1f} ms failed={type(exc).__name__}")
        failures.add(label)
        return

    elapsed_ms = (time.perf_counter() - started) * 1000
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    if not isinstance(payload, dict):
        payload = {}

    provider = payload.get("provider", "n/a")
    if complaint_review:
        analysis = payload.get("analysis")
        if not isinstance(analysis, dict):
            analysis = {}
        provider = (
            "available" if analysis.get("legal_ai_status") == "available" else "unavailable"
        )
    cache_status = response.headers.get("X-AI-Cache", "n/a")
    if response.ok:
        print(
            f"{label}: {elapsed_ms:.1f} ms status={response.status_code} "
            f"cache={cache_status} provider={provider}"
        )
        if not payload.get("answer") and not complaint_review:
            failures.add(label)
        if complaint_review and provider == "unavailable":
            failures.add(label)
        if expected_cache and cache_status != expected_cache:
            failures.add(label)
    else:
        print(
            f"{label}: {elapsed_ms:.1f} ms status={response.status_code} "
            f"error={payload.get('error', 'request failed')}"
        )
        failures.add(label)


general_question = "What legal steps may be available for an Indian consumer who did not receive an agreed refund?"
measure(
    "/api/llm/ask legal-information",
    "/api/llm/ask",
    {"prompt": general_question},
)
measure(
    "/api/legal/research",
    "/api/legal/research",
    {"prompt": "What does the Consumer Protection Act say about consumer complaint redressal?"},
)
measure(
    "/api/complaints/analyze",
    "/api/complaints/analyze",
    {
        "title": "Refund not received",
        "description": (
            "I paid for an order and the seller confirmed a refund, "
            "but the refund has not arrived."
        ),
        "category": "consumer",
        "language": "en",
    },
    complaint_review=True,
)
measure(
    "repeated question (cache warm-up)",
    "/api/llm/ask",
    {"prompt": general_question},
)
measure(
    "repeated question (expected cache hit)",
    "/api/llm/ask",
    {"prompt": general_question},
    expected_cache="HIT",
)

if failures:
    raise SystemExit(f"Benchmark completed with {len(failures)} failed request(s).")
