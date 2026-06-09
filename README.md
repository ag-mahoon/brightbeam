# Brightbeam Call Summary Tool

An AI-powered call summarisation tool for Brightbeam Insurance. Processes call transcripts and generates structured summaries with sentiment analysis, topic extraction, and a reporting dashboard.

---

## Architecture

```
brightbeam-test/
├── backend/          Fastify + Node.js API (port 3000)
├── frontend/         React + TypeScript + Vite (port 5173)
└── bb-hiring-call-summary/
    └── examples/     20 labelled training examples (good/okay/bad)
```

### Backend stack
| Layer | Technology |
|---|---|
| HTTP server | Fastify 4 (TypeScript) |
| LLM | Claude `claude-sonnet-4.5` via OpenRouter (function-calling for structured output) |
| Embeddings | `@xenova/transformers` — Xenova/all-MiniLM-L6-v2 (384-dim, runs locally) |
| Database | SQLite via `better-sqlite3` + `sqlite-vec` for vector KNN search |
| Validation | Custom rule-based validator (1500-char limit, required sections, empty conditional sections) |

### Frontend stack
| Layer | Technology |
|---|---|
| Framework | React 18 + TypeScript |
| Build | Vite 6 |
| Routing | React Router v6 |
| API calls | Direct to `http://localhost:3000` (configured via `VITE_API_BASE_URL`) |

---

## Quick Start

### Prerequisites
- Node.js 18+
- An OpenRouter API key (`sk-or-v1-...`)

### 1. Install backend dependencies

```bash
cd backend
npm install
cp .env.example .env
# Fill in OPENROUTER_API_KEY and generate an API_KEY (command is in the file)
```

`backend/.env` values:

```env
OPENROUTER_API_KEY=sk-or-v1-your-key-here
API_KEY=bb_sk_your-generated-key-here
LLM_MODEL=anthropic/claude-sonnet-4.5
LLM_TIMEOUT_MS=60000
PORT=3000
DB_PATH=./data/brightbeam.db
EXAMPLES_DIR=../bb-hiring-call-summary/examples
APP_URL=http://localhost:5173
CORS_ORIGIN=http://localhost:5173
RATE_LIMIT_GLOBAL_MAX=120
RATE_LIMIT_SUMMARISE_MAX=20
NODE_ENV=development
```

### 2. Seed the database with training examples

```bash
cd backend
npm run seed
```

This loads all 20 labelled examples from `bb-hiring-call-summary/examples/` into SQLite and generates local embeddings for each (first run downloads ~20 MB model).

### 3. Start the backend

```bash
cd backend
npm run dev
# Listening on http://localhost:3000
```

### 4. Install frontend dependencies and start

```bash
cd frontend
npm install
cp .env.example .env
# Set VITE_API_KEY to match the API_KEY you set in backend/.env
npm run dev
# Open http://localhost:5173
```

---

## Authentication

All API endpoints (except `/health`) require an `x-api-key` header.

```
x-api-key: bb_sk_your-generated-key-here
```

Requests without a valid key receive a `401` response:

```json
{ "error": "Invalid or missing API key." }
```

The key is configured via the `API_KEY` environment variable on the backend. If `API_KEY` is not set, authentication is disabled (development convenience only — always set it in production).

### Example request

```bash
curl -X POST http://localhost:3000/api/summarise \
  -H "Content-Type: application/json" \
  -H "x-api-key: bb_sk_your-generated-key-here" \
  -d '{"transcript": "Direction:\tInbound\n..."}'
```

---

## Features

### Upload & Summarise
- Drag-and-drop `.txt` transcript file **or** paste transcript text
- Few-shot prompting: top 5 semantically similar training examples are selected per request
- One automatic retry if the first summary exceeds 1,500 characters
- Structured output enforced via OpenRouter function-calling (`submit_summary` function)

### Summary Display
- Character count bar (green → amber → red as limit approaches)
- Sentiment, caller type, call direction, and topic badges
- Inline validation warnings (missing sections, empty conditional sections)
- Feedback form: rate quality (Good / Okay / Needs Work / Bad) and optionally promote to training examples
- Stable URL per summary (`/summary/:id`) — survives page refresh

### Dashboard
- KPI cards: total calls, within-limit %, average length, needs-review count
- Sentiment breakdown, caller type breakdown, direction breakdown (CSS bar charts)
- Top 20 topics extracted by the LLM
- Volume-by-day trend chart
- Semantic search: find past calls by meaning/description using embedding similarity

---

## API Reference

