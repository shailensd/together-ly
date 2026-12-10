# Togetherly Squads: Shared-Context Collaboration for Teams

> The previous version of this spec (child-focused safe collaboration) is archived in `togetherly-kids-safe-spec.archived.md`. That direction is dropped.

## 1. Purpose

Migrate Togetherly from a general-purpose chat and video app into a collaboration platform for small, time-boxed teams (hackathons, study groups, game jams, side projects) where **chat becomes curated shared context for every teammate's local LLM**.

Product promise:

> Talk with your team, click "Add to context" on what matters, and every teammate's AI assistant works from the same up-to-date source of truth.

## 2. Product concept

### 2.1 Squads
A squad is a small team (3-6 people) with a goal and a deadline. It is not an endless channel.

Lifecycle: **Spark** (goal, deadline, roles, size) -> **Assemble** (join requests, owner approval) -> **Work** (chat, call, tasks, context) -> **Ship** (deadline passes or the owner closes it) -> **Closed** (read-only).

### 2.2 Shared context (the headline feature)
- Every chat message has an **Add to context** action.
- Adding creates a **context entry**: sender name, message text, original timestamp, who added it, link to the source message.
- The squad's context store is readable by every member's local LLM tooling.
- Later, an LLM API structures raw entries into Decisions, Requirements, API contracts, Open questions and Tasks, with conflicts flagged.

### 2.3 Non-goals
- Open public discovery or social feed
- Streaks, leaderboards, follower counts
- Automatically ingesting the whole chat into context (curation is the point)
- Replacing Git, issue trackers, or the local AI tools themselves

## 3. Personas and permissions

| Role | Can |
|---|---|
| Owner | Create/close squad, approve members, edit/remove any context entry, approve proposed entries (only if the optional approval setting is enabled), manage tokens policy |
| Member | Chat, call, manage own tasks, add to context, edit/supersede own entries, create personal access tokens |
| Applicant | Request to join, see public spark card only |

Non-members must never read squad chat, context, or tasks.

## 4. Core user journeys

1. **Create spark:** owner sets goal, deadline, size cap, roles needed.
2. **Join:** applicant requests, owner approves, membership is created and the user is added to the squad's Stream channel.
3. **Add to context:** member hovers a message, clicks Add to context, optionally picks a tag (decision, spec, blocker, note). Entry appears in the context panel for all members.
4. **Use in local LLM:** member connects the Togetherly MCP server to Claude Code, Cursor, or similar. The agent calls `get_team_context` and receives current entries.
5. **Maintain context:** members edit, tag, or mark an entry **superseded by** another.
6. **Structure (phase 4):** a scheduled or on-demand job produces a structured summary; a human reviews a diff and accepts or rejects it.
7. **Ship:** the deadline passing, or the owner closing the squad, makes it read-only.

## 5. Context system design

### 5.1 Context entry
- `squadId`, `senderId`, `senderName` (snapshot), `text`, `sourceMessageId`, `sourceTimestamp`
- `addedBy`, `addedAt`, `tag`, `status` (active, superseded, removed), `supersededBy`
- The client sends only the Stream `messageId` (and a tag). The server fetches the message from Stream and takes the text, sender and timestamp from there, and verifies the message belongs to the squad's channel, so quotes cannot be forged.
- Text is copied at add time. Later edits or deletion of the chat message do not silently change context; the entry can show "source edited".

### 5.2 Delivery to local LLMs
Primary: **remote MCP server** (streamable HTTP, stateless) exposing:
- `list_squads()` (the squads the token owner belongs to, with ids; added because agents need ids for the other tools)
- `get_team_context({ squadId, tag?, since?, limit? })`
- `get_squad_info({ squadId })` (goal, deadline, members, roles)
- Later: `get_structured_summary()`, `add_context_note()` (write, behind a flag)

Fallback: export as markdown (button in UI, and a `.togetherly/context.md` download) for tools without MCP.

