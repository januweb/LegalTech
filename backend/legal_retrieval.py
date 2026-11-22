"""Retrieve legal excerpts using Groq's existing browser-search tool."""

import json
import logging
import os
import re
import time
from urllib.parse import urlparse

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from urllib3.util import Timeout

logger = logging.getLogger(__name__)

GROQ_API_URL = os.getenv(
    "GROQ_API_URL",
    "https://api.groq.com/openai/v1/chat/completions",
)
GROQ_MODEL = os.getenv("GROQ_RETRIEVAL_MODEL", "openai/gpt-oss-20b")
MAX_QUERY_CHARS = 4000
MAX_EVIDENCE_ITEMS = 2
MAX_EXCERPT_CHARS = 600
GROQ_RETRIEVAL_DEADLINE_SECONDS = min(
    10.0,
    max(0.1, float(os.getenv("GROQ_RETRIEVAL_DEADLINE_SECONDS", "8"))),
)
HTTP_SESSION = requests.Session()
HTTP_SESSION.mount(
    "https://",
    HTTPAdapter(max_retries=Retry(total=0), pool_connections=8, pool_maxsize=16),
)


class LegalRetrievalUnavailable(RuntimeError):
    """Groq could not complete a usable legal retrieval request."""


def retrieve_legal_evidence(query: str, language: str = "en") -> list[dict[str, str]]:
    """Return bounded legal excerpts, or no sources when retrieval is unavailable."""
    if not isinstance(query, str) or not query.strip():
        raise ValueError("A non-empty legal retrieval query is required.")

    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        logger.info("Groq legal retrieval skipped because GROQ_API_KEY is not configured.")
        raise LegalRetrievalUnavailable("Groq legal retrieval is not configured.")

    started = time.perf_counter()
    status_code = None
    try:
        response = HTTP_SESSION.post(
            os.getenv("GROQ_API_URL") or GROQ_API_URL,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": os.getenv("GROQ_RETRIEVAL_MODEL") or GROQ_MODEL,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "Use browser search to find current, authoritative legal "
                            "information relevant to the query. Prefer primary "
                            "legislation, court judgments, and official government "
                            "sources. Return a JSON object with an evidence array "
                            "containing at most two items. Each item must contain "
                            "title, url, source, excerpt, and date. Excerpts must be "
                            "faithful text from pages found by search. Never invent "
                            "sources, URLs, quotations, dates, or citations. If no "
                            "useful results are found, return {\"evidence\": []}. "
                            f"Search for sources relevant to a {language} language "
                            "question, but preserve source titles and excerpts exactly "
                            "as published; do not translate quoted evidence."
                        ),
                    },
                    {"role": "user", "content": query.strip()[:MAX_QUERY_CHARS]},
                ],
                "temperature": 0,
                "max_completion_tokens": 2048,
                "reasoning_effort": "low",
                "tool_choice": "required",
                "tools": [{"type": "browser_search"}],
            },
            timeout=Timeout(
                total=GROQ_RETRIEVAL_DEADLINE_SECONDS,
                connect=max(
                    0.1,
                    min(
                        float(os.getenv("GROQ_CONNECT_TIMEOUT", "3")),
                        GROQ_RETRIEVAL_DEADLINE_SECONDS,
                    ),
                ),
                read=max(
                    0.1,
                    min(
                        float(os.getenv("GROQ_RETRIEVAL_READ_TIMEOUT", "15")),
                        GROQ_RETRIEVAL_DEADLINE_SECONDS,
                    ),
                ),
            ),
        )
        status_code = getattr(response, "status_code", None)
        response.raise_for_status()
        payload = response.json()
        choices = payload.get("choices")
        if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
            raise ValueError("Groq returned no legal search results.")
        message = choices[0].get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Groq returned an empty legal search response.")
        decoded = _decode_evidence_payload(content)
        if not isinstance(decoded, dict):
            raise ValueError("Groq returned invalid legal search results.")
        raw_evidence = decoded.get("evidence")
        if not isinstance(raw_evidence, list):
            raise ValueError("Groq returned no evidence array.")

        evidence = []
        for item in raw_evidence[:MAX_EVIDENCE_ITEMS]:
            if not isinstance(item, dict):
                continue
            title = item.get("title")
            url = item.get("url")
            source = item.get("source")
            excerpt = item.get("excerpt")
            date = item.get("date", "")
            parsed_url = urlparse(url.strip()) if isinstance(url, str) else None
            if (
                not all(
                    isinstance(value, str) and value.strip()
                    for value in (title, url, source, excerpt)
                )
                or parsed_url.scheme != "https"
                or not parsed_url.hostname
                or parsed_url.username
                or parsed_url.password
                or len(excerpt.strip()) < 80
            ):
                continue
            evidence.append({
                "id": f"S{len(evidence) + 1}",
                "title": title.strip()[:200],
                "url": url.strip()[:2000],
                "source": source.strip()[:200],
                "excerpt": excerpt.strip()[:MAX_EXCERPT_CHARS],
                "date": date.strip()[:100] if isinstance(date, str) else "",
                "retrieved_at": time.strftime(
                    "%Y-%m-%dT%H:%M:%SZ",
                    time.gmtime(),
                ),
            })

        logger.info(
            "Groq legal retrieval complete duration_ms=%.1f sources=%d",
            (time.perf_counter() - started) * 1000,
            len(evidence),
        )
        return evidence
    except (
        requests.RequestException,
        ValueError,
        KeyError,
        TypeError,
        IndexError,
        AttributeError,
    ) as exc:
        status_code = status_code or getattr(
            getattr(exc, "response", None),
            "status_code",
            None,
        )
        logger.warning(
            "Groq legal retrieval unavailable duration_ms=%.1f status=%s error=%s",
            (time.perf_counter() - started) * 1000,
            status_code,
            type(exc).__name__,
        )
        raise LegalRetrievalUnavailable(
            "Groq legal retrieval did not return usable evidence."
        ) from exc


def _decode_evidence_payload(content: str) -> dict:
    candidate = content.strip()
    fenced_json = re.search(
        r"```(?:json)?\s*(.*?)\s*```",
        candidate,
        flags=re.IGNORECASE | re.DOTALL,
    )
    if fenced_json:
        candidate = fenced_json.group(1).strip()
    try:
        decoded = json.loads(candidate)
    except json.JSONDecodeError:
        object_start = candidate.find("{")
        object_end = candidate.rfind("}")
        if object_start < 0 or object_end <= object_start:
            raise
        decoded = json.loads(candidate[object_start:object_end + 1])
    if not isinstance(decoded, dict):
        raise ValueError("Groq returned invalid legal search results.")
    return decoded
