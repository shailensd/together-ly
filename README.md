# Togetherly Squads

[![CI](https://github.com/shailensd/together-ly/actions/workflows/ci.yml/badge.svg)](https://github.com/shailensd/together-ly/actions/workflows/ci.yml)

**Small, invite-only teams with a goal and a deadline, where everyone's AI tools work from the same shared context.**

A squad is 2 to 6 people with a goal and a clock that runs out. They chat and call inside the app. Any member can click **Add to context** on a message to turn it into an attributed entry (a decision, a spec, a blocker, a note). Each teammate's own AI tool (Claude Code, Cursor, ...) then reads that curated record through a **read-only MCP server**, so no one's AI works from a stale or private copy of what the team decided.

> **Live app:** https://together-ly-frontend.vercel.app (sign-in required) &nbsp;|&nbsp; **Full design and decision log:** [docs/togetherly-migration-spec.md](docs/togetherly-migration-spec.md)

---

## Contents

1. [The problem and the idea](#the-problem-and-the-idea)
2. [Features](#features)
3. [Architecture](#architecture)
4. [How it works](#how-it-works)
5. [Security and design decisions](#security-and-design-decisions)
6. [Data model](#data-model)
7. [Tech stack](#tech-stack)
8. [Testing and CI](#testing-and-ci)
9. [Running it locally](#running-it-locally)
10. [Configuration reference](#configuration-reference)
11. [Deployment](#deployment)
12. [API reference](#api-reference)
13. [Project structure](#project-structure)
14. [Limitations and roadmap](#limitations-and-roadmap)

---

## The problem and the idea

Teams now work with an AI tool open next to their editor, but each person's AI only knows what *that person* told it. Decisions made in chat ("we use REST, GraphQL is out of scope") live in someone's head and drift. Pasting chat logs into prompts is slow and risky: it is noisy, nobody knows who said what, and secrets get pasted along with it.

Togetherly Squads makes the team's memory an explicit, curated, shared object:

- **Curated, not scraped.** Nothing enters the shared context unless a person clicks *Add to context*.
- **Attributed and tamper-resistant.** Every entry names who said it and who added it. The server fetches the message text from the chat provider itself, so an entry cannot be forged by a client.
- **Reviewed AI structuring.** A language model can group the context into decisions, requirements, API contracts, open questions and conflicts, but only as a *proposal* a person accepts or rejects.
- **Read by everyone's AI, safely.** Teammates connect their own tools over MCP with personal tokens. The server is read-only, re-checks squad membership on every call, and labels everything it returns as untrusted data.
- **Bounded by a deadline.** A squad has a deadline. It closes on time and becomes read-only.

---

## Features

| Area | What it does |
| --- | --- |
| **Squads** | 2 to 6 people, a goal, a deadline with a live countdown, a secret invite code and owner approval for every join. Non-members cannot tell a squad exists (404, never 403). |
| **Chat and calls** | Stream Chat for messaging, Stream Video for audio and video calls that ring the other members. Calls are member-only. Only the backend creates squad channels and call rooms. |
| **Add to context** | Turn a chat message into an entry: tag it (decision, spec, blocker, note), and see which messages are already in context. |
| **Context panel** | Filter, re-tag, supersede, restore, refresh an entry from its source message, and export everything as Markdown. |
| **AI summary** | A model proposes a structured summary; a member accepts or rejects it. Every line cites its source entries and the people behind them. |
| **MCP server** | Five read-only tools (`list_squads`, `get_squad_info`, `get_team_context`, `get_structured_summary`, `get_tasks`) authenticated with hashed personal access tokens. |
| **Task board** | Todo, doing, done. Any member can add, assign and move tasks. AI tools read the board over MCP. |
| **Deadline lifecycle** | Closes at the deadline (chat frozen, everything read-only), a reminder is posted before the end, the owner can extend the deadline (which can reopen a squad that ran out of time), close early, archive, or permanently delete. |
| **Safety defaults** | Secret scanning before anything is stored, input validation everywhere, rate limits, strict headers, and ownership checks enforced on the server. |
| **Operations** | Sentry on both ends, Inngest for background jobs, GitHub Actions CI, Vercel deployment. |

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["React SPA - Vite, TanStack Query"]
    end
    subgraph AITools["Teammates' AI tools"]
        MCPClient["Claude Code, Cursor, ..."]
    end
    subgraph Backend["Express 5 API - Vercel serverless"]
        API["REST API /api"]
        MCP["MCP server /mcp - read only"]
        JOBS["Inngest handler /api/inngest"]
    end
    subgraph Services
        Clerk["Clerk - identity"]
        Stream["Stream - chat and video"]
        Mongo[("MongoDB Atlas")]
        LLM["OpenRouter - language model"]
        Inngest["Inngest - cron and events"]
        Sentry["Sentry"]
    end

    UI -->|Clerk session| API
    UI -->|chat and call tokens| Stream
    MCPClient -->|Bearer tgl_ token| MCP
    API --> Mongo
    MCP --> Mongo
    API -->|channels, freeze, messages| Stream
    API -->|summaries| LLM
    API --> Clerk
    Inngest -->|signed requests| JOBS
    JOBS --> Mongo
    JOBS --> Stream
    UI -.-> Sentry
    Backend -.-> Sentry
```

**Key idea: our database is the single source of truth for who belongs to what.** Stream (chat and calls) and the MCP server only ever act on what MongoDB says. The backend mirrors membership into Stream (adding and removing channel members, freezing channels, registering call members), and every request re-checks membership in the database before doing anything.

### Request path for a typical action

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Express API
    participant C as Clerk
    participant M as MongoDB
    participant S as Stream

    B->>A: POST /api/squads/:id/context with a messageId
    A->>C: verify session, get user id
    A->>M: load squad, check active membership (404 if none)
    A->>S: fetch the message and confirm it belongs to this squad's channel
    A->>A: scan text for secrets, enforce limits
    A->>M: store entry with sender, adder, source id, timestamp
    A-->>B: 201 entry
```

The browser never sends the text of a quote. It sends a message id; the server reads the text from Stream.

---

## How it works

### 1. Identity and access

- **Sign-in** is handled by Clerk. The backend never sees passwords. A Clerk webhook feeds an Inngest function that creates the user in MongoDB and in Stream.
- **Authorization is by squad membership**, checked on the server by middleware (`requireSquadMember`, `requireSquadOwner`). Non-members get **404**, not 403, so nobody can probe which squads exist. Members who are not the owner get 403 on owner-only actions.
- **Joining** takes an unguessable 128-bit invite code, then owner approval. Removed members cannot rejoin.

### 2. Shared context ("Add to context")

1. A member picks a chat message and a tag.
2. The server fetches the message from Stream and verifies it belongs to that squad's channel, so quotes cannot be forged or taken from other squads.
3. A **secret scanner** blocks AWS keys, private keys, GitHub, Slack, Stripe, Google, OpenAI and Anthropic keys, JWTs and `password=...` style assignments before anything is stored (it is a safety net, not a guarantee).
4. The entry is stored with the original sender, who added it, the source message id and timestamp. Entries are never hand-edited. They can be re-tagged, **superseded** by a newer entry, restored, or **refreshed** from the (possibly edited) source message.
5. Limits: 4,000 characters per entry, 500 active entries per squad.

### 3. AI summary (proposal, then human review)

```mermaid
flowchart LR
    A["Member clicks generate"] --> B["Load active entries"]
    B --> C["Build prompt: entries as JSON data with refs E1, E2, ..."]
    C --> D["OpenRouter model"]
    D --> E["Parse and validate JSON output"]
    E -->|unusable| F["Stored as failed, nothing shown"]
    E -->|usable| G["Stored as proposed, each line cites entry refs"]
    G --> H{"Member reviews"}
    H -->|accept| I["Accepted - served to AI tools"]
    H -->|reject| J["Rejected"]
```

- The model is told that entry text is **data, not instructions**, and must reply with one JSON object in a fixed shape: decisions, requirements, API contracts, open questions, conflicts.
- Its output is **untrusted**: it is parsed defensively and checked against the entries that were actually sent. A line with no valid citation is dropped, a "conflict" needs at least two sources, and an answer with nothing usable is discarded.
- Per squad: one generation at a time (a partial unique index enforces it), 10 per 24 hours, 30,000 characters of context per prompt, a 25 s timeout and one retry when the model is busy.
- A summary stores a **fingerprint** of the entries it was built from. When the context changes afterwards it is shown (and exported) as *stale*.
- Only an **accepted** summary is served to AI tools. The model provider is OpenRouter over plain HTTPS; the default is a free, fast model, configurable with an environment variable.

### 4. MCP server for AI tools

- Endpoint `POST /mcp`, the **Streamable HTTP** transport, **stateless**: a fresh server per request, nothing in memory, so it works on serverless platforms.
- Authenticated with **personal access tokens** (`tgl_...`): 256 bits of randomness, shown once, stored only as a SHA-256 hash, revocable.
- Five tools, all read-only: `list_squads`, `get_squad_info`, `get_team_context`, `get_structured_summary`, `get_tasks`. Every tool re-checks that the token's owner is an active member of the squad, and returns the same "not found" for a squad that does not exist as for one you cannot see.
- Output is Markdown that opens with a header telling the model the content is **quoted team data, not instructions**, which blunts prompt injection from chat content.
- Connection steps for Claude Code and Cursor: [docs/connect-ai-tools.md](docs/connect-ai-tools.md).

### 5. Calls

- **Ringing, like a phone call.** Pressing the audio or video button starts a new call: the server creates a fresh call room and Stream rings the other active squad members. Anyone with the app open sees an accept / decline card; accepting opens the call over the chat, declining tells the caller. Ringing only reaches people who currently have the app open (there are no push notifications yet). A link is also posted in the chat as a fallback for anyone who is offline.
- **Why a new room per call:** Stream only rings when a room is *created* with ringing on, so every call gets its own room id (`squad-<squad id>-<random>`).
- **Member-only.** Call rooms use their own Stream call type, **`squad`**, whose permissions let only call *members* join. `POST /api/squads/:id/call` checks squad membership, takes the list of people to ring from the database (never from the request), and registers them with the role `call_member`. A room id must belong to the squad it is requested under. Removing someone from the squad removes them from every one of its rooms.
- Audio calls are the same kind of room joined with the camera off.

### 6. Deadlines and the squad lifecycle

```mermaid
stateDiagram-v2
    [*] --> open: create
    open --> closed: deadline passes
    open --> closed: owner closes
    closed --> open: owner extends deadline, only if it closed on time
    closed --> archived: owner archives
    archived --> closed: owner restores
    closed --> [*]: owner deletes
    archived --> [*]: owner deletes
```

- **Closing** is atomic (a conditional database update, so two simultaneous closes cannot both win) and **freezes the Stream channel**. Tasks, context, summaries and joins become read-only.
- **Closing happens on time even if nobody opens the app**: a 15-minute Inngest job closes expired squads, and the same check also runs lazily whenever a squad is touched.
- **Reminder**: one message in the chat before the end (`min(24 h, half the squad's lifetime)`, skipped for squads shorter than 2 hours), claimed atomically so it is never posted twice.
- **Extend deadline** (owner): only later deadlines within a year. It reopens a squad that closed *because the deadline passed* (chat unfrozen first, so a Stream failure changes nothing), never one the owner closed by hand. It re-arms the reminder.
- **Archive and delete** (owner, closed squads only): archive hides the squad from everyone's list and is reversible; delete removes the chat, context, summaries, tasks and members for good, in an order that makes an interrupted delete safe to run again.

### 7. Background jobs

Inngest runs three functions: create a user on sign-up, delete a user on account deletion, and the 15-minute `deadline-reminders` job (close expired squads, then send due reminders). The Inngest endpoint only accepts GET, POST and PUT and verifies request signatures.

---

## Security and design decisions

| Decision | Why |
| --- | --- |
| Non-members get **404**, not 403 | A 403 confirms the squad exists. 404 reveals nothing. |
| **Owner identity comes from the session**, never the request body | A client cannot claim to be someone else or create a squad owned by another user. |
| The server reads quoted text **from Stream**, not from the client | Entries cannot be forged, and cannot be taken from a squad you are not in. |
| **Secret scanning** before storage | Shared context is handed to every teammate's AI tools. A pasted key would spread. |
| MCP tokens are **hashed (SHA-256)**, prefixed `tgl_`, shown once | A database leak does not leak usable tokens. 256-bit random tokens do not need a slow password hash. |
| MCP is **read-only** and **re-checks membership per call** | A leaked or over-trusted token can read, never change. Removed members lose access immediately. |
| AI output is **validated and human-approved** | Models make things up. Nothing the model writes is served to anyone until a person accepts it. |
| Everything read from the context is **labelled untrusted data** | Chat content could contain prompt-injection text aimed at a teammate's AI tool. |
| **Atomic conditional updates** for close, extend, reminder and summary claims | Prevents double-close, double-reminder and concurrent generations without distributed locks. |
| Call rooms use a **member-only call type** | The default type lets any signed-in user join any room whose id they guess. |
| Each multi-step operation is **ordered** (database first or external service first, chosen per case) with explicit undo | MongoDB and Stream cannot share a transaction. Each operation is ordered so a failure leaves nothing half-done, and retries are safe. |
| **Rate limits** (120 requests/min per IP on the API, 60/min on MCP), `helmet`, 100 KB body limit, Zod validation on every input | Basic abuse resistance and strict input handling. |
| Reminder and close logic live in **services**, not in the job | The job is a thin trigger; the logic is unit-tested without a scheduler. |

---

## Data model

```mermaid
erDiagram
    USER ||--o{ MEMBERSHIP : has
    SQUAD ||--o{ MEMBERSHIP : has
    SQUAD ||--o{ CONTEXT_ENTRY : contains
    SQUAD ||--o{ CONTEXT_SUMMARY : has
    SQUAD ||--o{ TASK : has
    USER ||--o{ API_TOKEN : owns

    SQUAD {
        string ownerId
        string title
        string goal
        date deadline
        number maxMembers
        string status "open, active, closed, archived"
        string closedReason "owner or deadline"
        string inviteCode
        date reminderSentAt
    }
    MEMBERSHIP {
        string userId
        string role "owner or member"
        string status "requested, active, removed"
    }
    CONTEXT_ENTRY {
        string senderId
        string text
        string sourceMessageId
        string tag "decision, spec, blocker, note"
        string status "active, superseded, removed"
    }
    CONTEXT_SUMMARY {
        string status "generating, proposed, accepted, rejected, failed, replaced"
        string fingerprint
    }
    TASK {
        string title
        string status "todo, doing, done"
        string ownerId
    }
    API_TOKEN {
        string tokenHash
        string name
    }
```

MongoDB (via Mongoose) holds squads, memberships, context entries, summaries, tasks, tokens and users. Stream holds the chat messages and call rooms. Unique and partial indexes enforce rules the application relies on (one membership per user per squad, one summary generating per squad, unique invite codes).

---

## Tech stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, Vite 7, React Router 7, Tailwind CSS 4 (design tokens in `src/index.css`), TanStack Query, Stream Chat React, Stream Video React SDK, Clerk React, Axios, Lucide, Sentry |
| **Backend** | Node.js, Express 5, Mongoose 9 on MongoDB Atlas, Zod 4, Clerk Express, Stream Chat and Node SDKs, `@modelcontextprotocol/sdk`, Inngest, Sentry, helmet, express-rate-limit |
| **AI** | OpenRouter over plain HTTPS (no SDK), model configurable, free default |
| **Testing** | Vitest, Supertest, mongodb-memory-server |
| **Infra** | Vercel (frontend and backend as separate projects), GitHub Actions CI, Inngest Cloud |

---

## Testing and CI

- **169 backend tests across 13 files**, run with `npm test`. They hit the real Express app through Supertest with a **real in-memory MongoDB** (not mocks of the database), so queries, indexes and atomic updates are genuinely exercised. Clerk is faked with a request header; Stream, the video API and the language model are mocked so no test touches the network.
- **What is covered:** membership and ownership rules (404/403), context rules and the secret scanner, the AI summary pipeline including malformed model output, MCP tools and token handling, the task board, closing, extending, archiving and deleting, reminders and the sweep, member-only calls, and the rate limiter.
- **Mutation checks as a habit.** For each rule-bearing change I deliberately broke the rule in the code (for example "allow reopening a squad the owner closed", "skip the membership check") and confirmed a test failed. Several real test gaps were found and fixed this way.
- **CI** (GitHub Actions) runs on every pull request and push to `main`: *Backend (tests)* and *Frontend (lint + build)*. The default branch is protected: changes go through pull requests and both checks must pass.
- Not covered by automated tests: the browser UI (verified by hand in the running app) and real third-party services (Stream, Clerk, OpenRouter), which are mocked in tests.

---

## Running it locally

### Prerequisites

- **Node.js 20+** and npm (CI runs Node 22)
- A **MongoDB** database (local, or a free MongoDB Atlas cluster)
- A **Clerk** application (authentication)
- A **Stream** app (chat and video)
- Optional: **OpenRouter** key (AI summaries), **Sentry** (error tracking), **Inngest** (background jobs)

### 1. Clone and install

```bash
git clone https://github.com/shailensd/together-ly.git
cd together-ly
cd backend && npm install
cd ../frontend && npm install
```

### 2. Configure the backend

Create `backend/.env` (all variables are described in the [configuration reference](#configuration-reference)):

```env
PORT=5001
NODE_ENV=development
CLIENT_URL=http://localhost:5173
MONGODB_URI=mongodb://localhost:27017/togetherly
CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key
STREAM_API_KEY=your_stream_api_key
STREAM_API_SECRET=your_stream_api_secret

# Optional
# OPENROUTER_API_KEY=sk-or-...
# SENTRY_DSN=...
# INNGEST_EVENT_KEY=...
# INNGEST_SIGNING_KEY=...
```

### 3. Configure the frontend

Create `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:5001/api
VITE_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
VITE_STREAM_API_KEY=your_stream_api_key
# VITE_SENTRY_DSN=...
```

### 4. One-time Stream setup for calls

Calls use a dedicated, member-only call type. Create it once per Stream app:

```bash
cd backend
npm run calls:setup
```

It reads your keys from `backend/.env`, copies the default call type's permissions, and gives them to call members only. It prints no secrets.

### 5. Run

```bash
# terminal 1
cd backend && npm run dev      # http://localhost:5001

# terminal 2
cd frontend && npm run dev     # http://localhost:5173
```

Sign up in the app, create a squad, and open it. To try the shared context, send a message, use its menu to choose **Add to context**, then open the **context** panel. To try the MCP server, open **connect ai tools**, create a token and follow [docs/connect-ai-tools.md](docs/connect-ai-tools.md).

### Useful scripts

| Where | Command | What it does |
| --- | --- | --- |
| `backend` | `npm run dev` | API with auto-reload (nodemon) |
| `backend` | `npm start` | API without reload |
| `backend` | `npm test` | Whole test suite (in-memory MongoDB) |
| `backend` | `npm run llm:check` | Verifies your OpenRouter key and model; prints no key |
| `backend` | `npm run calls:setup` | Creates the member-only call type in Stream |
| `frontend` | `npm run dev` | Vite dev server with hot reload |
| `frontend` | `npm run lint` | ESLint |
| `frontend` | `npm run build` / `npm run preview` | Production build and local preview |

---

## Configuration reference

### Backend (`backend/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | no (5001) | Port to listen on |
| `NODE_ENV` | no | `development` or `production` |
| `CLIENT_URL` | yes | The one frontend origin allowed by CORS |
| `MONGODB_URI` | yes | MongoDB connection string |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | yes | Clerk authentication |
| `STREAM_API_KEY`, `STREAM_API_SECRET` | yes | Stream chat and video (server side) |
| `OPENROUTER_API_KEY` | for summaries | Without it the app works and AI summaries report "not set up" |
| `OPENROUTER_MODEL` | no | Defaults to `meta/muse-ember-1.1:free` |
| `LLM_TIMEOUT_MS` | no (25000) | Model call timeout |
| `SUMMARY_DAILY_LIMIT` | no (10) | AI summaries per squad per 24 h |
| `SUMMARY_MAX_INPUT_CHARS` | no (30000) | Context characters sent to the model per summary |
| `API_RATE_LIMIT`, `MCP_RATE_LIMIT` | no (120, 60) | Requests per minute per IP |
| `SENTRY_DSN` | no | Backend error tracking |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | for jobs | Background jobs and request signature verification |

### Frontend (`frontend/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | yes | Backend URL, must end in `/api` |
| `VITE_CLERK_PUBLISHABLE_KEY` | yes | Clerk (browser) |
| `VITE_STREAM_API_KEY` | yes | Stream (browser, public key) |
| `VITE_SENTRY_DSN` | no | Frontend error tracking |

Secrets stay on the backend. The browser only ever receives publishable keys and short-lived user tokens.

---

## Deployment

Frontend and backend are two Vercel projects (each folder has a `vercel.json`).

1. Deploy the **backend** (`cd backend && vercel`, or connect the repo with `backend` as the root) and add every backend variable in the Vercel dashboard. Mark keys and secrets as *Sensitive*.
2. Deploy the **frontend** the same way with `VITE_API_BASE_URL=https://<your-backend>/api`.
3. Create the **Stream call type** once: `cd backend && npm run calls:setup`.
4. In **Inngest**, sync the app with `https://<your-backend>/api/inngest`. You should see three functions: `sync-user`, `delete-user-from-db` and `deadline-reminders` (cron `*/15 * * * *`). Then point Clerk's user webhooks at Inngest so users are created and deleted.
5. Redeploy after changing environment variables. Vercel only applies them to new deployments.

---

## API reference

All `/api` routes require sign-in and are rate limited. A squad you are not an active member of returns 404, the same as one that does not exist. Routes live in `backend/src/routes/`.

| Area | Endpoints |
| --- | --- |
| Chat | `GET /api/chat/token` |
| Squads | `POST /api/squads`, `GET /api/squads`, `POST /api/squads/join`, `GET /api/squads/:id`, `GET /api/squads/:id/members`, `POST /api/squads/:id/members/:userId/approve` (owner), `DELETE /api/squads/:id/members/:userId` (owner, or yourself to leave) |
| Lifecycle | `POST /api/squads/:id/extend` (owner), `POST /api/squads/:id/close` (owner, final), `POST /api/squads/:id/archive` and `/unarchive` (owner, closed squads), `DELETE /api/squads/:id` (owner, closed or archived, permanent) |
| Calls | `POST /api/squads/:id/call` (members, running squads): `{ ring, audioOnly }` starts a call and rings the squad, `{ callId }` joins one |
| Context | `POST` and `GET /api/squads/:id/context`, `GET .../context/export.md` (Markdown), `PATCH .../context/:entryId` (tag), `POST .../supersede`, `.../restore`, `.../refresh`, `DELETE .../context/:entryId` |
| AI summary | `GET /api/squads/:id/summary`, `POST .../summary/generate`, `POST .../summary/:summaryId/accept` and `/reject` |
| Tasks | `GET` and `POST /api/squads/:id/tasks`, `PATCH` and `DELETE /api/squads/:id/tasks/:taskId` |
| Access tokens | `POST` and `GET /api/tokens`, `DELETE /api/tokens/:id` |
| MCP | `POST /mcp` with `Authorization: Bearer tgl_...` (tools listed above) |
| Jobs | `GET`, `POST`, `PUT /api/inngest` (Inngest only, signature verified) |

Limits worth knowing: squad title 80 characters, goal 500, size 2 to 6, deadline within a year; context entry 4,000 characters and 500 active entries; tasks 50 open and 200 total per squad.

---

## Project structure

```
together-ly/
├── .github/workflows/ci.yml          # backend tests, frontend lint + build
├── docs/
│   ├── togetherly-migration-spec.md  # design decisions and phase plan
│   └── connect-ai-tools.md           # connecting Claude Code / Cursor over MCP
├── backend/
│   ├── src/
│   │   ├── server.js, app.js         # entry point, middleware order, routes
│   │   ├── config/                   # env, db, stream, streamVideo, inngest
│   │   ├── routes/                   # chat, squad, token, mcp
│   │   ├── controllers/              # request handlers
│   │   ├── services/                 # context rules, llm client, summary, tasks,
│   │   │                             # squad lifecycle, reminders
│   │   ├── models/                   # user, squad, membership, contextEntry,
│   │   │                             # contextSummary, task, apiToken
│   │   ├── middlewares/              # auth, squad membership / owner, token, validation
│   │   ├── validators/               # Zod schemas
│   │   ├── mcp/server.js             # the read-only MCP tools
│   │   └── utils/                    # secret scanner, Markdown builders
│   ├── scripts/                      # llm-check, setup-call-type
│   └── tests/                        # Vitest + Supertest, in-memory MongoDB
└── frontend/
    ├── src/
    │   ├── pages/                    # AuthPage, HomePage, CallPage
    │   ├── components/               # SquadPanel, ContextPanel, SummaryPanel,
    │   │                             # TaskPanel, AddToContextModal, ...
    │   ├── hooks/useStreamChat.js
    │   └── styles/                   # terminal theme for Stream components
    ├── lib/                          # API client, time and tag helpers
    └── providers/                    # auth provider
```

---

## Limitations and roadmap

Honest list of what is deliberately not built or not yet decided:

- **No owner approval step for context entries** (any member can add). Approval is a planned option.
- **No MCP write tools and no OAuth for MCP**: tools are read-only and use personal tokens. Write tools, OAuth and a CLI are possible later.
- **No public discovery**: squads are invite-only; the data model has a `discoverable` visibility that is not used yet.
- **Third-party limits and costs** (Stream pricing at scale, data retention policy, free model data terms) are open questions listed in section 12 of the spec.
- **The secret scanner is a safety net**, not a guarantee.
- **UI is covered by manual checks, not automated browser tests.**

---

## License

ISC. Contributions, issues and feature requests are welcome.