Auth: per-user **personal access tokens** (random, shown once, stored hashed, revocable, scoped to squads the user belongs to). Clerk session tokens are not suitable for local agents.

### 5.3 Structuring (phase 4)
- Background job (Inngest) calls an LLM API with active entries and the previous summary.
- Output sections: Decisions, Requirements, API contracts, Open questions, Tasks, Conflicts.
- Every summary line cites source entry IDs. Raw entries are never deleted by structuring.
- Output is stored as a proposal; a member accepts it to publish as the squad's current summary.

### 5.4 Risks and mitigations
| Risk | Mitigation |
|---|---|
| Prompt injection via teammate messages reaching other people's agents | MCP output wraps entries as untrusted quoted data with a standing instruction header; entries go live immediately (trusted team), so safety relies on attribution, easy removal by any member or the owner, an optional per-squad approval setting (off by default), and no write tools by default |
| Secrets pasted into chat | Pattern scan (API keys, tokens, private keys) before add; warn and block |
| Stale or contradictory context | Edit, remove, supersede; conflict flags in structuring; timestamps in all output |
| Context too large for local windows | Tags, `since`, `limit`; structured summary as compact alternative |
| Token leakage | Hashed storage, revoke, last-used display, rate limits |

## 6. Tech stack review

### 6.1 Keep
| Tool | Decision | Reason |
|---|---|---|
| React 19, Vite, Tailwind 4, React Router 7, TanStack Query | Keep | Fine for this scope |
| Clerk | Keep | Auth works; handles users. Squads stay in our own DB (do not use Clerk Organizations; squads are ephemeral and need custom rules) |
| Stream Chat | Keep for MVP | Custom message actions make "Add to context" cheap. Context entries copy message text into our DB, so we are not locked in. Verify Stream plan limits and pricing before launch |
| Stream Video | Keep, optional | Already integrated; low priority |
| MongoDB + Mongoose | Keep | Document model suits entries and summaries. Atlas vector search is available later if semantic retrieval is needed |
| Express 5 | Keep | Adequate; add validation and rate limiting |
| Inngest | Keep, expand | Scheduled standups, deadline reminders, auto-archive, and LLM structuring jobs with retries |
| Sentry | Keep | |
| Vercel | Keep for MVP | Stateless MCP over HTTP works on serverless. Revisit if long-lived connections (SSE streams, websockets from our backend) become necessary |

### 6.2 Add
| Addition | Purpose |
|---|---|
| `@modelcontextprotocol/sdk` | MCP server (streamable HTTP, stateless), mounted in the Express app or as a separate Vercel function |
| Zod | Request validation on all new endpoints |
| `express-rate-limit` and `helmet` | Rate limiting (especially token and MCP routes) and security headers |
| Vitest + Supertest | Backend and permission tests; none exist today |
| Anthropic API (via official SDK) | Phase 4 structuring; use a smaller model for condensation, keep model ID in config |
| Secret scanner (small regex module first) | Pre-add secret detection |

### 6.3 Consider later, not now
- TypeScript migration (useful once shared types between API and MCP grow; not required for MVP)
- Replacing Stream Chat with a self-hosted chat (Socket.io + Mongo) if cost or control becomes a problem
- OAuth for MCP instead of personal access tokens
- A small CLI (`npx togetherly sync`) for writing context into repo files

### 6.4 Remove or restrict
- Public discoverable channels and auto-join of every new user (`addUserToPublicChannels`)
- Global user list / unrestricted DMs (replace with squad-member lists)
- `/debug-sentry` route
- Unused imports and lint failures in the frontend

## 7. Data model

