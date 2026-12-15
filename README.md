# GoCreate AI

 natural-language image creation, conversational prompt refinement, and interactive visual workflows using the official **fal Agent SDK** (`@fal-ai/client`).

---

## 1. Product Overview

**GoCreate AI** gives users a clean, ChatGPT-inspired creative workspace where they can describe visual concepts in plain English. Instead of manually tuning model endpoints, aspect-ratio parameters, or prompt engineering templates, users converse naturally with a backend-powered creative agent that:

- Understands creative intent and plans generation steps
- Asks follow-up clarification questions or requests approval when needed
- Streams real-time progress updates derived directly from the agent lifecycle
- Generates high-resolution images and displays them inline with download, copy-prompt, lightbox preview, and regeneration controls
- Supports image-reference uploads via fal storage for guided visual edits and variations

---

## 2. Features

- **Conversational Image Generation**: Describe scenes, products, illustrations, or portraits in natural language and continue refining results across multi-turn conversations.
- **Interactive Clarifications & Approvals**: When the fal Agent detects ambiguity or `reviewBeforeGenerating` is enabled, interactive option cards and approval controls render directly inside the chat thread.
- **Real-Time Streaming Progress**: Server-Sent Events (SSE) stream live snapshots from `agent.stream()` and `agent.responses.stream()` so progress indicators reflect actual agent states (`queued`, reasoning, tool execution, `waiting_for_input`, `completed`, or `failed`).
- **Reference Image Uploads**: Upload PNG, JPEG, or WebP images (up to 10 MB), validated by MIME type and magic bytes on the server, uploaded to `fal.storage.upload()`, and sent as multimodal `input_image` parts to the agent.
- **In-Chat Image Actions**: Fullscreen lightbox preview, direct image download (via SSRF-protected download proxy), prompt copying, and one-click regeneration.
- **Conversation Management**: Create new conversations, auto-generate titles from the first prompt, switch between recent threads, clear active chats, or delete threads—persisted locally in browser `localStorage`.
- **Creative Preferences**: Configure default aspect ratio, preferred resolution, and plan-review behavior in Settings.

---

## 3. Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React
- **Backend (Python FastAPI)**: FastAPI, Uvicorn, Pydantic v2, HTTPX (SSE streaming & upload proxy)
- **Agent SDK Bridge**: TypeScript microservice using the official fal Agent SDK (`@fal-ai/client@1.11.0-alpha.4`)
- **AI Studio Unified Preview**: Express + Vite (`server.ts`) for environments without Python `pip`/`uvicorn`

---

## 4. Version 1 – What Is Built Now

Version 1 delivers a complete conversational image creation workflow across both the **Python FastAPI + `fal-agent`** multi-service architecture and the unified preview server:

1. **Python FastAPI Backend (`backend/`)**:
   - `GET /api/health` — Checks FastAPI and `fal-agent` availability plus `FAL_KEY` status
   - `POST /api/agent/chat` — Validates prompt/preferences with Pydantic and streams SSE snapshots from `fal-agent`
   - `POST /api/agent/answer` — Submits clarification/approval answers and streams continuation
   - `POST /api/agent/cancel` — Cancels in-flight agent runs
   - `POST /api/agent/upload` — Validates MIME type, magic bytes, and 10 MB size limit before forwarding to `fal.storage.upload()`
   - `GET /api/agent/download` — SSRF-protected download proxy with `Content-Disposition: attachment`
   - Async sliding-window per-IP rate limiter (`30 req/min`) and strict CORS allowlist
2. **TypeScript `fal-agent` Service (`fal-agent/`)**:
   - Wraps `@fal-ai/client` (`agent.stream`, `agent.responses.answer`, `agent.responses.stream`, `agent.responses.cancel`, `storage.upload`) over local HTTP/SSE
3. **Dark-Theme Creative Studio UI (`src/`)**:
   - Collapsible sidebar with New Chat, recent conversations, and Settings
   - Welcome screen with clickable example prompts and server configuration status
   - Auto-resizing bottom prompt composer (`Enter` to send, `Shift + Enter` for newline, disabled send for empty prompts, Stop button during generation)
   - Friendly error states with retry support for missing/invalid `FAL_KEY`, insufficient fal credits, rate limits, network failures, and invalid uploads

---

## 5. Version 2 – Future Improvements

Planned capabilities for future releases (not implemented in Version 1):

- Video generation and timeline previews
- Video uploads and frame-guided video editing
- Advanced region-based image editing (inpainting/outpainting masks)
- Explicit multi-model selection across image and video families
- User authentication and multi-user workspaces
- Cloud-based conversation and asset persistence (PostgreSQL / object storage)
- Saved creative skills and reusable prompt presets
- Audio, music, and 3D asset generation

---

## 6. Project Architecture

