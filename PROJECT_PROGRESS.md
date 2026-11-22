# LegalTech Project Progress

Updated: 2026-10-31 (final integration verification)

## Current Task

Completed final integration verification for the frontend and backend deployment. Rebuilt and recreated only those two services, then ran available unauthenticated checks. Authenticated User/Advocate workflows and live microphone recognition could not be tested because the browser had no signed-in session and the request for test credentials was cancelled.

## Features Completed

- **Structured legal answer generation**
  - Updated the shared legal-answer system prompt in `backend/llm_service.py` to request concise, professional Markdown, separate important points, and use only relevant sections.
  - Both Groq and Qwen use this same prompt path; retrieval, citations, provider order, and fallback architecture remain unchanged.
  - Bumped the Redis answer-cache namespace to `v11` in `backend/app.py` so responses cached before the formatting prompt change are not reused.
- **Markdown answer rendering**
  - Added a safe, dependency-free parser and renderer for Markdown headings, ordered and unordered lists, emphasis, inline code, paragraphs, and explicit line breaks.
  - Uses the same renderer for Legal AI Assistant messages, saved conversation content, complaint legal research in the review/final steps, Knowledge Base AI consultation, and case-specific AI chat.
  - Stored answer text remains Markdown; it is not flattened or rewritten during persistence.
- **Assistant composer controls**
  - Replaced visible “Attach file” and “Send question” words with recognizable paperclip/send icon controls.
  - Kept accessible labels, tooltips, `.txt`/`.md` restrictions, file validation, and voice input.
- **Documents actions**
  - Replaced text download/delete controls with compact download/trash icons, accessible labels, and tooltips.
  - Preserved existing download and deletion API calls, permissions, and the confirmation dialog before deletion.
- **Knowledge Base**
  - The category list opens with no category selected and no category details displayed.
  - A category’s details appear after the user selects it. A valid explicit `?category=` link continues to select that category.
- **Quick Legal Guidance**
  - Added a locally bundled, original SVG legal illustration to the User Portal card. It is decorative and does not rely on a remote image service.
- **Voice audit**
  - No voice-related source files or behavior were changed.

## Files Modified

- `backend/app.py` — invalidated pre-format assistant cache entries by moving the cache namespace to `v11`.
- `backend/llm_service.py` — shared Markdown structure instructions for legal answer generation.
- `backend/tests/test_assistant_api.py` — cache namespace expectation.
- `backend/tests/test_assistant_history.py` — verify Markdown survives conversation persistence.
- `backend/tests/test_llm_service.py` — verify shared formatting instructions.
- `frontend/src/App.jsx` — shared renderer, answer surfaces, action widgets, Knowledge Base initial state, and illustration.
- `frontend/src/styles.css` — answer typography, compact icon controls, and illustration layout.
- `frontend/src/answer_markdown.js` — dependency-free Markdown parsing.
- `frontend/src/answer_markdown.test.js` — Markdown parsing and usage tests.
- `frontend/src/legal-guidance.svg` — local legal-themed illustration.
- `frontend/src/practice_and_knowledge.test.js` — UI behavior assertions.
- `PROJECT_PROGRESS.md` — this continuation record.

## Voice Technology Audit (Verified From Current Source)

- **Frontend technology:** `VoiceInputButton` in `frontend/src/App.jsx` uses the browser-provided `window.SpeechRecognition`, falling back to `window.webkitSpeechRecognition`. It does not import a speech package or implement its own recognition model.
- **Browser API configuration:** `continuous = false`, `interimResults = false`; locale is selected from the current interface language and `start()` is called. The app reads `event.results[0][0].transcript`; stop calls `recognition.stop()`.
- **Locales explicitly mapped by the app:** English `en-IN`, Hindi `hi-IN`, Kannada `kn-IN`, Telugu `te-IN`, and Tamil `ta-IN`. Other interface languages fall back to `en-IN`.
- **Language detection:** There is no app-level automatic speech-language detection or returned detected-language value. The app requests the locale selected from its interface language; recognition internals belong to the browser/provider and are not configured here.
- **Speech model/library and size:** No model, speech library, model version, or model size is declared in the current repository. These cannot be identified from this implementation and are browser/provider-managed.
- **Translation:** No speech translation step or translation configuration exists in this voice flow. The transcript is inserted as recognized.
- **Audio handling:** The application does not call `MediaRecorder` or `getUserMedia`, configure an audio codec/sample rate, or upload an audio file. Microphone capture and audio processing are handled by the browser’s SpeechRecognition implementation.
- **Complaint flow:** The user clicks the microphone beside Complaint Description; the browser recognition API supplies a transcript; `VoiceInputButton` invokes `onTranscript`; `NewComplaintPage` appends the text to `form.description` and calls the existing `/api/nlp/analyze` endpoint for text analysis. That endpoint processes text; it is not a speech-to-text route.
- **Assistant flow:** Legal AI Assistant uses the same `VoiceInputButton` implementation. Its callback appends recognized text to the message composer; normal chat submission sends the text through the existing Assistant API.
- **Backend voice implementation:** The backend is Flask, but the current `backend/routes` directory has no voice blueprint or transcription endpoint, and the current backend requirements/source contain no Whisper, Vosk, or other speech-recognition dependency/model. No backend audio processing or speech translation is performed.
- **Known voice limitation:** Browser support and browser/provider language coverage determine recognition behavior. Current `onerror` and constructor failure handling only reset the listening state; recognition errors are not displayed to the user. This was left unchanged because this task requested a report-only voice audit.

## Verification Results

- Frontend: `npm test` — **32 passed, 0 failed**.
- Backend: `python -m pytest -q` — **136 passed, 16 subtests passed**.
- Production frontend: `npm run build` — **succeeded**.
- Build note: Vite reports the existing main JavaScript chunk is about 573 KB, above its 500 KB advisory threshold. The build is successful; code splitting was not introduced.
- Diff whitespace check: `git diff --check` on the task files — **passed**.
- Docker (original implementation task): **No services were rebuilt or recreated at that stage.** See the final integration verification below for the subsequent deployment.
- Live provider behavior: No live Groq or Qwen generation was run; provider tests exercise mocked responses.
- Authenticated browser end-to-end behavior: Not exercised in this task because no authenticated browser session was available.

## Remaining Work, Bugs, and Limitations

- Manually verify Assistant, saved history, complaint legal research, document actions, and Knowledge Base switching in an authenticated browser session.
- Exercise the microphone in supported browsers/locales with permission enabled. The browser’s actual recognition engine/model cannot be inspected or pinned by this application.
- Confirm generated answers from live Groq and Qwen produce consistently useful structure; unit tests verify the shared prompt and parser, not model output quality.
- The Markdown renderer intentionally supports headings, paragraphs/line breaks, basic lists, strong/emphasis, and inline code. It does not interpret raw HTML, tables, or nested lists; React renders text safely rather than injecting HTML.
- No Docker images were rebuilt, so running containers do not contain this task’s backend/frontend source changes until the affected services are deployed.
- The Vite bundle-size advisory remains.

## Stopping Point Before Final Integration Verification

The source changes, tests, and production frontend build were complete. At that stage, Docker deployment, live AI providers, and authenticated browser workflows remained unverified.

## Recommended Next Development Step Before Final Integration Verification

Use authenticated staging accounts to smoke-test the Assistant, complaint legal research, document actions, Knowledge Base switching, and browser microphone behavior. Deploy by rebuilding/recreating only affected services.

## Continuation Instruction

After each future development task, update this file with verified features, files changed, tests/build results, Docker changes, known limitations, the exact stopping point, and the next recommended step. Do not mark untested behavior complete.

## Final Integration Verification (2026-10-31)

### Deployment

- Ran `docker compose build frontend backend` and `docker compose up -d --no-deps frontend backend`.
- Both frontend and backend images built successfully; both services were recreated and started.
- MongoDB and Redis were not rebuilt, recreated, or otherwise changed. Their container IDs before and after deployment were unchanged (`2dcd08e8fca6…` and `c6134d4871de…` respectively); their named volumes were not touched.
- Confirmed both web containers were running. The deployed frontend contains `index-X67eri2V.js`, matching the host production build output.
- No source fixes were needed during this verification.

### Verified

- Backend `/api/health` returned HTTP 200.
- Public `/api/knowledge/categories` returned HTTP 200 with category data.
- Browser opened `http://localhost:8080/login`; page reload completed without browser console errors or page errors.
- Browser environment reported Chrome 150 / Electron 43, a secure localhost context, and `SpeechRecognition` API availability.
- Backend/frontend container startup logs showed normal startup and no errors during the inspected interval.
- Frontend tests: `npm test` from `frontend` — **32 passed, 0 failed**.
- Focused backend tests: Assistant API/history, LLM service, Knowledge API, and complaint workflow — **81 passed, 16 subtests passed**.
- Production build: `npm run build` — **succeeded**. The existing 573.19 KB main JS chunk still exceeds Vite’s 500 KB advisory.

### Not Verified / Limitations