- **User:** `clerkId`, `email`, `name`, `image` (existing)
- **Squad:** `ownerId`, `title`, `goal`, `deadline`, `maxMembers`, `rolesNeeded[]`, `status` (open, active, closed, archived), `streamChannelId`, `visibility` (`invite_only` by default, or `discoverable`), `inviteCode`
- **Membership:** `squadId`, `userId`, `role` (owner, member), `status` (requested, active, removed), `joinedAt`
- **ContextEntry:** see 5.1
- **ContextSummary:** `squadId`, `content` (structured), `sourceEntryIds[]`, `status` (proposed, accepted, rejected), `generatedAt`, `model`
- **Task:** `squadId`, `title`, `ownerId`, `status` (todo, doing, done)
- **ApiToken:** `userId`, `hash`, `name`, `createdAt`, `lastUsedAt`, `revokedAt`
- **Retro:** `squadId`, `userId`, `text`, `wouldTeamAgain[]`

## 8. API outline

### Squads
- `POST /api/squads`, `GET /api/squads/:id`, `PATCH /api/squads/:id`, `POST /api/squads/:id/close`
- `GET /api/squads/discover`
- `POST /api/squads/join` (body: `{ inviteCode }`; the code is a secret, so it travels in the body, not the URL), `POST /api/squads/:id/members/:userId/approve`, `DELETE /api/squads/:id/members/:userId` (owner removes anyone; a member can remove only themselves)
- `GET /api/squads` (my squads), `GET /api/squads/:id/members` (owner also sees pending requests)

### Context
- `POST /api/squads/:id/context` (body: `{ messageId, tag }`; text and sender come from Stream, not the client)
- `GET /api/squads/:id/context?tag=&since=&limit=`
- `PATCH /api/squads/:id/context/:entryId` (body: `{ tag }`; the tag is the only editable field, see 5.1)
- `POST /api/squads/:id/context/:entryId/supersede` (body: `{ supersededBy }`), `.../restore`, `.../refresh` (re-read the original chat message from Stream)
- `GET /api/squads/:id/context?includeSuperseded=true` (people can see replaced entries; MCP and the markdown export never include them)
- `DELETE /api/squads/:id/context/:entryId` (soft remove)
- `GET /api/squads/:id/context/export.md`
- `POST /api/squads/:id/summary/generate`, `POST /api/squads/:id/summary/:summaryId/accept`

### Tokens and MCP
- `POST /api/tokens` (Clerk session only; returns the plain token once), `GET /api/tokens`, `DELETE /api/tokens/:id` (revoke). Token management never accepts a personal access token, so a leaked token cannot mint more.
- `POST /mcp` (MCP endpoint, stateless, `Authorization: Bearer tgl_...`; GET and DELETE return 405)
- Tokens: SHA-256 hashed at rest, 90-day default expiry (1-365 days), at most 10 active per user.

### Existing
- `GET /api/chat/token` stays; token issuance additionally verifies squad membership when channels are squad-scoped.

## 9. Security and privacy requirements

1. Every squad route and MCP tool checks active membership server-side.
2. Chat channel membership is controlled by the backend; clients cannot create arbitrary channels or add themselves.
3. Personal access tokens: hashed at rest, shown once, revocable, rate limited.
4. All new inputs validated with Zod; output sizes capped.
5. MCP responses mark entries as untrusted user content.
6. Secret scan on add and on export.
7. Archived squads: context retained per owner policy; deleting an account removes its tokens and anonymizes its entries (see section 12, decision 3).
8. No secrets in logs or Sentry payloads.

## 10. Migration plan

### Phase 0: Cleanup
- Fix frontend lint failures and unused imports; remove `/debug-sentry`.
- Add Vitest/Supertest, Zod, helmet, rate limiting.

### Phase 1: Squads
- Squad and Membership models, owner/member permission middleware.
- Replace public channels and global user list with squad-scoped channels and member lists.
- Spark builder (adapt `CreateChannelModal`), Discover page, join/approve flow.
- Remove `addUserToPublicChannels` auto-join.

### Phase 2: Context MVP
- Add to context message action, context entries, context panel, markdown export.
- Secret scan, soft remove.

