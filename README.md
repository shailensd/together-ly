# Togetherly Squads

Small, invite-only teams with a goal and a deadline. A squad has chat and video calls, and any member can click **Add to context** on a message to build a shared, attributed record of what the team decided. Teammates' AI tools (Claude Code, Cursor, ...) read that record through a **read-only MCP server**, so everyone's AI works from the same source of truth.

## ✨ Features

- **Squads** - 2 to 6 people, a goal, a deadline with a live countdown, invite code, owner approval for joins. Non-members cannot see a squad at all.
- **Chat and video calls** - Stream Chat and Stream Video. Only the backend creates squad channels.
- **Add to context** - Turn any chat message into an attributed entry (decision, spec, blocker, note). The server reads the text from Stream itself, so quotes cannot be forged; entries are never hand-edited.
- **Context panel** - Filter, re-tag, supersede or restore entries, refresh one from its source message, and export everything as Markdown.
- **AI summary** - Generate a structured summary (decisions, requirements, API contracts, open questions, conflicts) with a language model. It is only a proposal: a member reviews it and accepts or rejects it, and every line names its source entries.
- **Connect AI tools** - Personal access tokens (stored hashed, shown once, revocable) let your own AI tools read your squads' context over MCP. See [docs/connect-ai-tools.md](docs/connect-ai-tools.md).
- **Safety defaults** - Secret scanning before anything is stored, rate limits, a closed squad is read-only, and everything read from the context is labelled as untrusted data for AI tools.
- **Task board** - Members add, assign and move tasks; AI tools read the board over MCP.
- **Deadlines** - A squad closes at its deadline (or when the owner closes it) and becomes read-only, chat included. The owner can extend the deadline, which also reopens a squad that closed because time ran out. A reminder is posted in the chat before the end, and a 15-minute job closes expired squads on time.
- **Error tracking and background jobs** - Sentry and Inngest (the reminder job runs every 15 minutes).

Design decisions and the phase plan live in [docs/togetherly-migration-spec.md](docs/togetherly-migration-spec.md).

## 🧭 Status

Built: squads and approval, chat and calls, Add to context, context quality tools, tokens and the MCP server, AI summaries, the terminal-style UI.
Also built: task board, closing at the deadline (or by the owner), and a deadline reminder in the chat.

## 🏗️ Tech Stack

### Frontend
- **React 19**, **Vite 7**, **React Router 7**
- **Tailwind CSS 4** (design tokens in `src/index.css`)
- **TanStack Query** for server state
- **Stream Chat React** and **Stream Video React SDK**
- **Clerk React** for sign-in
- **Axios**, **Lucide React**, **Sentry**

### Backend
- **Node.js and Express 5**, **MongoDB and Mongoose 9**
- **Zod 4** request validation
- **Clerk Express** auth, **Stream Chat** server SDK
- **@modelcontextprotocol/sdk** for the read-only MCP server (`/mcp`)
- **OpenRouter** (plain HTTPS, no SDK) for AI summaries
- **Inngest** background jobs, **Sentry** monitoring, **helmet** and **express-rate-limit**
- **Vitest, Supertest and mongodb-memory-server** for tests

## 📋 Prerequisites

- Node.js 18+ and npm
- MongoDB database (local or Atlas)
- Stream account (for chat and video)
- Clerk account (for authentication)
- Sentry account (optional, for error tracking)
- Inngest account (optional, for background jobs)
- OpenRouter API key (optional, only for AI summaries)

## 🚀 Getting Started

### 1. Clone the Repository

```bash
git clone <repository-url>
cd Togetherly
```

### 2. Backend Setup

```bash
cd backend
npm install
```

Create a `.env` file in the `backend` directory:

```env
# Server
PORT=5001
NODE_ENV=development

# Frontend origin allowed by CORS
CLIENT_URL=http://localhost:5173

# Optional: LLM access through OpenRouter (context structuring). Backend only, never in the frontend.
# Get a key at https://openrouter.ai/keys. Check it with: npm run llm:check
# OPENROUTER_API_KEY=sk-or-...
# OPENROUTER_MODEL=meta/muse-ember-1.1:free   (default; a free model, see its data policy on openrouter.ai)
# LLM_TIMEOUT_MS=25000
# SUMMARY_DAILY_LIMIT=10          # AI summaries per squad per 24h
# SUMMARY_MAX_INPUT_CHARS=30000  # context sent to the model per summary

# Optional: requests per minute per IP (defaults shown)
# API_RATE_LIMIT=120
# MCP_RATE_LIMIT=60

# MongoDB (use one of the following)
# For local MongoDB:
MONGODB_URI=mongodb://localhost:27017/togetherly
# For MongoDB Atlas, use your connection string from Atlas dashboard:
# MONGODB_URI=mongodb+srv://<YOUR_USERNAME>:<YOUR_PASSWORD>@<YOUR_CLUSTER>.mongodb.net/togetherly

# Clerk
CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
CLERK_SECRET_KEY=your_clerk_secret_key

# Stream
STREAM_API_KEY=your_stream_api_key
STREAM_API_SECRET=your_stream_api_secret

# Sentry (optional)
SENTRY_DSN=your_sentry_dsn

# Inngest (optional)
INNGEST_EVENT_KEY=your_inngest_event_key
INNGEST_SIGNING_KEY=your_inngest_signing_key
```