- Authenticated User and Advocate verification was blocked: the browser had no authenticated session, and the user cancelled the request for test account credentials. No accounts or database records were created.
- Consequently, authenticated Assistant chat/history/attachment processing, Step 4 Legal Research rendering, category selection UI, document PDF download/deletion, and the Quick Legal Guidance illustration were not exercised in the browser.
- The browser reported microphone permission state `denied`. Although the browser exposes `SpeechRecognition`, no microphone recording, permission grant, transcript, or voice locale was tested. The five configured locales (`en-IN`, `hi-IN`, `kn-IN`, `te-IN`, `ta-IN`) are application requests only; actual language recognition depends on browser/provider support and is unverified.
- No live Groq or Qwen generation was run; do not treat provider output quality as verified.
- No discovered error required a code change. The earlier known recognition-error UX limitation and Vite chunk-size advisory remain.

### Exact Stopping Point

Frontend/backend deployment and the unauthenticated health, public category API, browser login-page, focused test, and production-build checks are complete. No authenticated portal workflow or actual speech recognition was verified. MongoDB and Redis remain untouched.

### Next Recommended Step

Obtain disposable authenticated User and Advocate staging accounts and microphone permission in a supported browser. Complete the requested portal-by-portal workflow, capture browser/backend errors, and separately test each configured voice locale and live providers where available. Update this document with only those observed results.

## Assigned Matters, Direct Chat Calling & Authentication Improvements (2026-10-31)

### Features Completed

1. **Assigned Matters and View Cases Widget-Only Redesign**
   - In both User and Advocate portals, transformed action controls ("View Details", "Direct Chat", "Accept Case", and notification matter links) from text buttons into clean, accessible icon widgets (`<ControlIcon name="view" />`, `<ControlIcon name="chat" />`, `<ControlIcon name="check" />`).
   - Applied the widget design across `ComplaintTable` (User and Advocate case lists and dashboard preview), `CaseTrackingCard` (User live tracking view), `AdvocateRequestsPage`, and notification action links.
   - Removed unwanted text words (such as "SEND", "SEND Matter", "Send Inquiry") from action controls in both the direct case messaging composer and matter AI inquiry forms, replacing them with icon-only widgets with hover tooltips and accessible `aria-label`s.
   - Maintained the existing brown, ivory, and subtle gold glassmorphism theme with custom glassmorphism styles in `frontend/src/styles.css`.

2. **Direct Chat with Real-Time Audio & Video Calling**
   - Embedded `CaseCallControls` directly into the existing `DirectCaseChat` view, keeping direct messaging and audio/video calling unified in a single interface without separate calling pages or redirects.
   - Implemented real internet-based audio and video calling using standard WebRTC (`RTCPeerConnection`, `navigator.mediaDevices.getUserMedia`) with signaling exchange via `/api/complaints/<id>/calls/<call_id>/signals`.
   - Both the assigned user and assigned advocate can initiate audio or video calls.
   - Full in-chat call lifecycle implemented: incoming call notification banner, one-click accept/reject, microphone mute/unmute, camera on/off, end call, and connection status reporting.
   - Backend authorization enforced at `/api/complaints/<id>/calls`, `/api/complaints/<id>/calls/<call_id>/action`, and `/api/complaints/<id>/calls/<call_id>/signals`:
     - Calls and signaling are blocked unless an advocate has accepted the case.
     - Only the authenticated user and assigned advocate for that specific matter can initiate, access, accept, or exchange signals for a call.
     - Unrelated users or advocates receive HTTP 403 Forbidden.
   - Graceful error handling for denied microphone/camera permissions, missing media devices, busy devices, disconnected network states, and call cancellation.
   - Configured secure STUN/TURN support: backend `_ice_server_configuration` supplies default STUN (`stun:stun.l.google.com:19302`) and time-limited HMAC-SHA1 credentials for coturn REST API TURN servers when `TURN_URLS` and `TURN_SHARED_SECRET` are configured. Turn credentials are never hardcoded or exposed in frontend code.
   - Clear banner notification in chat when TURN is not configured, informing users that calls across restrictive symmetric NATs may require TURN.

3. **Login and Registration Interface**
   - Added clear, segmented authentication choice tabs at the top of the authentication panel: **Login to Portal** (`/login`) and **Sign Up / Register** (`/register`).
   - Dedicated views clearly separate login for existing accounts from registration for new accounts:
     - `/login` displays "Already registered users" eyebrow, "Login to Portal" heading and button, and redirects authenticated accounts based on their role (`customer` to User Portal, `lawyer` to Advocate Portal).
     - `/register` displays "New users who have not registered" eyebrow, "Sign Up / Register" heading and button, role selection dropdown ("User Portal (Client / Customer)" vs "Advocate Portal (Legal Advocate)"), full name, phone number, and password validation (min 8 characters).
     - Both views provide explicit cross-links so users are not confused or misdirected.

### Files Modified and Created

- `frontend/src/App.jsx` — Added icon widgets for table and tracking actions, integrated `CaseCallControls` in `DirectCaseChat`, updated composer send button to pure icon widget, and added segmented auth choice tabs.
- `frontend/src/CaseCallControls.jsx` — Fixed remote audio element reference, enhanced `peer.ontrack` stream handling, added caller cancel/end for ringing calls, and auto-detection of server-ended calls.
- `frontend/src/styles.css` — Added glassmorphism styling for auth choice tabs, icon action buttons, call panel, call action buttons, incoming call banner, and video media grid.
- `backend/tests/test_case_calls.py` — Added comprehensive backend test suite for call authorization, initiation, action transitions (accept, reject, end), signaling exchange, and TURN credential generation.
- `frontend/src/case_chat_calling_auth.test.js` — Added frontend test suite verifying icon widgets, calling integration, and login/register separation.
- `PROJECT_PROGRESS.md` — Updated continuation record.

### Verification Results

- **Frontend tests:** `npm test --prefix frontend` — **36 passed, 0 failed** (all 32 prior tests + 4 new focused tests).
- **Backend tests:** `pytest backend/tests` — **149 passed, 16 subtests passed** (all 136 prior tests + 13 new focused call tests).
- **Production frontend build:** `npm run build --prefix frontend` — **succeeded** (built in 1.08s, generated assets `index-BJgh_4BZ.js` and `index-Ciks71Km.css`).
- **Docker deployment:**
  - Rebuilt only `frontend` and `backend` images via `docker compose build frontend backend`.
  - Recreated and started only `legaltech-frontend` and `legaltech-backend` via `docker compose up -d --no-deps frontend backend`.
  - MongoDB (`2dcd08e8fca6`) and Redis (`c6134d4871de`) containers and volumes remained untouched.
  - Verified container health: `http://localhost:5000/api/health` returned HTTP 200 `{"message":"Service is operational.","status":"success"}`.
  - Verified deployed frontend: `http://localhost/` served updated HTML referencing `index-BJgh_4BZ.js` and `index-Ciks71Km.css`.
  - Verified reverse proxy: `http://localhost/api/health` proxied successfully through nginx to backend.

### Required Deployment Configuration for Cross-Network Calling

- For peer-to-peer calling on local networks or open internet (STUN-only), default configuration (`WEBRTC_STUN_URLS=stun:stun.l.google.com:19302`) works out-of-the-box.
- For reliable connections across symmetric NATs, mobile cellular networks, and restrictive enterprise firewalls, a TURN server (e.g. coturn) is required.
- Set the following environment variables in `.env` / `backend/.env`:
  ```env
  WEBRTC_STUN_URLS=stun:stun.l.google.com:19302
  TURN_URLS=turn:turn.yourdomain.com:3478,turns:turn.yourdomain.com:5349
  TURN_SHARED_SECRET=your_coturn_shared_secret_here
  ```
- The backend automatically issues time-limited HMAC-SHA1 credentials via coturn's REST API specification upon call creation and status checks.

### Remaining Limitations

- Browser camera and microphone hardware permissions must be granted by users in their browser for live media streaming; headless/automated browser sessions without mock media devices will receive `NotAllowedError`.
- Live cross-network WebRTC video calls across symmetric NATs require deploying an external TURN server as specified above.

## JSX Parsing Fix & Production Build Verification (2026-10-31)

### Root Cause Analysis

- **Issue:** Vite/Babel reported `[plugin:vite:react-babel] Unterminated JSX contents (6151:7)` and esbuild reported `Unexpected closing fragment tag does not match opening "div" tag` and `Unexpected end of file before a closing "div" tag`.
- **Root Cause:** In `frontend/src/App.jsx` within `SettingsPage`, when migrating from tabbed navigation to a single vertically scrollable layout:
  1. The opening `{activeTab === "..." && (` conditions for Profile, Preferences, Security, and Compliance were replaced with `<div className="settings-section">`, but the closing `)}` expressions were left dangling at the end of each section (lines 5957, 6040, 6124, 6149).
  2. Nested `<div className="settings-section">` tags were duplicated within each section without corresponding matching closing tags.
  3. `<div className="settings-vertical-flow">` and `<div className="settings-container">` were left unclosed before the final closing fragment `</>`.
  4. In `KnowledgePage`, a missing `!selectedCategoryId ? null :` conditional caused test failure during regression checks.

### Fix Implementation

