# LegalTech frontend

## Run locally

Start the Flask backend on port 5000, then from the repository root:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` requests to
`http://127.0.0.1:5000` by default. Set `VITE_PROXY_TARGET` if the backend
uses a different address.

Groq is the primary model for questions, legal explanations, case chat, and
complaint reviews. The Flask backend retrieves relevant legal information
through Groq's browser-search tool when appropriate and supplies validated
excerpts to the answer model. Local Ollama `qwen2.5:3b` handles complaint-field
extraction and automatically answers when Groq fails or cannot provide a usable
answer. If retrieval is unavailable, both answer models can still use their own
knowledge with legal uncertainty. User-uploaded evidence files and generated
PDFs remain supported.

Configure the backend environment (the Compose setup reads `.env` and
`backend/.env`) with the existing `GROQ_API_KEY`. `backend/.env.example` lists
the optional settings and defaults:

Install the local extraction/fallback model once:

```powershell
ollama pull qwen2.5:3b
```

`GROQ_API_URL` defaults to `https://api.groq.com/openai/v1/chat/completions`.
`GROQ_ANSWER_MODEL` and `GROQ_RETRIEVAL_MODEL` select the answer and retrieval
models. Retrieval uses `GROQ_CONNECT_TIMEOUT` and `GROQ_READ_TIMEOUT`; answer
generation uses `GROQ_ANSWER_CONNECT_TIMEOUT` and `GROQ_ANSWER_READ_TIMEOUT`.
`GROQ_MAX_TOKENS` limits answer length. Keep `GROQ_API_KEY` server-side; never
put it in frontend variables or commit it. Qwen uses `OLLAMA_URL`,
`OLLAMA_CONNECT_TIMEOUT`, and `OLLAMA_READ_TIMEOUT`.

For Docker, run Ollama with a host-reachable listener in a separate PowerShell
window if Ollama is not already running:

```powershell
$env:OLLAMA_HOST = "0.0.0.0:11434"
ollama serve
```

The backend reaches the host Ollama service through `host.docker.internal`.

To benchmark the live backend repeatedly, set the same `JWT_SECRET` used by
the backend and run:

```powershell
Set-Location backend
$env:JWT_SECRET = "your-local-development-secret"
..\.venv\Scripts\python.exe benchmark_ai.py
```

The benchmark prints measured request durations and cache-hit headers. It
requires the backend, MongoDB, Redis, Ollama with the model pulled, a configured
Groq key for retrieval and primary-model requests, and a valid benchmark user
ID. It does not report synthetic timing estimates.

## Run with Docker Compose

From the repository root, with the existing backend environment configured:

```powershell
docker compose up --build
```

Open <http://localhost:8080>. Nginx serves the built React app and proxies
`/api` to the Flask `backend` service. The frontend does not contain backend
secrets or call Ollama directly.

For local development, start the existing backend environment:

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m pip install -r requirements.txt
..\.venv\Scripts\python.exe app.py
```

In another PowerShell window:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Check `http://localhost:5000/api/health`; MongoDB and Redis should report
`connected`, Ollama should report `model_available`, and Groq should report
`configured`.

## Backend capabilities reflected in the UI

The app only displays complaint/case counts returned for the signed-in
account. The current backend has no hearing calendar, earnings, direct
client-messaging, support-ticket, lawyer profile/verification, or complaint
evidence-attachment APIs. Case documents indexed through the case chat are
not formal evidence filings. The Documents page lists generated PDF dossiers
for cases available to the signed-in account; authorized case participants can
download or delete those generated files. The legal information page and AI
assistant share the Flask-backed Groq/Qwen service. Assistant text attachments
are limited to English `.txt` and `.md` files; microphone input also uses the
authenticated Flask-backed speech-to-text service. Voice recordings use the
local multilingual faster-whisper `small` model by default; users can also
select a spoken language instead of relying on automatic detection. The
original transcript is retained alongside its English translation, and users
must review and confirm the translation before it is added to a legal
complaint. Speech recognition and translation can still be inaccurate.
The model is downloaded on first use if it is not already cached; it requires
more storage, memory, and CPU time than the smaller `base` model. Set
`WHISPER_MODEL=base` in the backend environment to trade accuracy for lower
resource use.