### Phase 3: MCP
- Personal access tokens, token management UI.
- MCP server with `get_team_context` and `get_squad_info`.
- Setup docs for Claude Code and Cursor.

### Phase 4: Context quality
- Tags editable; entries can be superseded by a newer active entry and restored. Superseded entries are hidden from the MCP tools and the export, visible to people on request. Removing a replacement restores the entries it replaced.
- Refresh from source: if the original author edited the chat message, a member can pull the new text from Stream (same secret and length rules as adding). The text is never editable by hand, so a quote attributed to a teammate cannot be forged. This replaces the originally planned "edit" and the passive "source edited" indicator, which would have needed a Stream webhook or a Stream call per entry on every list.
- Not built yet: optional owner approval of entries (off by default). It needs squad settings (a `PATCH /api/squads/:id` endpoint) and a `pending` entry state, so it is a separate piece of work.

### Phase 5: Structuring
- **Backend (built):** `POST /api/squads/:id/summary/generate`, `GET /api/squads/:id/summary`, `POST .../summary/:summaryId/accept|reject`, and the read-only MCP tool `get_structured_summary` (accepted summary only).
  - **Sections:** decisions, requirements, API contracts, open questions, conflicts. Every line cites the entries it came from.
  - **The model is untrusted.** Entries are shown to it as `E1, E2, ...` (not database ids) and labelled as data. Its JSON reply is parsed defensively: a line is stored only if it cites at least one ref that was really shown to it (a conflict needs two); internal refs written inside a line are replaced with the teammate's name; control characters are stripped; length is capped. If nothing survives, the generation fails and nothing is stored.
  - **Human in the loop:** a generation is only a *proposal*. Any active member accepts or rejects it (decision and decider recorded); the newest accepted summary is the one AI tools read. Raw entries are never altered by structuring.
  - **Stays honest as context changes:** a summary line disappears if all its source entries were removed, and the summary is flagged *stale* (also in the MCP markdown) when entries changed after it was made.
  - **Cost and abuse limits:** one generation in flight per squad (enforced by a unique partial index), a per-squad daily cap (`SUMMARY_DAILY_LIMIT`, default 10; failed runs do not count), no model call when the context has not changed since the last summary, and the newest entries win if the prompt budget (`SUMMARY_MAX_INPUT_CHARS`) is exceeded.
  - **Runs inside the request, not as an Inngest job.** A free reasoning model took 14-22 s in testing; the function limit is raised to 60 s in `vercel.json`, each attempt gets 45 s, and only fast failures (429, 5xx, network) are retried once. If generations ever outgrow one request, move the same `generate` logic into an Inngest function and have the UI poll; the stored `generating` status already supports that.
- **UI (built):** a "summary" panel in the squad header with a generate button, a third-party-processing notice, review, accept/reject, an out-of-date badge, and source names on every line.

### Phase 6: Squad rhythm
- Task board, close at the deadline, one deadline reminder. (Standups, retros and profiles were dropped.)

**Design (decided 2026-12-10, built in three slices, each its own PR):**

Cut from the original idea: **retros, the shipped-squads profile and daily standups.** The task board shows who is doing what, which a standup bot would only imitate, and retros only matter after a squad ends, which nothing in the app is about yet.

1. **Task board** (built: API, MCP tool and board panel).
   - `Task`: `squadId`, `title` (max 140), `ownerId` (optional, must be an active member), `status` (todo, doing, done), `createdBy`, `doneAt`.
   - Any active member can create a task and move any task between columns (small trusted teams; matches "anyone can accept a summary"). Only the creator or the squad owner can delete.
   - Same rules as context: non-members get 404, a closed squad is read-only, 50 open tasks per squad cap.
   - MCP: a read-only `get_tasks` tool (write tools stay deferred). The markdown carries the same untrusted-data header as the context.
   - UI: a "tasks" panel with three columns (stacked on phones), move buttons rather than drag and drop so it works on touch.