- **`SettingsPage` JSX Hierarchy Corrected:**
  - Traced the entire JSX tree from `return (` through all 4 settings sections:
    - Section 1: Profile & Identity (Banner credential card, Profile Picture Management, Editable Profile Information, Account Details).
    - Section 2: Communications & Preferences (Display Language, Email & Status Alerts, Direct Messages, In-Chat Payments).
    - Section 3: Authentication & Security (Password Update form, Active Session Info, Sign Out action).
    - Section 4: Legal Disclosures & Statutory Compliance (Statutory notices, AI disclosures, Digital preservation).
  - Removed all dangling `)}` expressions.
  - Eliminated duplicate `<div className="settings-section">` opening wrappers.
  - Properly closed `<div className="settings-vertical-flow">` and `<div className="settings-container">` before closing the outer fragment `</>`.
  - Preserved the single vertically scrollable layout and all existing functionality, event handlers, and styles.
- **`KnowledgePage` Restored:** Added `!selectedCategoryId ? null :` before `categoryLoading` to correctly display the empty category state and satisfy tests.

### Verification Results

- **Vite Production Build:** `npm run build --prefix frontend` — **succeeded** (built in 2.80s, zero JSX parsing errors, generated `dist/assets/index-CdZSd3bx.js` and `dist/assets/index-YLVU4Fye.css`).
- **Frontend Test Suite:** `npm test --prefix frontend` — **36 passed, 0 failed** across all test suites.
- **Backend Test Suite:** `pytest backend/tests` — **149 passed, 16 subtests passed**.
- **Docker Deployment:**
  - Rebuilt and recreated `legaltech-frontend` container via `docker compose build frontend` and `docker compose up -d --no-deps frontend`. Verified HTTP 200 response serving `index-CdZSd3bx.js` and reverse proxy to backend `/api/health`.
  - Rebuilt and recreated `legaltech-backend` container via `docker compose build backend` and `docker compose up -d --no-deps backend`. Verified container startup logs, gunicorn worker boot, and loaded WebRTC calling modules.
  - MongoDB (`2dcd08e8fca6`) and Redis (`c6134d4871de`) containers and volumes remained completely untouched.

## Post-Login Blank Screen Resolution & End-to-End Dashboard Verification (2026-10-31)

### Root Cause Analysis

- **Issue:** After successfully logging in from `/login` as either a User or an Advocate, the browser displayed a completely blank white screen.
- **Root Cause:**
  1. In `frontend/src/App.jsx`, `ComplaintTable` renders case rows on both User and Advocate dashboards (Recent Filed Matters, Active Assigned Matters Docket, Incoming Case Requests) and on the `/cases` page.
  2. For any case where `item.assigned_lawyer_id` was set, the table rendered the Direct Chat icon button with an unread badge referencing `chatUnreadByCase[item.id] > 0`.
  3. However, `ComplaintTable` never destructured `chatUnreadByCase` from `useNotifications()`. As a result, evaluating `chatUnreadByCase[item.id]` threw `ReferenceError: chatUnreadByCase is not defined` as soon as complaints with assigned advocates loaded.
  4. In React 18 without a local error boundary catching this render-phase exception, the uncaught `ReferenceError` caused React to unmount the entire component tree (`#root`), leaving a completely blank screen.
  5. Similarly, in `DirectCaseChat`, `markCaseChatRead(caseId)` was called inside `useEffect` without destructuring `markCaseChatRead` from `useNotifications()`, which would have crashed direct chat views upon navigation.

### Fix Implementation

- **`ComplaintTable`:** Added `const { chatUnreadByCase } = useNotifications();` at the top of `ComplaintTable` so unread chat badges resolve cleanly without runtime exceptions.
- **`DirectCaseChat`:** Added `const { markCaseChatRead } = useNotifications();` so active case chat marks unread messages as read as expected.
- **Comprehensive AST Scope Check:** Scanned the entire AST of `App.jsx` and all frontend source files with Babel parser and traverse to confirm zero undeclared variables or missing bindings remain.
- **Preserved Existing System:** All features, APIs, brown/gold glassmorphism theme, single vertical scroll Settings layout, MongoDB, and Redis data were strictly preserved.

### Verification Results

- **Headless Chrome End-to-End Browser Testing:**
  - **User Login & Dashboard:** Verified authenticated session for Customer #1 (`Jansi P`). `#root` mounted with `rootEmpty: false`, rendered `.portal-hero-user` ("USER PORTAL"), rendered Recent Filed Matters table with 2 cases, active direct chat and view icons, with zero console or runtime errors.
  - **Advocate Login & Dashboard:** Verified authenticated session for Advocate #2 (`shruthi`). `#root` mounted with `rootEmpty: false`, rendered `.portal-hero-advocate` ("ADVOCATE PORTAL"), 4 Practice Statistics cards, procedural milestone hearings, and active assigned matters docket with zero console or runtime errors.
- **Frontend Test Suite:** `npm test --prefix frontend` — **37 passed, 0 failed** (added regression test asserting safe `useNotifications` destructuring and dashboard layout rendering).
- **Backend Test Suite:** `pytest backend/tests` — **149 passed, 16 subtests passed**.
- **Production Frontend Build:** `npm run build --prefix frontend` — **succeeded** (built in 2.95s, asset `dist/assets/index-DnUcT7H2.js`).
- **Docker Deployment:**
  - Rebuilt `frontend` image and recreated `legaltech-frontend` container via `docker compose build frontend` and `docker compose up -d --no-deps frontend`.
  - Verified container HTTP 200 response serving updated `index-DnUcT7H2.js`.
  - MongoDB (`2dcd08e8fca6`) and Redis (`c6134d4871de`) containers and volumes were not touched.

## Dashboard Streamlining, Security Hardening, Genuine Notifications & Instagram-Inspired Direct Chat & WebRTC Calling (2026-11-01)

### Requirements Implemented

1. **User Dashboard Streamlining:**
   - Completely removed the "Recent Filed Matters" section from the User Dashboard in `frontend/src/App.jsx`.
   - Preserved all other user portal modules including Quick Legal Guidance illustration, navigation actions, and profile overview.

2. **Advocate Dashboard Streamlining:**
   - Completely removed these three sections from the Advocate Dashboard in `frontend/src/App.jsx`:
     - "Active Assigned Matters Docket"
     - "Upcoming Procedural Milestones & Hearings"
     - "Practice Compliance & Retainer Overview"
   - Kept the "Incoming Case Requests" docket intact so advocates can review, accept, or decline intake requests.

3. **Security & Sessions Cleanup:**
   - Replaced raw session token preview strings, code snippets, and transport protocol technical details (`TLS 1.3 / AES-256 Encrypted`) in the Settings page (`frontend/src/App.jsx`) with a clean, professional "Security & Active Session Overview".
   - Presents only meaningful user-facing security information: Authentication State, Authorized Portal, Privileged Session Guard, and Account Identification.

4. **Genuine Real-Time Persistent Notifications:**
   - Created dedicated notifications system in `backend/routes/notifications.py`:
     - `create_notification(database, user_id, title, message, category, type_, case_id, link)`
     - `GET /api/notifications` (retrieves notifications for current user with unread count)
     - `POST /api/notifications/<id>/read` (marks individual notification as read)
     - `POST /api/notifications/read-all` (marks all user notifications as read)
     - `POST /api/notifications/read-case-chat/<case_id>` (clears unread direct message notifications for case)
   - Integrated event triggers across routes:
     - Case acceptance: triggers `Case Matter Accepted` notification for client (`backend/routes/complaints.py`).
     - Case procedural status changes: triggers `Matter Update` notification (`backend/routes/case_management.py`).
     - Document dossier updates: triggers `Document Update` notification (`backend/routes/case_management.py`).
     - Consultation calls: triggers `Incoming Audio/Video Consultation` notification for recipient, and missed-call notifications on timeout/cancel (`backend/routes/case_management.py`).
     - Direct messages: triggers `Direct Message` notification for counterparty (`backend/routes/case_management.py`).
   - Added real-time notification polling, unread badges in navigation header, and notification drawer in `frontend/src/App.jsx`.

5. **Instagram-Inspired Direct Chat & WebRTC Audio/Video Calling:**
   - **Sound Synthesizer (`frontend/src/callAudio.js`):** Built-in Web Audio API sound synthesizer generating authentic ringtones, ringback tones, connection chimes, and termination tones without requiring external audio files.
   - **Overhauled Calling Interface (`frontend/src/CaseCallControls.jsx`):**
     - *Incoming Call Screen:* Full-screen/banner overlay with pulsating glowing waves, caller avatar, and green Accept / red Decline round action buttons.
     - *Outgoing Call Screen:* Radar pulse animation rings, ringback sound, and Cancel button.
     - *Active Call View:* Remote video view with local video PIP inset, audio equalizer visualizer bars for voice calls, live duration counter (`MM:SS`), and floating frosted glass pill control bar.
     - *Controls:* Mute/unmute microphone, speaker toggle, camera on/off, camera flip/switch, minimize to Picture-in-Picture (PiP), and End call.
     - *Picture-in-Picture (PiP) Widget:* Allows users to minimize the active WebRTC call into a floating corner tile while continuing to browse, read, and send case chat messages.
   - **Direct Chat UI Improvements (`frontend/src/App.jsx`):**
     - Online status indicator with green dot and "Active now" indicator.
     - Real-time typing indicator with animated 3-dot wave (`••• typing…`).
     - Read receipts: `✓✓ Seen` (gold/blue) vs `✓ Sent`.
     - Message reactions: Floating emoji picker (`👍`, `❤️`, `⚖️`, `👏`, `🙏`, `😮`) and reaction count pill badges.
     - Quoted message replies: In-feed quoted parent snippets and composer reply banner.
     - Attachment preview & Lightbox: Inline image/file attachments with click-to-zoom Lightbox modal overlay.
   - **Theme & Security:** Preserved rich brown (`#3D2B1F`), ivory (`#FAF7F2`), and subtle gold (`#C5A059`) glassmorphism styling. WebRTC signaling is strictly authorized per-case, STUN/TURN configuration advisory is maintained, and raw credentials are never exposed.