All endpoints except `/health` require `x-api-key` header (see [Authentication](#authentication)).

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check (no auth required) |
| `POST` | `/api/summarise` | Summarise a transcript (`{ transcript: string }`) |
| `GET` | `/api/summaries` | List stored summaries (`?limit=20&offset=0`) |
| `GET` | `/api/summaries/:id` | Get a single summary |
| `PATCH` | `/api/summaries/:id/feedback` | Rate quality, optionally promote to example |
| `GET` | `/api/examples` | List all training examples |
| `POST` | `/api/examples` | Add a new training example |
| `PATCH` | `/api/examples/:id` | Update example quality/feedback |
| `DELETE` | `/api/examples/:id` | Delete a training example |
| `GET` | `/api/reports/stats?period=7d\|30d\|all` | Dashboard statistics |
| `POST` | `/api/reports/search` | Semantic search (`{ query, limit }`) |

### POST /api/summarise

**Request:**
```http
POST /api/summarise
Content-Type: application/json
x-api-key: bb_sk_...

{ "transcript": "raw transcript text..." }
```

**Response:**
```json
{
  "summary": {
    "id": "uuid",
    "summary": "Caller: ...\n\nSubject:\n...",
    "sentiment": "positive",
    "topics": ["vehicle damage", "liability"],
    "caller_type": "policyholder",
    "caller_name": "Mrs Jane Doe",
    "call_direction": "inbound",
    "char_count": 842,
    "quality": "unreviewed",
    "created_at": "2024-01-15T09:30:00Z"
  },
  "validation": {
    "valid": true,
    "char_count": 842,
    "issues": []
  }
}
```

---

## Running Tests

### Unit tests

```bash
cd backend
npm test
```

Covers: `transcriptParser`, `validator`, `promptBuilder`, and `llm` service (with mocked OpenAI SDK).

### Smoke tests

Require the backend to be running (`npm run dev`) and a live OpenRouter key.

```bash
cd backend

# Checks OpenRouter connectivity + full summarise endpoint
npx tsx smoke-test.ts

# Quality checks using bad example transcripts — verifies the LLM avoids known pitfalls
npx tsx smoke-test-quality.ts
```

---

## Production Build

### Backend

```bash
cd backend
npm run build   # compiles TypeScript to dist/
npm start       # runs dist/server.js
```

### Frontend

```bash
cd frontend
npm run build   # outputs static files to dist/
```

Serve the `frontend/dist/` directory from any static host (nginx, Vercel, S3+CloudFront, etc.). Set `VITE_API_BASE_URL` to your production backend URL before building.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `OPENROUTER_API_KEY` | Yes | — | OpenRouter API key (`sk-or-v1-...`) |
| `API_KEY` | Yes | — | API key clients must send as `x-api-key` header |
| `LLM_MODEL` | No | `anthropic/claude-sonnet-4.5` | OpenRouter model ID |
| `LLM_TIMEOUT_MS` | No | `60000` | LLM request timeout in milliseconds |
| `PORT` | No | `3000` | Backend port |
| `DB_PATH` | No | `./data/brightbeam.db` | SQLite database path |
| `EXAMPLES_DIR` | No | `../bb-hiring-call-summary/examples` | Path to training examples |
| `APP_URL` | No | `http://localhost:5173` | Frontend URL (sent as `HTTP-Referer` to OpenRouter) |
| `CORS_ORIGIN` | No | *(allow all)* | Allowed CORS origin — set to your frontend URL in production |
| `TRANSCRIPT_MAX_BYTES` | No | `524288` | Max request body size in bytes (default 512 KB) |
| `RATE_LIMIT_GLOBAL_MAX` | No | `120` | Max requests per minute (all endpoints) |
| `RATE_LIMIT_SUMMARISE_MAX` | No | `20` | Max requests per minute for `/api/summarise` |
| `NODE_ENV` | No | `development` | Node environment |

### Frontend (`frontend/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_BASE_URL` | No | *(empty = same origin)* | Backend base URL |
| `VITE_API_KEY` | No | *(empty = no auth header)* | API key sent as `x-api-key` on every request |

---

## Design Decisions

**Why SQLite + sqlite-vec instead of Postgres?**
The 384-dimension vectors from `all-MiniLM-L6-v2` are small enough for SQLite. `sqlite-vec` adds native KNN search via virtual tables. The system degrades gracefully to in-memory cosine similarity if `sqlite-vec` is not available.

**Why local embeddings?**
`@xenova/transformers` runs the model entirely in Node.js — no additional API key, no external call, and consistent latency. The model (~20 MB) is cached after first download.

**Why function-calling for LLM output?**
OpenRouter's function-calling (OpenAI-compatible) with `tool_choice` forces the model to always return a JSON object matching a defined schema. This eliminates free-text parsing and guarantees `sentiment`, `topics`, `caller_type`, and `caller_name` fields are always present and correctly typed.

**Why few-shot examples via embedding similarity?**
Selecting the top-5 most semantically similar training examples (by cosine similarity on the transcript embedding) gives the LLM relevant context for the current call type, improving output quality compared to random or fixed examples.