```text
.
├── backend/                           # Python FastAPI API gateway
│   ├── requirements.txt
│   ├── run.py                         # Uvicorn entrypoint (port 8000)
│   └── app/
│       ├── main.py                    # FastAPI app, CORS, security headers, error handlers
│       ├── config.py                  # Environment settings
│       ├── schemas.py                 # Pydantic v2 request/response models
│       ├── middleware/
│       │   └── rate_limiter.py        # Async per-IP sliding-window rate limiter
│       ├── routes/
│       │   └── agent.py               # /api/health and /api/agent/* endpoints
│       ├── services/
│       │   └── fal_agent_client.py    # Async httpx client + SSE stream bridge to fal-agent
│       └── utils/
│           ├── image_validation.py    # MIME type, size, and magic-byte verification
│           └── ssrf_guard.py          # HTTPS + fal CDN/storage allowlist for downloads
├── fal-agent/                         # TypeScript microservice wrapping official fal Agent SDK
│   ├── package.json
│   ├── tsconfig.json
│   └── src/index.ts                   # @fal-ai/client Agent SDK SSE & storage service (port 4001)
├── src/                               # React + TypeScript + Tailwind frontend
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── types/chat.ts
│   ├── services/api.ts
│   ├── hooks/useConversations.ts
│   └── components/
├── server.ts                          # Unified Node.js + Vite preview server (AI Studio runtime)
├── .env.example
└── package.json
```

---

## 7. Installation Instructions

### Option A: Python FastAPI + TypeScript `fal-agent` + React Frontend (Recommended Local Setup)

1. **Install frontend dependencies**:
   ```bash
   npm install
   ```
2. **Install `fal-agent` SDK service dependencies**:
   ```bash
   cd fal-agent && npm install && cd ..
   ```
3. **Install Python FastAPI backend dependencies**:
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   cd ..
   ```
4. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Create a fal API key with the **`AGENT`** permission preset at [fal.ai/dashboard/keys](https://fal.ai/dashboard/keys) and set `FAL_KEY` in `.env`.

---

## 8. Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FAL_KEY` | Yes (for live generation) | — | fal.ai API key created with the `AGENT` permission preset. Kept strictly on the server. |
| `FASTAPI_PORT` | No | `8000` | Port for the Python FastAPI backend (`backend/run.py`). |
| `FAL_AGENT_PORT` | No | `4001` | Port for the TypeScript `fal-agent` SDK service. |
| `FAL_AGENT_URL` | No | `http://127.0.0.1:4001` | Internal URL FastAPI uses to reach `fal-agent`. |
| `ALLOWED_ORIGINS` | No | `http://localhost:3000,http://localhost:5173` | Comma-separated CORS origins allowed by FastAPI. |
| `VITE_API_TARGET` | No | — | Set to `http://127.0.0.1:8000` when running standalone Vite dev against FastAPI. |
| `PORT` | No | `3000` | Port for the unified preview server (`server.ts`). |

---

## 9. How to Run Frontend and Backend

### Running with Python FastAPI + `fal-agent` + Vite

Open three terminals from the project root:

1. **Terminal 1 — Start TypeScript `fal-agent` SDK service** (port `4001`):
   ```bash
   cd fal-agent && npm run dev
   ```
2. **Terminal 2 — Start Python FastAPI backend** (port `8000`):
   ```bash
   cd backend && source .venv/bin/activate && python run.py
   ```
3. **Terminal 3 — Start React + Vite frontend** (port `3000`, proxied to FastAPI):
   ```bash
   VITE_API_TARGET=http://127.0.0.1:8000 npx vite --port=3000
   ```

### Unified AI Studio Preview Mode
```bash
npm run dev
```

---

## 10. How the fal Agent SDK Is Integrated

1. **Client Initialization** (`server/src/services/falAgentService.ts`):
   The server creates a fal client using `createFalClient({ credentials: env.falKey })`, never exposing `FAL_KEY` to the browser.
2. **Streaming Conversations** (`client.agent.stream`):
   New prompts call `client.agent.stream({ input, conversation, fal: { on_ambiguity: "ask", generation_settings_overrides } })`. Each yielded `AgentResponseView` snapshot is normalized and forwarded over SSE (`event: snapshot`) to the React UI.
3. **Multi-Turn Memory**:
   `snapshot.fal.conversation_id` is stored alongside the local conversation so follow-up prompts automatically pass `conversation: falConversationId` to continue context with the agent.
4. **Clarifications & Approvals** (`client.agent.responses.answer` + `client.agent.responses.stream`):
   When `response.pending_inputs` contains clarification questions or plan approval requests, the UI renders interactive choices. Submitting an answer invokes `agent.responses.answer()` and resumes streaming via `agent.responses.stream()`.
5. **Reference Images** (`client.storage.upload`):
   Uploaded images are validated on the server and uploaded via `client.storage.upload(blob)`. The resulting URL is passed to the agent as `{ type: "input_image", image_url }`.

---

## 11. Known Limitations (Version 1)

- **Browser-Local History**: Conversations and settings are stored in `localStorage` on the user's browser; clearing browser storage removes local history, and conversations do not sync across devices.
- **Requires `AGENT` Preset Key**: Standard fal inference keys without the `AGENT` permission preset will fail authentication with `401/403`.
- **Single-User Session**: Version 1 does not include user accounts or server-side multi-tenant database storage.
- **Image Modality Focus**: While the underlying fal Agent supports additional modalities, Version 1's UI is tuned specifically for image creation and reference-image workflows.