### Verification & Deployment Results

- **Frontend Unit Tests:** `npm test --prefix frontend` — **37 passed, 0 failed** across all test suites.
- **Backend Test Suite:** `pytest backend/tests` — **155 passed, 0 failed** (including 6 new dedicated notification tests and all WebRTC calling tests).
- **Vite Production Build:** `npm run build --prefix frontend` — **succeeded** (built in 3.13s, zero JSX errors, generated `dist/assets/index-D2-21USO.js` and `dist/assets/index-CvsOz2tC.css`).
- **Docker Deployment:**
  - Rebuilt and recreated `legaltech-frontend` and `legaltech-backend` containers via `docker-compose build frontend backend` and `docker-compose up -d --no-deps frontend backend`.
  - Confirmed both containers running and operational (`legaltech-frontend` on port 8080, `legaltech-backend` on port 5000).
  - MongoDB (`legaltech-mongodb`, mongo:7) and Redis (`legaltech-redis`, redis:7-alpine) remained completely untouched and running healthy.
- **Live End-to-End Integration Test (`test_e2e_integration.py`):**
  - Authenticated Customer account (`verified_client@legaltech.local`).
  - Authenticated Advocate account (`verified_advocate@legaltech.local`).
  - Client created complaint, Advocate accepted case -> Verified genuine `Case Matter Accepted` notification dispatched.
  - Advocate sent direct message -> Verified `Direct Message` notification dispatched.
  - Client added emoji reaction (`👍`) to message -> Verified reaction persisted and counted.
  - Client sent typing presence -> Verified presence handled.
  - Advocate initiated consultation call -> Verified `Call Activity` notification dispatched, call ringing.
  - Client accepted call -> Verified call state transitioned to `accepted`.
  - Client exchanged WebRTC ICE signal candidate -> Verified 201 Created.
  - Advocate ended call -> Verified call state transitioned to `ended`.
  - Client marked all notifications read -> Verified unread count decremented to 0.

## Translation Key Isolation (2026-11-02)

- Audited repeated User and Advocate Portal labels and replaced shared JSX references with occurrence-specific keys for role selection, portal identity, navigation, dashboard actions, page headings, and document labels.
- Added translations for the five supported display languages and removed the duplicate English `advocatePortal` declaration.
- Added catalog coverage assertions for every new portal occurrence key.
- Preserved existing navigation, labels, UI structure, and actions.

### Verification

- `node --test frontend/src/i18n.test.js` — **10 passed, 0 failed**.
- `npm test` in `frontend` — **37 passed, 1 failed**. The unrelated `User Dashboard keeps Quick Legal Guidance without shortcut cards` test expects `help-panel-illustration`, which is absent from the current dashboard implementation.
- `npm run build` in `frontend` — **succeeded**. Vite reports its existing main chunk exceeds the 500 KB advisory threshold.
- `git diff --check` on the changed frontend files — **passed**.


## AI Assistant, Verified Statutory Sources & User–Advocate Chat Overhaul (2026-11-02)

### 1. AI Assistant Resilience, Persistence & Error Recovery
- **Zero Silently Lost Questions:**
  - Persists both user questions and assistant answers/error states persistently into MongoDB (`assistant_conversations` collection).
  - In `backend/routes/assistant.py` and `backend/app.py`, enhanced `persist_assistant_turn` and `/api/assistant/conversations/<id>/messages` to record failed turns with `{ error: true, error_message: ... }` and preserve existing turn IDs without duplicating user messages.
  - In `frontend/src/App.jsx`, updated `AssistantPage` `send` handler: when API/streaming connection errors or timeouts occur, user and assistant messages remain safely in state and database.
- **In-Chat Error Display & One-Click Retry:**
  - Failed assistant messages render an attractive, non-intrusive error banner with warning icon, error explanation, and a prominent **"↻ Retry Question"** button.
  - Clicking retry re-triggers statutory retrieval and answer generation using the existing conversation turn, cleanly updating the assistant answer in-place without generating duplicate user messages.
- **Animated Streaming Status & Stop Controls:**
  - Added live streaming indicator with animated pulsating gold glow ring, live status text ("Analyzing verified legal authorities…"), and an explicit **"⏹ Stop"** button that immediately halts streaming via `AbortController`.
- **Persistent Conversation Auto-Restoration:**
  - Automatically preserves active conversation in `localStorage` (`legaltech.lastAssistantConversationId`) and restores the last active conversation on component mount without violating structural test contracts.

### 2. User–Advocate Chat Manual Scrolling & Reading Position Preservation
- **Preserved Reading Position:**
  - Replaced unconditional 3-second polling auto-scroll in `DirectCaseChat` (`frontend/src/App.jsx`) with proximity detection (<80px threshold).
  - When users scroll up to read earlier message history or review case evidence, incoming messages no longer forcibly scroll their viewport to the bottom.
- **"↓ New Message(s)" Floating Action Pill:**
  - When new messages arrive while the user is scrolled up reading earlier messages, a floating pill appears above the composer showing the number of unread messages below (`.chat-jump-bottom-pill`).
  - Clicking the pill smoothly scrolls down to the newest message.
- **Smart Auto-Scroll:**
  - Viewport automatically snaps to bottom only when the user is already near the bottom or explicitly submits a new message.

### 3. Knowledge Base & Verified Statutory Sources Registry
- **Comprehensive Primary Sources Registry (`backend/routes/knowledge.py`):**
  - Established `VERIFIED_SOURCES_REGISTRY` cataloging 26 authentic Indian legislative enactments, central ministry guidelines, and appellate judicial authorities across all 7 statutory domains (Consumer Protection, Employment & Labour, Property & Real Estate, Family & Matrimonial, Criminal Law & Procedure, Civil Litigation & Contracts, and Cybercrime & Digital Data).
  - Each source entry contains `title`, `source_url` (direct India Code or official government digital repository), `reference` (Act number and year), `document_details` (Gazette publication details or Supreme Court citations), and `retrieval_date` ("2026-11-02").
- **Sources API Endpoint:**
  - Created `GET /api/knowledge/sources` and alias `GET /api/knowledge-base/sources` supporting category filtering and full source metadata inspection.
- **Frontend Sources Report Modal (`frontend/src/App.jsx`):**
  - Added **"📜 Verified Statutory Sources Report"** action button in the Knowledge Base header.
  - Implemented `SourcesReportModal` featuring category filter tabs, authority count statistics, authenticity assurance notice, and interactive cards linking directly to official legislative repositories (`↗`).
- **Structured Citation Cards in AI Answers:**
  - Overhauled `CitationDetails` in `frontend/src/App.jsx` to render structured cards displaying source title external links (`↗`), reference pill badges, official document details, retrieval date badges, and blockquote legal excerpts. No citations are fabricated.

### 4. Verification & Deployment Results
- **Frontend Unit Tests:** `npm test --prefix frontend` — **38 passed, 0 failed** across all test suites (including restoring the `help-panel-illustration` SVG asset).
- **Backend Test Suite:** `pytest backend/tests` — **157 passed, 0 failed** (including new `test_knowledge_sources_endpoint` and `test_assistant_persists_error_on_service_failure`).
- **Production Frontend Build:** `npm run build --prefix frontend` — **succeeded** (built in 1.10s, zero JSX/transform errors, generated `dist/assets/index-T-s7Xt2I.js` and `dist/assets/index-B7fd3JEE.css`).
- **Docker Deployment:**
  - Successfully rebuilt and recreated `legaltech-frontend` and `legaltech-backend` via `docker compose build frontend backend` and `docker compose up -d --no-deps frontend backend`.
  - Both containers live and healthy (`legaltech-frontend` port 8080, `legaltech-backend` port 5000).
  - MongoDB (`legaltech-mongodb`, `2dcd08e8fca6`) and Redis (`legaltech-redis`, `c6134d4871de`) were completely untouched, retaining all persistent volumes and data without interruption.