2. **Close at the deadline** (built).
   - A squad is closed the first time anyone touches it after the deadline (a member opening it or listing squads, someone using its invite code, or an AI tool reading it). There is no scheduled job to miss a run. The check and the status change are one atomic database update, so two simultaneous requests close it once.
   - Closing sets `status: 'closed'` and `closedAt`, so every existing "is the squad open?" check (context, summaries, tasks, joining) works unchanged, and **freezes the Stream channel** so the chat is read-only too. If Stream is down the squad still closes (the chat just stays writable) and the error goes to Sentry.
   - The owner can also close early with `POST /api/squads/:id/close`, after a confirmation in the UI. It is final: nothing reopens a squad and nothing is deleted. Members can still read everything and can still leave.
   - Strangers never trigger a close: it happens only after the membership check.
   - **On-time sweep:** because chat goes straight to Stream and never through our backend, a squad nobody has opened would stay writable past its deadline. The same Inngest job that sends reminders (every 15 minutes) therefore also closes every squad whose deadline has passed, and runs before the reminders. It reuses the same atomic close, so a squad is closed and frozen once even if a member and the job hit it at the same moment.
2b. **Extend the deadline** (built, owner only; `POST /api/squads/:id/extend`).
   - The new deadline must be later than the current one, in the future, and within a year from now (the same limits as when creating). No shortening: closing early already exists.
   - An open squad just gets the new deadline. A squad that **closed because its deadline passed** is **reopened**: the chat is unfrozen first (if Stream fails nothing changes and the owner retries), then the status is restored. A squad the **owner closed by hand stays closed** (they were told it is final), as do squads closed before reasons were recorded (`closedReason` missing is treated as the owner).
   - Extending re-arms the reminder for the new deadline and posts a notice in the chat. The update repeats the state it read as a condition, so a concurrent change makes it update nothing and ask the owner to retry.

2c. **Archive and delete** (built, owner only; closed squads only).
   - `POST /:id/archive` hides a closed squad from everyone's list (status `archived`, chat flagged `squadArchived`); `POST /:id/unarchive` restores it as closed. A running squad cannot be archived, so archiving never silently stops one.
   - `DELETE /:id` permanently removes a closed or archived squad: the Stream chat first (if that fails nothing changed), then context entries, summaries, tasks and memberships, and the squad record last so an interrupted delete can be run again. The UI asks for the squad name to be typed.
   - Stream refuses `$ne`/`$exists` filters on custom fields, so the sidebar hides archived squads in the browser (`channelRenderFilterFn`), which also needs no backfill of old channels.

2d. **Member-only calls** (built). Call rooms use their own Stream call type, `squad`, whose permissions let only call *members* join. `POST /api/squads/:id/call` checks squad membership (404 for strangers, pending and removed people; 409 once the squad is closed), creates the room and registers the caller as a call member. Removing someone from the squad also removes them from the room. Run `npm run calls:setup` once per Stream app (before deploying) to create the call type.

2e. **Ringing calls** (built). `POST /api/squads/:id/call` with `{ ring: true, audioOnly }` creates a NEW call room (`squad-<id>-<random>`) and Stream rings the squad's active members, taken from the database. Verified against real Stream: a room created with ring on rings its members, while ringing an existing room does nothing, hence one room per call. The app keeps the user connected to Stream Video while open; an incoming call shows an accept/decline card and the call opens over the chat. No push notifications: only people with the app open are rung. A chat link remains as the fallback.