### 3. Frontend Setup

```bash
cd ../frontend
npm install
```

Create a `.env` file in the `frontend` directory:

```env
# API (must end with /api)
VITE_API_BASE_URL=http://localhost:5001/api

# Clerk
VITE_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key

# Stream
VITE_STREAM_API_KEY=your_stream_api_key

# Sentry (optional)
VITE_SENTRY_DSN=your_sentry_dsn
```

### 4. Run the Application

**Terminal 1 - Backend:**
```bash
cd backend
npm run dev
```

**Terminal 2 - Frontend:**
```bash
cd frontend
npm run dev
```

The application will be available at:
- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5001`

## 📦 Project Structure

```
Togetherly/
├── .github/workflows/ci.yml       # backend tests, frontend lint + build
├── docs/
│   ├── togetherly-migration-spec.md   # source of truth: decisions and phases
│   └── connect-ai-tools.md            # how to connect Claude Code / Cursor
├── backend/
│   ├── src/
│   │   ├── server.js, app.js      # entry point, middleware, routes
│   │   ├── config/                # env, db, stream, inngest
│   │   ├── controllers/           # chat, squad, context, summary, token
│   │   ├── routes/                # chat, squad, token, mcp
│   │   ├── services/              # context rules, llm client, summary logic
│   │   ├── models/                # user, squad, membership, contextEntry,
│   │   │                          # contextSummary, apiToken
│   │   ├── mcp/server.js          # read-only MCP tools
│   │   ├── middlewares/           # auth, squad membership / owner checks
│   │   └── validators/            # Zod schemas
│   ├── scripts/llm-check.mjs      # checks your OpenRouter key and model
│   ├── tests/                     # Vitest + Supertest, real in-memory MongoDB
│   ├── instrument.mjs             # Sentry instrumentation
│   └── vercel.json
│
└── frontend/
    ├── src/
    │   ├── pages/                 # AuthPage, HomePage, CallPage
    │   ├── components/            # SquadPanel, ContextPanel, SummaryPanel,
    │   │                          # AddToContextModal, AccessTokensModal,
    │   │                          # CreateSquadModal, JoinSquadModal, ...
    │   ├── hooks/useStreamChat.js
    │   └── styles/                # stream-chat-theme.css and friends
    ├── lib/                       # api.js (API client), axios.js
    ├── providers/                 # AuthProvider
    └── vercel.json
```

## 🌐 Deployment

### Deploy to Vercel

Both frontend and backend are configured for Vercel deployment.

**Backend:**
```bash
cd backend
vercel
```

**Frontend:**
```bash
cd frontend
vercel
```

Make sure to add all environment variables in the Vercel dashboard for each project.

### Environment Variables for Production

Update your frontend `.env` to point to your production backend:
```env
VITE_API_BASE_URL=https://your-backend.vercel.app/api
```

## 🔑 API Endpoints

All `/api` routes require sign-in and are rate limited. A squad you are not an active member of returns 404, the same as one that does not exist.

| Area | Endpoints |
| --- | --- |
| Chat | `GET /api/chat/token` |
| Squads | `POST /api/squads`, `GET /api/squads`, `POST /api/squads/join`, `GET /api/squads/:id`, `GET /api/squads/:id/members`, `POST /api/squads/:id/members/:userId/approve` (owner), `POST /api/squads/:id/extend` (owner), `POST /api/squads/:id/archive` and `/unarchive` (owner, closed squads), `DELETE /api/squads/:id` (owner, closed or archived squads, permanent), `POST /api/squads/:id/close` (owner, final), `DELETE /api/squads/:id/members/:userId` |
| Context | `POST` and `GET /api/squads/:id/context`, export as Markdown, `PATCH` an entry's tag, supersede, restore, refresh from source, `DELETE` |
| AI summary | `GET /api/squads/:id/summary`, `POST /api/squads/:id/summary/generate`, `POST .../summary/:summaryId/accept` and `/reject` |
| Tasks | `GET` and `POST /api/squads/:id/tasks`, `PATCH` and `DELETE /api/squads/:id/tasks/:taskId` |
| Access tokens | `POST`, `GET /api/tokens`, `DELETE /api/tokens/:id` |
| MCP | `POST /mcp` with `Authorization: Bearer tgl_...`. Tools: `list_squads`, `get_squad_info`, `get_team_context`, `get_structured_summary`, `get_tasks` (all read-only) |

Routes are defined in `backend/src/routes/`.

## 🛠️ Development

### Backend Development
```bash
cd backend
npm run dev  # Runs with nodemon for auto-reload
```

### Frontend Development
```bash
cd frontend
npm run dev  # Runs Vite dev server with HMR
```

### Tests
```bash
cd backend
npm test            # uses an in-memory MongoDB; Stream and the LLM are mocked
npm run llm:check   # optional: verifies your OpenRouter key and model (prints no key)
```

### Linting
```bash
cd frontend
npm run lint
```

### Build for Production
```bash
cd frontend
npm run build
npm run preview  # Preview production build
```

## 📝 License

This project is licensed under the ISC License.

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!