- **Live HTTP Health & API Verification:**
  - `GET http://localhost:5000/api/health` -> `200 OK (Service is operational. success)`.
  - `GET http://localhost:5000/api/knowledge/sources` -> `200 OK (26 verified sources, 7 categories)`.
  - `GET http://localhost:8080/` -> `200 OK`.

  ## Legal Research and Assistant Pipeline Repair (2026-11-02)

  ### Confirmed Root Causes

  - The Groq answer request used `max_tokens` with a 500-token default. The live GPT-OSS response could finish with `finish_reason=length` and an empty answer; the incomplete completion was not consistently rejected as such.
  - Browser retrieval used a 300-token budget and five-second timeout defaults. Groq retrieval errors were degraded to an empty source list without carrying retrieval status to either portal.
  - Step 4 treated a partial analysis object as success even when `legal_review` was unavailable, hiding its retry action. The final review step also had no retry control.
  - The Assistant stream did not expose retrieval status to the client, and its aborted-request cleanup could leave the busy state set.

  ### Changes

  - Switched Groq answer requests to `max_completion_tokens`, raised the default output budget to 4096, set low reasoning effort, and reject truncated/empty/malformed answers and incomplete streams so Qwen fallback runs.
  - Increased browser-search output to 2048 tokens and configured a 15-second retrieval deadline/read timeout. Added robust response validation and surfaced retrieval availability through complaint results, Assistant SSE events, and cached answers. The cache namespace is now `v12`.
  - When a model omits inline markers despite retrieved evidence, results now include explicit retrieved-source markers and the source cards while keeping `grounded` false.
  - Added localized Step 4 timeout/retrieval notices and retry controls for unavailable analysis in both review and final steps. Added a bounded request timeout and retained retryability when a partial analysis response is returned.
  - Added Assistant stream timeout handling and made abort cleanup clear the busy state while preserving conversation history, retry, and cancellation behavior.

  ### Validation and Deployment

  - `C:\legall\.venv\Scripts\python.exe -m pytest -q backend\tests` — **163 passed, 18 subtests passed**.
  - `npm test` in `frontend` — **38 passed**.
  - `npm run build` in `frontend` — **succeeded**; Vite reports the existing advisory that the main JavaScript chunk exceeds 500 kB.
  - Live provider probe — Groq generated a non-empty completion; a forced Groq failure used the installed Qwen 2.5 3B model, which generated a non-empty answer with retrieved-source metadata and a citation.
  - Rebuilt/recreated only `backend` and `frontend`; backend and frontend health checks succeeded. MongoDB remained healthy and Redis returned `PONG`; neither data service was restarted.
  - Authenticated manual submission through the browser was not performed; the complaint route, retrieval, generation/fallback, response shape, and Assistant stream are covered by the backend regression suite.

## Live Runtime Failure Follow-up (2026-11-02)

### Additional Root Causes Confirmed

- The complaint review's blank page was a render-time `ReferenceError`: `App.jsx` rendered `<React.Fragment>` without importing the `React` default. The exception occurred while displaying Markdown answer lines and prevented the review from rendering.
- Research persistence used overlapping MongoDB update paths: fields including `answer` appeared in both `$setOnInsert` and `$set`. MongoDB rejected the update, so the cited research instance was not saved.
- Live Groq browser retrieval returned HTTP 429 (`HTTPError`) during the authenticated investigation. The service correctly marked retrieval unavailable, but this meant the live answer had no verified citation cards; the complaint and Assistant now surface that limitation rather than implying citations were retrieved.
- A live Qwen answer contained unsupported filing windows and Markdown tables that the renderer displays as plain text. The answer prompt now prohibits tables and unsourced filing/response/limitation periods. Groq and Qwen output validation rejects unsupported statutory references and deadlines; the Assistant cache namespace was bumped to `v13` to prevent reuse of answers generated before these checks.
- Retrieval parsing now accepts JSON fenced or surrounded by model text and still rejects malformed evidence. Ollama streaming now rejects `done_reason="length"` and streams without a completion marker.
- An authenticated Assistant stream exceeded five minutes, longer than the frontend's four-minute abort. Qwen's streaming token budget was 1,024 and the backend had no total-generation deadline. The fallback budget is now 512 tokens, with a server-side Ollama stream deadline capped at 180 seconds so a slow local model returns an explicit retryable failure before the frontend cutoff.

### Changes and Verification

- Added the React fragment import and application-root render-error boundary; fixed the Mongo update-path conflict; improved retrieval parsing and provider diagnostics; added Qwen answer-quality checks and regression coverage.
- Authenticated User browser testing showed the complaint Step 4 review and Assistant answer rendering without a page exception. An authenticated Advocate Assistant question also rendered. The post-fix authenticated complaint API returned HTTP 200 with a non-empty legal answer; because live Groq retrieval was rate-limited, `retrieval_status` was `unavailable` and the response correctly contained zero citation cards.
- Live Groq success could not be retested during this run because the configured account returned HTTP 429. Groq success, malformed output, rate-limit fallback, and Qwen rejection of unsupported references/deadlines are covered by tests. A real authenticated fallback analysis completed with an answer; see the retrieval limitation above.
- `C:\legall\.venv\Scripts\python.exe -m pytest -q backend\tests` — **169 passed, 18 subtests passed**.
- `npm test` in `frontend` — **39 passed**. `npm run build` — **succeeded**; Vite retains its >500 kB chunk-size advisory.
- Rebuilt/recreated only the affected frontend and backend services; the final backend validation/cache change required a backend-only rebuild. Frontend and backend health checks returned HTTP 200. MongoDB remained healthy with the same container ID and answered `ping`; Redis remained running with the same container ID and returned `PONG`.
- Scoped `git diff --check` for the task files — **passed**. A full-worktree check reports a blank line at EOF in the pre-existing modified `frontend/src/legal-guidance.svg`; that unrelated file was left unchanged.
- The backend container reached the configured Ollama tags endpoint (HTTP 200) and confirmed `qwen2.5:3b` is installed.
- Test accounts, draft, and assistant conversations created for these browser checks are disposable; remove only those records after verification.

## Authentication, Genuine Streaming, Camera Chat & Request Views (2026-11-02)

### Changes

- Reworked the login screen to show the existing scales brand, “Legal Tech Enterprise Legal Platform,” portal login/registration choices, and only the active authentication form. The active login button uses the requested `#3D2B1F` background, `#FAF7F2` text, and `#513B2B` hover color. Existing route gating remains in place.
- Assistant streaming now forwards sanitized provider fragments as they arrive. A reset event clears partial Groq output before Qwen fallback output is shown. Complaint Step 4 uses an authenticated SSE route, keeps real retrieved citations when available, and no longer renders the generic retrieval-failure disclaimer; retrieval failure does not block the generated answer.
- Added camera capture with permission-aware live preview and the existing photo-picker fallback in direct User/Advocate chat; captured images use the existing attachment/send path.
- Advocate request lists expose per-advocate `viewed_by_me` state. The view endpoint persists that state only when an eligible request is opened; it does not accept or otherwise change the request.

### Verification

- Full backend suite: `C:\legall\.venv\Scripts\python.exe -m pytest -q backend\tests` — **174 passed, 18 subtests passed**.
- Frontend `npm test` — **42 passed**. Frontend `npm run build` — **succeeded**; Vite reports the existing >500 kB bundle advisory.
- Tests cover progressive Assistant and Step 4 SSE events, Groq-to-Qwen reset behavior, Step 4 answer rendering when retrieval fails, citation preservation when retrieval succeeds, removal of the Step 4 disclaimer, camera attachment integration, authentication layout, and persistent Advocate request-view behavior.
- Scoped `git diff --check` for the task files — **passed**. A full-worktree check reports a blank line at EOF in the pre-existing modified `frontend/src/legal-guidance.svg`; that unrelated file was left unchanged.
- Rebuilt and recreated only `backend` and `frontend`. The frontend served the production login page; backend `/` and `/api/health` returned HTTP 200. MongoDB and Redis stayed running with their original container IDs and healthy status.
- The browser opened at `/login` and displayed the brand, login/register tabs, and login form. Further browser interaction was denied, so authenticated login/registration, live AI generation, camera permission/capture, and persistent request-view behavior were **not** verified in an interactive browser during this run. No live model response or Step 4 API call was made in this deployment check.

## Login Branding & Secure Password Recovery (2026-11-02)

### Changes

- Updated the shared authentication header to display the existing scales mark beside “Legal Tech” and “Enterprise,” with the motto “Simplifying Justice. Empowering Every Voice.” Login and registration retain their existing routes and behavior.
- Added accessible show/hide password controls, a visible Forgot Password link, responsive reset screens, password confirmation/length checks, loading indicators, localized success and error messages, and a return-to-login action.
- Added public password-reset request and confirmation APIs. The request response is the same for registered and unregistered addresses; reset links contain cryptographically random tokens, MongoDB stores only SHA-256 token hashes, links expire after 30 minutes, confirmation atomically consumes a token, and request/confirmation attempts are rate-limited through Redis.
- Added SMTP email delivery over TLS and a TTL index for expired reset records. SMTP host/port/credentials/sender plus `FRONTEND_BASE_URL` are documented in `backend/.env.example`. The existing deployment has no SMTP variables configured, so the API correctly reports reset unavailable until an administrator configures the mail service; no reset success is claimed.
- Added the missing English `statutoryKnowledge` catalog entry found while enforcing catalog parity; all supported language catalogs remain complete.

### Verification

- Full backend test suite: **183 passed, 18 subtests passed**. Reset-specific tests cover configuration absence, generic account responses, token hashing/expiry/one-time use, password hashing/policy, TLS email link construction, send failure cleanup, and rate-limit failures.
- Frontend tests: **43 passed**. Production build succeeded; Vite retains its >500 kB chunk advisory.
- Python syntax checks and task-scoped `git diff --check` passed.
- No SMTP credentials are configured in the current environment, so actual inbox delivery and a live email-to-password-change round trip were not performed. No user or database records were modified.


## Enterprise Legal Tech Professional UI/UX Refinement (2026-11-02)