3. **Deadline reminder** (built).
   - One system message in the squad chat, from an Inngest job that runs every 15 minutes (short squads need that granularity).
   - **When:** 24 hours before the deadline, or **half the squad's whole lifetime before it if that is shorter**. A 2-day squad is reminded a day before the end, a 10-hour squad at the halfway point (5 hours before), a 2-hour squad 1 hour before. A squad shorter than 2 hours gets none: its countdown is always on screen. The rule is `reminderLeadMs` in `reminder.service.js`, the only place it is defined.
   - **Text:** uses the real time left when it is sent ("about 5 hours"), and the number of tasks not done ("3 tasks not done yet", or "Every task on the board is done"; nothing about tasks if the board is empty).
   - **Exactly once:** the squad is claimed with an atomic update (`reminderSentAt`) before the message is sent, so overlapping runs cannot both send. If sending fails the claim is released and the next run retries. Closed squads and squads past their deadline get nothing.

**Decisions:** members (not only the owner) can move tasks; a closed squad's board is read-only; the reminder, if built, is a chat message, not email.


## 11. MVP scope

**Included:** squads with approval, squad chat and call, Add to context, context panel, markdown export, personal access tokens, read-only MCP server.

**Deferred:** Discover polish, write tools in MCP, OAuth, CLI.

First vertical slice:

> One owner creates a squad, three members join, one member adds two chat messages to context, and another member's Claude Code instance reads them through the MCP server.

## 12. Open decisions

1. ~~Do entries go live immediately or require owner approval?~~ **Decided:** entries go live immediately. Teams are trusted and expected to add sensibly. Owner approval stays as an optional per-squad setting, off by default.
2. Is context visible to all members equally, or are there private per-member notes?
3. ~~What happens to a departing member's entries?~~ **Decided:** entries are kept with the author's name, so shared context does not silently lose decisions. Exception: if a member deletes their account, their entries are anonymized (name replaced with "Former member") and the text is kept, unless the owner removes them.
4. Retention period for archived squads and their context.
5. ~~Are squads public in Discover by default, or invite-only?~~ **Decided:** invite-only by default. The owner can opt a squad into Discover, which then shows only the public spark card (goal, deadline, open roles). Joining a Discover squad still requires owner approval.
6. Is Stream's pricing acceptable at target scale, or should chat be self-hosted?
7. Hosting: stay on Vercel or move the MCP endpoint elsewhere?
8. ~~Which LLM provider and model for structuring, and who pays for usage?~~ **Decided:** OpenRouter (OpenAI-compatible API, one key, any model). Default model `meta/muse-ember-1.1:free` (a free OpenRouter model, chosen to avoid cost), changeable with `OPENROUTER_MODEL`. **Benchmarked 2026-12-10** on the real summary prompt and parser with made-up entries: muse-ember took 7-11 s and was usable in 6 of 7 runs; `nvidia/nemotron-3.5-super-vl:free` took about 23 s; `google/gemma-4-31b-it:free` and `google/gemma-4-26b-a4b-it:free` were rate limited (429) on every try; the other free models were 17-95 s, and two returned unusable replies. Free models come and go, so re-check before relying on one. Free models have request limits and may be withdrawn, and their providers may log prompts; check the model's data policy on openrouter.ai before real use, and validate every model output (unparseable or mis-cited output is dropped) so switching to another or a paid model is only a setting change. Usage will be capped per squad per day when structuring is built. The key lives only in the backend environment (`OPENROUTER_API_KEY`). Squad context sent for structuring leaves our servers (OpenRouter and the model provider), so the UI must say so.

## 13. Testing strategy

- **Permissions:** non-members cannot read squads, context, tasks, or call MCP tools for them; removed members lose access immediately including tokens' squad scope.
- **Context:** entries copy text correctly; superseded and removed entries are excluded from default MCP output.
- **Security:** token hashing, revocation, rate limits; injection test fixtures (messages containing instructions) confirm MCP output framing.
- **Secrets:** scanner catches common key formats.
- **Structuring (later):** every output line cites a source entry; conflicts are flagged on seeded contradictory inputs.

## 14. Success measures

- Squads that reach a ship/close state, not messages sent
- Share of squads with at least one MCP-connected member
- Context entries used (retrieved by MCP) per entry added
- Teammates reporting fewer "I didn't know we decided that" moments (survey)
