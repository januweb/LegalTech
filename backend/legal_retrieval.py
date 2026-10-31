"""Retrieve legal excerpts using Groq's existing browser-search tool."""

import json
import logging
import os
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
GROQ_RETRIEVAL_DEADLINE_SECONDS = max(
    0.1,
    float(os.getenv("GROQ_RETRIEVAL_DEADLINE_SECONDS", "5")),
)
HTTP_SESSION = requests.Session()
HTTP_SESSION.mount(
    "https://",
    HTTPAdapter(max_retries=Retry(total=0), pool_connections=8, pool_maxsize=16),
)


def retrieve_legal_evidence(query: str, language: str = "en") -> list[dict[str, str]]:
    """Return bounded legal excerpts, or no sources when retrieval is unavailable."""
    if not isinstance(query, str) or not query.strip():
        raise ValueError("A non-empty legal retrieval query is required.")

    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key:
        logger.info("Groq legal retrieval skipped because GROQ_API_KEY is not configured.")
        return []

    started = time.perf_counter()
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
                "max_completion_tokens": 300,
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
                        float(os.getenv("GROQ_RETRIEVAL_READ_TIMEOUT", "5")),
                        GROQ_RETRIEVAL_DEADLINE_SECONDS,
                    ),
                ),
            ),
        )
        response.raise_for_status()
        payload = response.json()
        content = payload["choices"][0]["message"]["content"]
        decoded = json.loads(content)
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
    ) as exc:
        logger.warning(
            "Groq legal retrieval unavailable duration_ms=%.1f error=%s",
            (time.perf_counter() - started) * 1000,
            type(exc).__name__,
        )
        return []