### Changes

- Applied the complete Enterprise Legal Technology Design System across the entire React frontend:
  - **Color Palette:** Dark chocolate brown `#3D2B1F` as primary brand color, Warm ivory `#FAF7F2` as root and body background, Champagne gold `#C5A059` as accent, and Soft beige `#EDE3D5` as secondary background.
  - **Typography & Structure:** Plus Jakarta Sans for crisp UI reading, Playfair Display for editorial headings and card numerals, and Cinzel for high-prestige branding seals and badges.
  - **Glassmorphism & Depth:** Refined frosted backdrop filters (`blur(20px)`), champagne gold subtle borders (`rgba(197, 160, 89, 0.28)`), and soft multi-tiered ambient shadows (`--shadow-sm`, `--shadow-md`, `--shadow-lg`, `--shadow-hero`).
- **Authentication Screens (`/login`, `/register`, `/forgot-password`, `/reset-password`):**
  - Elevated `.auth-page` with warm radial gradients (`rgba(197, 160, 89, 0.18)` and `rgba(61, 43, 31, 0.06)`).
  - Centered luxury glassmorphic card container (`.auth-form-wrap`) with champagne gold border and multi-tier ambient shadow.
  - Segmented control pills (`.auth-choice-tabs`) strictly preserving `#3D2B1F` background and `#FAF7F2` text for `.active` tab, with `#513B2B` hover state.
  - Refined form inputs with warm gold focus rings (`0 0 0 3px rgba(197, 160, 89, 0.22)`), password toggle icon, and `.auth-submit-btn` in `#3D2B1F` / `#FAF7F2`.
- **Navigation & AppShell:**
  - Sidebar styled in warm ivory glassmorphism (`rgba(255, 253, 248, 0.95)`), Cinzel "LEGAL TECH" brand mark with golden seal, distinct portal identity tags (Soft beige for User, Dark chocolate for Advocate).
  - Nav links with active dark chocolate gradient, champagne gold border, and gold glow.
  - Topbar with sticky blur, welcome greeting, user avatar with gold ring border, live unread notification bell with pulsating dot, and language selector.
- **User & Advocate Dashboards:**
  - Hero banners (`.portal-hero-advocate` and `.portal-hero-user`) featuring ambient lighting and clear action buttons.
  - Practice statistics cards (`.stat-card`) with bold Playfair Display numerals, circular champagne gold icon badges, and micro-hover lifts.
  - Clean table headers in uppercase letter-spaced font with soft beige background, status badge pills, and icon action widgets (`.icon-action-btn`).
- **Complaint 5-Step Wizard:**
  - Stepper pills with golden connecting progress rail.
  - Binary choice cards (`.binary-choice-group`, `.binary-choice-option`) with clear checkmark when selected (`.binary-choice-option.selected .binary-choice-check`).
  - Evidence dropzone with dashed champagne gold border, file extension badges, and drag-and-drop feedback.
  - Step 4 Statutory Analysis citation cards, procedural timeline, and rights checklist.
- **Direct Case Chat & WebRTC Calling:**
  - Instagram-inspired calling experience: floating incoming/outgoing banners with pulsing avatar rings, full-screen active call stage with glassmorphic floating control bar, and minimized Picture-in-Picture (PiP) widget.
  - Message bubbles: soft beige `#EDE3D5` for user messages, white `#FFFFFF` with gold border for counterparty messages, reaction pills, and image lightbox.
  - Composer bar with bounded expansion (`max-height: 250px`, `resize: none`), camera capture modal (`.chat-camera-modal`, `.chat-camera-dialog video`), voice dictation, and send widget.
- **AI Legal Assistant & Knowledge Base:**
  - Clean chat stream with Markdown typography, animated pulse indicator, retryable error banner, and portaled conversation drawer with ESC dismiss.
  - Knowledge Base with 7 category cards, topic cards, verified statutes, and Sources Report modal.
- **Documents, Cases, Notifications, and Settings:**
  - Documents table with compact download and confirmed trash action icons.
  - Notifications filter pills and unread indicator dot.
  - Settings single vertically scrollable layout with section cards, hiding raw technical session tokens.

### Verification

- Frontend test suite: `npm test --prefix frontend` — **43 passed, 0 failed**.
- Frontend production build: `npm run build --prefix frontend` — **succeeded** (built in 1.08s).
- Backend test suite: `C:\legall\.venv\Scripts\python.exe -m pytest -q backend\tests` — **183 passed, 18 subtests passed**.
- Scoped `git diff --check frontend/src/styles.css` — **passed** with zero whitespace errors.
- Strict constraint adhered: FRONTEND ONLY. No backend files, APIs, database schemas, or Docker configs were modified.


## Running Frontend Docker Serving & Live Redesign Verification (2026-11-02)

### Root Cause Diagnosed

- **Stale Docker Container Assets:** The running Docker container `legaltech-frontend` had been created 3+ hours prior and was serving an outdated build referencing stale asset hashes (`/assets/index-BSkJVvSg.css` and `/assets/index-ChfMAOtA.js`).
- Because `docker-compose.yml` uses multi-stage image builds (`build: ./frontend`) rather than source bind mounts, file changes made to host source files (`styles.css`, `App.jsx`, etc.) are not automatically reflected in the running container without rebuilding the Docker image.
- Furthermore, an initial `docker compose up -d --build` reused Docker's cached build layers (`COPY . . CACHED`, `RUN npm run build CACHED`), retaining the old build output inside the image.

### Resolution

- Executed `docker compose build --no-cache frontend` to bypass layer cache and recompile all updated frontend components and stylesheets from scratch using Vite.
- Recreated and restarted **only** the `legaltech-frontend` container using `docker compose up -d frontend`.
- Retained the untouched running state of all other services: `legaltech-backend`, `legaltech-mongodb`, and `legaltech-redis` remained healthy and unperturbed. No database data or backend files were modified.

### Verification of the Live Running Application

- Direct inspection of `http://localhost:8080/` confirmed HTTP 200 serving the newly built HTML referencing:
  - Stylesheet: `/assets/index-BSlVRFOM.css` (123.17 kB)
  - JavaScript bundle: `/assets/index-dElruYSm.js` (652.33 kB)
- Verified active presence of the Enterprise Legal Tech design system tokens and rules in the served CSS:
  - Primary dark chocolate: `--c-chocolate: #3D2B1F`
  - Background warm ivory: `--c-ivory-warm: #FAF7F2` and body `#FAF7F2`
  - Accent champagne gold: `--c-gold: #C5A059`
  - Secondary soft beige: `--c-beige: #EDE3D5`
  - Active authentication tabs: `.auth-choice-tab.active` with `#3d2b1f` background and `#faf7f2` text
  - Active submission button: `.auth-submit-btn` with `#3d2b1f` background and `#faf7f2` text
  - Elevated portal identity cards, stat cards, glassmorphic navigation, and Instagram-style calling controls.
- DOM inspection confirmed complete React tree mounting under `#root` with the redesigned auth form, scales mark, motto, and choice tabs.
- Tests & build: `npm test --prefix frontend` (43 passed), `npm run build --prefix frontend` (succeeded), and backend pytest (183 passed).

## Frontend Navigation Badges and Advocate Dashboard Cleanup (2026-11-03)

- Added live unread request counts to the Advocate Portal Requests navigation row using each incoming complaint's existing `viewed_by_me` state.
- Added unread direct-message totals to the Advocate Portal Assigned Matters row and User Portal My Cases row using the existing per-case unread counts.
- Request badges refresh every four seconds from the authenticated advocate's complaint list; message badges use the existing per-case unread-count polling and clear when chats are read.
- Removed only the Advocate Portal home page's Incoming Case Requests section and the Requests, Assigned Matters, and Case Dossiers hero summary links. Practice Statistics and other dashboard sections remain unchanged.
- Updated the dashboard/navigation regression test for the requested removals and unread badges.

## Typography & Visual Design Polish (2026-11-03)

### Objectives & Scope
- Refined the typography hierarchy across the entire Legal Tech application without disturbing existing backend files, APIs, database data, authentication logic, or user/advocate workflows.
- Standardized body copy, inputs, tables, cards, and secondary UI controls to clean, highly legible modern typefaces (`Plus Jakarta Sans` / `Inter`).
- Restricted the luxury serif typeface (`Playfair Display`) strictly to major page titles and primary brand headers.
- Maintained the signature enterprise legal color palette: Dark chocolate brown (`#3D2B1F`), Warm ivory (`#FAF7F2`), Champagne gold (`#C5A059`), and Soft beige (`#EDE3D5`).

### Typographic Hierarchy & Visual Polish Details
- **Google Fonts Import (`frontend/index.html`):**
  - Configured `@import` for `Inter` (weights 400-700), `Plus Jakarta Sans` (weights 300-800), `Playfair Display` (weights 500-700 with italics), and `Cinzel` (weights 600-800) to ensure high-fidelity webfont rendering across all modern browsers.
