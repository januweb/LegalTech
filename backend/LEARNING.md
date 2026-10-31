# NLP analysis and incremental learning

## Assistant request flow

Authenticated assistant, legal research, complaint-review, and case-chat requests
keep the original user text. The backend runs local NLP extraction and conservative
correction suggestions, searches verified shared records plus the requesting user's
private examples, and passes those bounded hints into the existing single Groq-first
answer request. The existing Qwen fallback and live legal retrieval remain in the
shared answer service. Suggestions are never silently written back to complaint
documents, messages, names, citations, dates, or amounts.

The correction API is `POST /api/nlp/analyze`. It returns original text, proposed
text, confidence, a reason, and extracted terms. The front end shows suggestions
for assistant/research answers and complaint title/description fields; complaint
text is changed only after the user selects the explicit apply action.

## Instance learning and search

`POST /api/semantic-search` searches only verified shared knowledge and records
authorized for the current customer or assigned advocate. It also searches their
complaint facts, case chat, direct messages, uploaded evidence, and generated case
documents. Extracted document text is indexed into MongoDB as a private,
unverified record. `POST /api/learning/records` stores private user corrections or
knowledge. `POST /api/learning/feedback` stores private answer feedback and, when
provided, a separate pending correction. Submissions are private by default;
`share_for_review: true` is required before an administrator can see an explicit
review candidate. `GET /api/learning/records` and
`DELETE /api/learning/records/<id>` manage the caller's records.

Only an `admin` token can approve an explicitly shared pending record. Approval requires explicit
confirmation, an HTTPS provenance URL, and a review note; verified records become
shared for 90 days before requiring review again. Research answers with citations are retained only in the requesting
user's private namespace and remain pending/unverified. They are labeled as such
in future prompts and never treated as legal authority. MongoDB records include
source, provenance, creation/update/review timestamps, confidence, freshness,
verification state, and an embedding. The learning index version changes on
record updates so Redis embedding-cache keys are invalidated.

The learning behavior is incremental **instance-based nearest-neighbor retrieval**:
approved instances and user-scoped examples are added as records and searched by
cosine similarity. It does not update Qwen, Groq, or any model weights.

## Embeddings and language limits

No transformer embedding package, spaCy language model, or GPU-capable PyTorch
installation is present in the inspected environment. By default, the backend
uses deterministic Unicode word/character feature vectors with curated legal
concept equivalences across the 12 UI languages. This is a lightweight offline
retrieval representation, not a neural sentence-embedding model. To use a local
Ollama model that supports `/api/embed`, configure `OLLAMA_EMBEDDING_MODEL`; if
that model is unavailable, the service logs the failure and falls back to the
offline vectors.

The installed spaCy fallback is a blank English pipeline. English correction
suggestions use the existing curated legal/common spelling dictionary. Non-English
requests preserve their text and use the available multilingual legal-concept
features; they do not receive unsupported English spell corrections. Language-
specific model-backed grammar correction remains unimplemented unless an
appropriate local model is installed and configured.

## Authenticated APIs

- `POST /api/nlp/analyze` — text, optional supported `language`.
- `POST /api/semantic-search` — query, optional supported `language`.
- `POST /api/learning/records` — submit a private, pending knowledge instance.
- `POST /api/learning/feedback` — private helpful/not-helpful feedback and optional
  corrected answer.
- `GET /api/learning/records` / `DELETE /api/learning/records/<id>` — manage
  caller-owned records.
- `POST /api/learning/records/<id>/verify` — administrator-only verification.
