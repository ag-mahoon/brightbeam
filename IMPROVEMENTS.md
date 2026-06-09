# Scaling Improvements

The codebase is already well-structured for scaling — the service/repository split means most of these changes involve swapping drivers or adding a layer, not rewriting logic.

---

## Priority Order

| Priority | Change | Why |
|---|---|---|
| 1 | Postgres + pgvector | Unlocks everything else |
| 2 | Async job queue | Removes the hanging-request problem |
| 3 | Embedder off main thread | Prevents event loop blocking |
| 4 | Containerise + load balancer | Horizontal scale |
| 5 | Auth (per-user JWT) | Needed before any real users |
| 6 | Observability | Needed to operate reliably |

---

## 1 — Postgres + pgvector

**Problem:** SQLite is single-writer. The moment you run two backend instances, you have write race conditions and split data.

**Change:**
- Replace `better-sqlite3` with `pg` (node-postgres) and a connection pool
- Replace `sqlite-vec` virtual tables with pgvector's `vector` column type — same KNN operator (`<->`) so query logic is unchanged
- Use a managed service (Supabase, Neon, Railway, RDS) to avoid self-hosting overhead — pgvector comes pre-installed on all of them

**Scope:** `db/client.ts` and the raw SQL in the repositories. The service layer and routes do not change.

---

## 2 — Async Job Queue

**Problem:** The LLM call takes 10–15 seconds and holds the HTTP connection open. At 10 concurrent users the connection pool saturates.

**Change:**
- `POST /api/summarise` returns `{ jobId }` immediately with a 202 Accepted
- A worker process picks the job, calls OpenRouter, writes the result to the database
- Frontend polls `GET /api/jobs/:id` or subscribes via SSE to receive the result when ready
- **pg-boss** is the natural fit — it runs entirely on Postgres (no Redis), so no extra infrastructure once Priority 1 is done

**Note:** This adds frontend complexity — the upload page needs a polling or streaming state instead of a simple await. Plan the UX before implementing.

---

## 3 — Embedder off Main Thread

**Problem:** `@xenova/transformers` inference runs synchronously on the Node.js main thread. Under load, while one request is embedding, all other requests — including health checks — are frozen.

**Change:**
- Move `embed()` into a Node `worker_threads` pool (2–4 workers)
- The main thread posts a message with the text, the worker returns the vector
- Self-contained change — nothing outside `services/embedder.ts` needs to change

**Note:** This is a quick win that improves the current single-server setup immediately, independent of Postgres or the job queue. Could be done earlier than its position in this list.

---

## 4 — Containerise + Load Balancer

**Problem:** A single server is a single point of failure and a vertical scaling ceiling.

**Change:**
- Write a `Dockerfile` for the backend (Fastify already binds to `0.0.0.0`, env vars are already the config mechanism, graceful shutdown is already wired — this is mostly a half-day job)
- Serve the frontend `dist/` from a CDN (Vercel, S3 + CloudFront, Netlify)
- Put the backend behind a load balancer (nginx, AWS ALB) to distribute traffic across instances

**Prerequisite:** Postgres (Priority 1) must be in place first — multiple instances sharing a SQLite file will corrupt data.

---

## 5 — Auth (Per-user JWT)

**Problem:** The current shared `x-api-key` gives no per-user identity. You cannot scope the dashboard to "my calls", audit who did what, or revoke access for one user without changing the key for everyone.

**Change:**
- Add a `POST /auth/login` endpoint that issues a signed JWT on valid credentials
- Replace the `x-api-key` hook with a JWT verification hook
- Store `user_id` on each summary row so the dashboard can filter by user
- Frontend stores the token in memory (not localStorage) and attaches it as `Authorization: Bearer <token>`

**Alternatives:** Auth0, Clerk, or Supabase Auth if you want to avoid building login/token management yourself.

---

## 6 — Observability

**Problem:** Without structured logs, metrics, and alerts, the first production incident is blind.

**Minimum viable setup:**
- **Structured JSON logs** — Fastify's `pino` logger already outputs JSON; add a log shipper (Datadog, Loki, CloudWatch) to collect them
- **Queue depth + LLM latency metrics** — track how long the job queue backs up and how long each OpenRouter call takes; alert if either spikes
- **Error rate alert** — alert if the 5xx rate exceeds a threshold over a 5-minute window
- **LLM cost tracking** — log token usage per request to the database; OpenRouter spend can spike silently without this

**Note:** The basics can be set up in an afternoon with Grafana Cloud's free tier. Recommended to add this alongside containerisation (Priority 4) rather than as a separate step.