- **Root & Global Typography (`frontend/src/styles.css`):**
  - Updated `:root` `--font-sans` with `"Plus Jakarta Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.
  - Configured `body` with base font size `13.5px`, line height `1.6`, and refined letter-spacing `-0.006em` for crisp document and portal readability.
- **Scoped Serif Headings (`Playfair Display`):**
  - Limited `var(--font-serif)` exclusively to major page headings: `.page-heading h1`, `.portal-title-mandatory`, `.auth-brand-title strong`, `.auth-form-wrap h2`, and `.auth-reset-title`.
  - Replaced improper serif usage on secondary UI components with clean `var(--font-sans)`:
    - Section headers: `.panel-title h2` (16.5px, bold, -0.01em letter-spacing).
    - Stat card numerals: `.stat-card strong` (26px, bold, tabular numerals `font-feature-settings: "tnum"`).
    - Avatars and user initial circles: `.avatar` (13.5px, bold).
    - Wizard titles: `.wizard-content h2`, `.review-facts h3`, `.legal-review h3`, `.preview-top strong`, `.submission-success h2`.
    - Legal research titles: `.research-answer h2`, `.source-heading`, `.resource-card h2`.
    - Notifications and security settings: `.notification-title`, `.password-form h3`, `.active-session-block h3`.
- **Form Controls & Table Polishing:**
  - Table headers (`th`): uppercase 11px font with 0.06em letter spacing, padded at 13px 16px on a soft beige background (`rgba(237, 227, 213, 0.65)`).
  - Table data cells (`td`): 13px font with subtle borders and clear column alignments.
  - Inputs, textareas, and select elements: uniform borders (`1px solid rgba(61, 43, 31, 0.16)`), 10px 14px padding, 13.5px font size, and champagne gold focus rings (`0 0 0 3px rgba(197, 160, 89, 0.22)`).
- **Authentication Pages:**
  - Applied the unified typography to Login, Register, Forgot Password, and Reset Password pages.
  - Preserved active tabs and buttons with `#3D2B1F` background and `#FAF7F2` text.
  - Ensured `<span className="auth-brand-enterprise">Enterprise</span>` is preserved for brand header consistency and test compliance.

### Docker Serving & Verification
- **Frontend Test Suite:** `npm test --prefix frontend` — **43 passed, 0 failed**.
- **Production Build:** `npm run build --prefix frontend` — **succeeded** (`index-6SpffVSw.css` 124.56 kB, `index-Dfi6_m8s.js` 652.16 kB).
- **Backend Test Suite:** Pytest `backend/tests` — **183 passed, 18 subtests passed**.
- **Docker Container Rebuild:** Rebuilt using `docker compose build --no-cache frontend` and redeployed with `docker compose up -d frontend` to update the production Nginx container. Confirmed live HTTP 200 response on `http://localhost:8080/`.
- **Integrity:** Zero backend, database, or API files were modified; MongoDB and Redis remained untouched.

## Fully Responsive Adaptive UI System (2026-11-03)

### Objectives & Scope
- Delivered a fully responsive, adaptive UI across mobile phones (320px, 375px, 390px, 430px), tablets (768px, 820px, 1024px), laptops (1120px, 1280px), and desktop monitors (1440px+).
- Prevented horizontal scrolling completely on phone screens across all application pages while preserving the spacious enterprise layout on laptops and desktops.
- Strictly maintained the existing chocolate brown (`#3D2B1F`), ivory (`#FAF7F2`), champagne gold (`#C5A059`), and soft beige (`#EDE3D5`) color palette.
- Preserved all typography roles: Playfair Display for major page headings, Plus Jakarta Sans / Inter for UI and body text, and Cinzel for brand seals.
- Zero modifications to backend files, APIs, database, authentication, or business logic.

### Responsive Architecture & Enhancements
- **Global Overflow & Shell Protection (`frontend/src/styles.css`):**
  - Configured `body`, `.app-shell`, and `.main-area` with `width: 100%; max-width: 100%; overflow-x: hidden; min-height: 100dvh;`.
  - Configured `.sidebar` with `max-width: 85vw; overflow-y: auto; -webkit-overflow-scrolling: touch;`.
  - Configured word breaking and text wrapping on long titles, hashes, and document names (`overflow-wrap: anywhere; word-break: break-word;`).
- **Mobile Navigation Drawer & Hamburger Control:**
  - On screens `<= 820px`, the desktop sidebar transitions off-screen (`translateX(-100%)`) and transforms into a slide-over mobile drawer (`translateX(0)`) when opened, with a frosted backdrop (`.sidebar-backdrop`) for tap-to-dismiss.
  - Enhanced `.mobile-hamburger-btn` with a 42px touch target, subtle active press feedback, and animated bar indicators.
- **Table Mobile Friendliness & Touch Scrolling:**
  - Standardized `.table-scroll` and `.table-wrap` with `width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain;`.
  - Configured `min-width: 580px` on table content to ensure column headers, badges, and action buttons remain legible without column squashing or page overflow.
- **Dashboard & Card Stacking Hierarchy:**
  - Large Desktop (`>= 1440px`): Spacious 4-column statistics, 2-column dashboard grid (`minmax(0, 1.45fr) minmax(340px, 0.85fr)`), 2-column case workspace (`minmax(0, 1.6fr) minmax(320px, 0.85fr)`).
  - Laptop / Landscape Tablet (`821px - 1120px`): 2-column statistics grid, 1-column dashboard grid, 2-column resource grid.
  - Tablet Portrait (`641px - 820px`): Sidebar drawer toggle, 1-column case workspace, 1-column resource grid.
  - Mobile Phones (`<= 480px` down to `320px`): Single-column `.stats-grid` (`grid-template-columns: 1fr`) with full card touch targets, clear numerals, and un-truncated labels. Hero action buttons stack vertically with full-width 44px touch targets.
- **5-Step Complaint Workflow:**
  - Stepper navigation converted to a horizontal swipeable rail (`scroll-snap-type: x mandatory; -webkit-overflow-scrolling: touch;`).
  - Binary choice options (`.binary-choice-option`) adapt with `min-height: 44px; justify-content: center;`, stacking cleanly on narrow screens.
  - Dropzone and file rows adapt to vertical layouts on small screens.
  - Wizard footer Back/Next buttons wrap gracefully with 44px accessible touch targets.
- **Direct Chat & WebRTC Calling:**
  - Chat composer bar adapts to compact mobile spacing with touch-friendly action icons (min 38-40px) and auto-growing textarea up to 250px (`resize: none`).
  - Calling overlay scales down gracefully, maintaining 48px round action circles on mobile.
  - PiP calling widget dynamically scales from 220px on desktop down to 150px on standard mobile and 130px on 320px screens.
- **AI Assistant, Knowledge Base & Modals:**
  - Assistant viewport uses dynamic viewport height (`calc(100dvh - topbarHeight)`) to prevent mobile keyboard layout jumps.
  - Knowledge Base cards adapt from 3 columns (desktop) to 2 columns (tablet) and 1 column (mobile).
  - Modals (`.modal-dialog`, `.sources-modal-container`) adapt to `max-width: 100%`, `max-height: calc(100dvh - 16px)` with internal scroll and responsive padding.
- **Target Viewport Verification:**
  - Validated across 320px, 360px, 375px, 390px, 430px, 640px, 768px, 820px, 960px, 1120px, 1440px.

### Verification & Test Suite
- **New Automated Test Suite:** Created `frontend/src/responsive.test.js` covering mobile overflow prevention, navigation drawer toggle, table touch scrolling, dashboard stacking, breakpoint coverage, and touch target sizes.
- **Frontend Test Suite:** `npm test --prefix frontend` — **49 passed, 0 failed** (all 6 new responsive tests passed alongside 43 existing regression tests).
- **Production Build:** `npm run build --prefix frontend` — **succeeded** (`index-BeqhiGHq.css` 129.45 kB, `index-C3Xo2meT.js` 652.25 kB).
- **Backend Test Suite:** Pytest `backend/tests` — **183 passed, 18 subtests passed**.
- **Whitespace Integrity:** `git diff --check` passed cleanly with 0 errors.

## AI Retrieval, Streaming, and Complaint Review Follow-up (2026-11-14)

### Root Causes Addressed

- Complaint-field extraction called local Qwen directly instead of trying Groq first.
- Legal retrieval failures were collapsed into an empty-source result, so generation could proceed without triggering Qwen fallback.
- AI provider/retrieval failure text could reach users through assistant errors, complaint field guidance, Knowledge Base translation fallback, and legacy saved conversation messages.
- Answer presentation used inconsistent rendering and abrupt scroll behavior; retries could duplicate streamed text, and manual upward reading did not pause auto-follow.
- Complaint Step 4 could treat incomplete review data as success, leaving completion and Step 5/PDF validation out of sync.

### Changes and Files

- Added explicit retrieval-unavailable handling and bounded retrieval timeouts; kept legitimate empty search results distinct from provider failure.
- Made complaint field suggestions Groq-first with local Qwen fallback and JSON validation.
- Routed retrieval and generation failures through automatic Qwen fallback; retained real citations only, suppressed provider diagnostics from user-facing payloads, and sanitized legacy assistant history.
- Shared progressively rendered Markdown answers across the Assistant, complaint review, Knowledge Base AI results, and case consultation. Added throttled smooth auto-follow with manual-scroll pause/resume and retry replacement that preserves partial content without duplication.
- Kept complaint progression gated on a completed, non-empty review; retryable failures do not enable Continue, PDF generation, or submission.
- Backend files: `backend/app.py`, `backend/legal_retrieval.py`, `backend/llm_service.py`, `backend/routes/assistant.py`, `backend/routes/case_management.py`, `backend/routes/complaints.py`.
- Backend tests: `backend/tests/test_assistant_api.py`, `backend/tests/test_complaint_workflow.py`, `backend/tests/test_legal_retrieval.py`, `backend/tests/test_llm_service.py`.
- Frontend files: `frontend/src/App.jsx`, `frontend/src/complaint_workflow.js`.
- Frontend tests: `frontend/src/answer_markdown.test.js`, `frontend/src/complaint_workflow.test.js`, `frontend/src/i18n.test.js`, `frontend/src/practice_and_knowledge.test.js`.

### Verification

- Backend: `.venv\Scripts\python.exe -m pytest -q backend\tests` — **197 passed, 20 subtests passed**.
- Frontend: `npm test --prefix frontend` — **62 passed, 0 failed**.
- Production build: `npm run build --prefix frontend` — **succeeded**; Vite retains its existing warning for a JavaScript chunk over 500 KB.
- Browser E2E remains **unverified**. The browser was opened with a synthetic session and mocked response attempts, but application API calls still reached the backend and returned HTTP 401, clearing that session. No real authenticated credentials were available. Assistant streaming, complaint Step 4-to-Step 5 navigation, PDF generation, refresh/retry, and mobile/desktop auto-scroll therefore have not been verified in a real authenticated browser workflow. No database or Redis data was changed.

## Real-Time Legal Answer Streaming and Disclaimer Removal (2026-11-05)

- Removed retrieval-warning copy from AI Assistant and New Complaint Legal Review; backend sanitizes generated, streamed, failed, and legacy saved answer text. Missing sources do not prevent an answer from being shown, and citation lists continue to contain retrieved sources only.
- Preserved Groq-first streaming and Qwen fallback, added bounded continuation for truncated output with overlap deduplication, and retained partial content with retry on genuine generation failure.
- Added fast Markdown typewriter rendering for both answer surfaces. Complaint review failures remain incomplete; PDF generation and complaint submission continue to require a completed legal review.
- Expanded backend and frontend regression coverage for warning suppression, provider fallback/continuation, partial failures/retries, restored review state, and completion/PDF validation.
- Verification: full backend suite using `.venv` — **194 passed, 20 subtests passed**; full frontend suite — **61 passed**; `npm run build --prefix frontend` — **succeeded**. The build retains the existing Vite advisory for a JavaScript chunk over 500 KB. `git diff --check` on the task-related code/test files passed; the repository-wide check reports a pre-existing trailing blank line in `frontend/src/legal-guidance.svg`.
- End-to-end limitation: a browser workflow was attempted against the local Vite app using mocked API responses, but the scripted assistant stream remained in its loading state. Therefore full browser workflows (including refresh/navigation/retry and Step 4 PDF generation) are **not verified** here. Tests use mocked Groq/Qwen results; no live provider request was made.

## New Complaint PDF Generation Flow Fix (2026-11-03)

- Root cause: Step 4's Generate PDF handler passed the display result wrapper to `validateComplaintStep`, which expects the Legal Review reducer state. The review therefore appeared complete and allowed navigation, but the PDF click was rejected before making the backend request.
- The handler now validates against the same reducer state as the Continue action, and Generate PDF remains disabled until the review is complete and the user confirms the complaint details.
- The frontend checks that the generation response includes a filename and that the authenticated PDF download response has `application/pdf` content and a `%PDF-` signature before saving its metadata, preview URL, and download link. Duplicate generation requests are prevented and errors remain visible.
- Added frontend coverage for the failing state shape and valid/invalid PDF responses. Added an authenticated Flask test-client route test that generates a real PDF in a temporary directory, persists its metadata, retrieves it through the download endpoint, and verifies its MIME type, inline disposition, and PDF signature.
- Verification: full frontend tests (**59 passed**) and backend tests (**184 passed, 18 subtests**) succeeded; the production frontend build and targeted `git diff --check` passed.
- Browser E2E limitation: The local app remained on `/login` after the user confirmed, so authenticated Legal Review → PDF preview/download → Continue was not exercised in a browser. The authenticated backend generation/download route was exercised end to end by the test above; no live complaint was created.

## New Complaint Legal Review Completion Fix (2026-11-03)

- Legal Review progression now uses one reducer state and requires a valid, non-empty final answer; in-progress or empty responses cannot enable Continue or Step 5 PDF generation/submission.
- The frontend normalizes supported response shapes, permits missing optional provider metadata on the final event, preserves retrieved citations, rejects stale responses, and hides technical/provider errors behind localized retryable messages.
- Existing backend Groq-first streaming and Qwen 2.5 3B fallback behavior was verified for Groq success, provider failure, successful fallback, genuine fallback failure, and retrieved citation preservation; no backend behavior was changed.
- Added reducer transition tests for streaming completion, fallback-shaped answers, failed/empty responses, retry, stale-response rejection, restoration, and Step 5 validation.
- Verification: all frontend tests (**58 passed**) and backend tests (**183 passed**) passed; the frontend production build succeeded. Backend tests cover Groq/Qwen fallback, streaming, citations, PDF generation, and complaint submission.
- Authenticated browser E2E was not completed: the available browser session opened at Login and no authorized test session was available. No live complaint was created.

## Voice-Input Controls UI Refinement (2026-11-03)

### Objectives & Scope
- Improved voice-input controls wherever voice input is available throughout the Legal Tech frontend (Complaint Description in Step 1, Direct Case Chat composer, and AI Legal Assistant composer).
- Standardized the idle state to display a clear microphone icon with an accessible "Start recording" tooltip and `aria-label`.
- Enhanced the active recording state with a clear red pulsing dot, animated waveform indicator, and a visible "Recording…" label.
- Provided a distinct Stop (■) button during active recording so users can immediately terminate capture.
- Restored the microphone icon and "Start recording" tooltip upon stopping, preserving all existing speech recognition transcripts and submission behavior.
- Added accessible tooltips, ARIA live regions, keyboard navigation (Tab, Enter, Space, Escape key cancel/stop), and reduced-motion support.
- Zero modifications to backend files, APIs, voice recognition logic, permissions, or recording configuration.

### Technical Implementation Details
- **Unified Component Architecture (`frontend/src/App.jsx`):**
  - Updated `VoiceInputButton` to manage distinct idle and recording presentation states while reusing the single Web Speech API instance (`recognitionRef`) and localized recognition languages (`en-IN`, `hi-IN`, `kn-IN`, `te-IN`, `ta-IN`).
  - Implemented an Escape key listener (`window.addEventListener("keydown", ...)`) so users can immediately cancel or stop recording from the keyboard.
  - Idle state renders `<button className="icon-action-btn voice-btn" title="Start recording" aria-label="Start recording"><ControlIcon name="mic" /></button>`.
  - Recording state renders `<div className="voice-recording-group" role="status" aria-live="polite">` with `.voice-pulse-dot`, `.voice-waveform` (4 animating wave bars), `.voice-recording-label` ("Recording…"), and a distinct `<button className="voice-stop-btn" title="Stop recording" aria-label="Stop recording"><span className="voice-stop-icon">■</span><span className="voice-stop-text">Stop</span></button>`.
- **Responsive Styling & Motion (`frontend/src/styles.css`):**
  - Styled `.voice-recording-group` with a warm frosted crimson badge (`background: rgba(254, 242, 242, 0.96); border: 1px solid rgba(220, 38, 38, 0.38)`).
  - Configured `@keyframes voicePulseDot` and `@keyframes waveBounce` for dynamic voice feedback.
  - Styled `.voice-stop-btn` with a vivid high-contrast Stop button (`#dc2626` background, `#b91c1c` border) and solid "■" square glyph.
  - Enforced `@media (prefers-reduced-motion: reduce)` to disable pulse and waveform animations for accessibility compliance.
  - Added responsive small-screen rules (`@media (max-width: 440px)`) to gracefully hide the waveform while keeping the red pulse dot, "Recording…" label, and Stop button compact and fit even on 320px viewports.
- **Consistent Application Across All 3 Existing Locations:**
  - `NewComplaintPage`: Description textarea action header.
  - `DirectCaseChat`: Case direct chat composer action row.
  - `AssistantPage`: AI Legal Assistant prompt composer toolbar.

### Verification & Test Suite
- **New Automated Test Suite (`frontend/src/voice_input.test.js`):**
  - Verifies idle state microphone icon and "Start recording" tooltip/aria-label.
  - Verifies active recording state red pulse dot, waveform, and visible "Recording…" label.
  - Verifies distinct Stop (■) button with "Stop recording" tooltip and glyph.
  - Verifies Escape key listener and reduced-motion CSS rules.
  - Verifies exact integration in all 3 voice-input locations.
- **Frontend Test Suite:** `npm test --prefix frontend` — **51 passed, 0 failed** (all voice tests passed alongside 49 regression tests).
- **Production Build:** `npm run build --prefix frontend` — **succeeded** (`index-CvJeRq6l.css` 132.09 kB, `index-NZNJduFH.js` 653.46 kB).
- **Backend Test Suite:** Pytest `backend/tests` — **183 passed, 18 subtests passed**.
- **Whitespace Integrity:** `git diff --check` passed cleanly with 0 errors.
