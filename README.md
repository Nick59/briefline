# Briefline — AI work. Human clarity.

A dev dashboard that tracks work planned and executed by AI agents, and translates their specs for humans.

- **Project → Epic → Task.** Each task moves through three
  **stages — Dev, Tests, Deploy** — and each stage is **To do, In progress or Done**.
- **Specs** (markdown, any number per project, epic or task; project specs open from the Specs button under the project description) are shown in an extensible viewer, and translated into a
  **human brief**: what changes, why, how we know it is done, risks, open questions, and a glossary.
- **HTML artifacts.** A spec of kind _Artifact_ holds one self-contained HTML page (an app, report or prototype), shown
  in a sandboxed frame: it cannot make network requests, and loads scripts, styles and fonts only from cdnjs, jsDelivr and unpkg. The page keeps data in Briefline's own database with
  `await briefline.db.set(collection, id, data)`, `get`, `list(collection)` and `delete`, so it needs no external database.
  Agents publish one with `add_spec { kind: "artifact", content: "<html>…" }`; the same data is reachable over REST
  (`/api/v1/specs/{spec}/data/{collection}/{doc}`).
- **Threads.** Before starting an epic, agents ask what is unclear (`add_epic_questions`), and you can open threads yourself with
  New thread. Both sides add replies over time (`reply_to_question`) so knowledge is kept; you answer or ignore a thread in the
  Threads dialog on the epic page. While an epic has open threads its tasks can't be started (HTTP 409 `open_questions`);
  work already in progress continues. Agents read answers and replies (`messages`) with `get_epic`.
- **External tickets** (optional) in GitHub Issues, Jira, Linear, Plane or any system behind a webhook are updated when
  work moves on the dashboard.
- **API first.** Every action is a REST operation and an **MCP tool**, so agents such as Claude Code, Codex, Cursor or Gemini CLI can plan
  epics and report progress directly.

Built with SvelteKit 3 (Svelte 5 runes), shadcn-svelte, Tailwind CSS 4, PostgreSQL (`pg`) and Drizzle (schema and
migrations).

## Quick start

```bash
pnpm install
make db             # PostgreSQL in Docker on localhost:5432 (or set DATABASE_URL to your own server)
pnpm dev            # http://localhost:5173 — sign up with an email address; the first account gets a demo project (PM_SEED_DEMO=false to skip)
```

The dev server listens on every network interface, so other devices on your Tailscale network can open it at
`http://<tailscale-ip>:5173` or by MagicDNS name — the short name
(this machine's hostname) and full `*.ts.net` / `*.tailnet.internal` names are allowed in `vite.config.ts`.
This also exposes it on your local network.

Requires Node 22.17 or later. Copy `.env.example` to `.env` to configure the server.

| Command             | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `pnpm dev`          | Development server                                                   |
| `pnpm test`         | Unit and integration tests (Vitest); the PostgreSQL ones are skipped |
| `make test`         | The same tests, PostgreSQL ones included, on the test database       |
| `make test-e2e`     | Browser tests (Playwright) on the test database                      |
| `make test-all`     | Both of the above                                                    |
| `make test-db-down` | Stop the test database (it lives in memory, port 5433)               |
| `pnpm check`        | Type check (svelte-check)                                            |
| `pnpm lint`         | Prettier and ESLint                                                  |
| `pnpm build`        | Production build (adapter-node) into `build/`                        |
| `pnpm start`        | Run the production build (reads `.env` if present)                   |

> **Production settings.** The built server does not load `.env` by itself. `pnpm start` runs
> `node --env-file-if-exists=.env build`, which reads `.env` from the current directory. Otherwise provide real
> environment variables (systemd, Docker `-e`, your host's settings). Restart the server after any change.

> **Production over plain HTTP.** adapter-node 6 assumes `https` unless the request says otherwise, so a bare
> `node build` on `http://` answers every form post with `forbidden_origin`. A runtime `ORIGIN` variable does not help:
> this adapter version no longer reads it (the origin is fixed at build time through `kit.paths.origin`). Put the server
> behind a proxy that sets `X-Forwarded-Proto` and `X-Forwarded-Host`, and start it with
> `PROTOCOL_HEADER=x-forwarded-proto HOST_HEADER=x-forwarded-host` (the compose file does this), or serve it over HTTPS.
> The API and MCP endpoint are not affected.

> **Required in production** (`NODE_ENV=production`, as in the Docker image): the server refuses to start without
> `PM_PUBLIC_URL` and `SMTP_HOST` + `SMTP_FROM`. SMTP on any port but 465 must offer STARTTLS. Set
> `BRIEFLINE_SECRET_KEY` as well: the password login step seals its cookie with it, so every login fails without it. With Docker Compose, put these
> in `.env`.

## Run with Docker and Traefik

`make up` builds the image and starts Briefline on the external `traefik` Docker network, at
`http://briefline.localhost` by default. Set `BRIEFLINE_DOMAIN` in `.env` to use another domain, and
`BRIEFLINE_ENTRYPOINT=websecure` with `BRIEFLINE_SCHEME=https` when Traefik terminates TLS. The database lives in a PostgreSQL 17
container with the `pgdata` volume, and the uploaded images (`data/attachments/`) in the `data/` folder of the
repository, so stopping the containers or running `make clean` keeps them. Back up both: `pg_dump` for the database,
the `data/` folder for the images. Run `make` to list every target.

Pushing a `v*` tag publishes the Docker image `ghcr.io/nick59/briefline` and a GitHub release carrying `briefline.tar.gz` (the production build, migrations and lockfile) with its `briefline.tar.gz.sha256` checksum, for running without Docker.

## Accounts and teams

Sign-in starts with the email address. A known address goes on to its password; an unknown one gets a link by email
(valid one hour, once). The link opens a page to choose a password (at least 10 characters, with a strength check), which also proves the address; then `/welcome` asks for a name, a role and comfort with code
(configure `SMTP_*`; in development, without it, the link is printed in the server log). Each account starts with one team, "My team", and every
project belongs to one team: people only see the projects, epics, tasks, activity, inbox, sessions and ticketing
connections of their own teams. The profile, inbox reading state and agent sessions are per account. A password reset signs the account out everywhere and revokes its agent (OAuth) grants.

Project keys are unique within each team. For example, two teams can both have a `SHOP` project at
`/projects/acme/SHOP` and `/projects/studio/SHOP`. The team slug stays the same when the team is renamed.
Old dashboard links redirect when the key identifies one visible project. If several teams share a key,
use the project, epic or task ID in REST and MCP requests, or qualify the key with the team's
`teamSlug` from `list_projects`, such as `acme/SHOP-E1` in MCP.

Briefline remembers the last email you submitted for an existing account or used to finish signup on this browser.
The browser keeps it for a year, renewed when you return to sign in. After sign-out, the password page shows
that address. Choose **Change account** to forget it and enter another.
Remembering the address does not sign you in.

By default, Briefline uses a browser session cookie. Select **Remember me for 30 days** on a trusted device
to stay signed in across browser restarts. The 30 days start when you sign in and do not reset with activity.
On a shared device, sign out explicitly because some browsers restore session cookies.

### Single sign-on

Set `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` to add "Sign in with ..."
to the login pages for any OpenID Connect provider (authorization code flow with PKCE). Register
`<PM_PUBLIC_URL>/login/oidc/callback` as the redirect URI. A person who signs in is matched by provider and subject.
Otherwise, if the provider reports a verified email that an existing account uses, the identity is linked to it.
Anyone else gets a new account with its own team.

## Connect an AI agent

Briefline works with any MCP client. Connect it once per agent, with `X-Actor` set to `repo:name` (any other value
is ignored). Authentication is OAuth 2.1: the first use opens your browser to sign in and approve the client, and the
agent then acts as you, with access to all your teams' projects. Revoke a client under **Settings, Connected apps**.
`/mcp` requires an OAuth access token. Examples use `http://localhost:5173/mcp`. In Docker, use
`http://briefline.localhost/mcp` (or your `BRIEFLINE_DOMAIN`). The in-app page **API & MCP** (`/docs`) shows the same
snippets with your server's address filled in.

### Claude Code

```bash
claude mcp add --scope user --transport http briefline http://localhost:5173/mcp --header "X-Actor: claude-code"
```

`--scope user` makes the server available in every repository. Restart Claude Code, run `/mcp` and choose `briefline` to sign in. Verify with
`claude mcp list` or `/mcp`. Put the rules in `~/.claude/CLAUDE.md`; in each repository, `CLAUDE.md` contains `@AGENTS.md`.

### Codex

Add to `~/.codex/config.toml`:

```toml
[mcp_servers.briefline]
url = "http://localhost:5173/mcp"
http_headers = { "X-Actor" = "codex" }
```

Sign in with `codex mcp login briefline`. Verify with `codex mcp list` or `/mcp` in the TUI. Put the rules in `~/.codex/AGENTS.md`; each repository's `AGENTS.md`
names the project.

### Cursor

Add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` for one project):

```json
{
	"mcpServers": {
		"briefline": {
			"url": "http://localhost:5173/mcp",
			"headers": {
				"X-Actor": "cursor"
			}
		}
	}
}
```

Cursor signs in on first use. Put the rules in Cursor's user rules (Customize, then Rules);
Cursor reads `AGENTS.md` in each repository.

### Gemini CLI

```bash
gemini mcp add -s user --transport http --header "X-Actor: gemini-cli" briefline http://localhost:5173/mcp
```

Or in `~/.gemini/settings.json`, under `mcpServers.briefline`: `"httpUrl": "http://localhost:5173/mcp"` and
`"headers": { "X-Actor": "gemini-cli" }`. Verify with `gemini mcp list` or `/mcp`. Put the rules in
`~/.gemini/GEMINI.md`. To read `AGENTS.md`, set `"context": { "fileName": ["AGENTS.md", "GEMINI.md"] }` in
`settings.json`.

### Other MCP clients

Point any client that supports streamable HTTP at `http://localhost:5173/mcp` with the header `X-Actor: <your-agent-name>`
(the client must support MCP OAuth). Put the rules in the client's global instructions file.

### Protocol notes

By default `tools/list` omits the setup and admin tools (projects, ticketing connections, profile, sync jobs) to keep the list small; connect to `/mcp?tools=all` to list them too. They stay callable either way.

The MCP server speaks JSON-RPC over HTTP (`POST /mcp`) with no server-initiated stream (`GET` returns 405). Its `initialize` result carries instructions that
explain the model and the expected workflow to the agent, and the response carries an `Mcp-Session-Id` header (see Sessions).

Over MCP, agents must send a `brief` (the plain-language summary for non-engineers) whenever they create a spec or change its
content (`add_spec`, `update_spec` with `content`, `create_epic` specs). `update_spec` with only `brief` rewrites the
brief alone. The REST API and the dashboard keep the brief optional.

### Agent rules

The MCP server tells the agent how Briefline works; the rules tell it when to use it and which project a repository
belongs to. Add them once to your global instructions file: `~/.claude/CLAUDE.md` (Claude Code), `~/.codex/AGENTS.md`
(Codex), `~/.gemini/GEMINI.md` (Gemini CLI), user rules (Cursor), or the global instructions file of any other client.

```markdown
## Briefline

When the repository's agent instructions (AGENTS.md, CLAUDE.md, GEMINI.md...) name a Briefline project, track the work there through the `briefline` MCP server:

- Before planning, read the project with `get_project` and the current epic with `get_epic`.
- At the start of a session, call `register_agent` with your GitHub project (`owner/repo` from `git remote get-url origin`) (plus `name` only when `.briefline/agent` exists or the user asked for one), then `get_last_session`, then `get_inbox`; handle each item, then `ack_inbox` it with the `seq` you received. Responses include a `meanwhile` block with what other agents and people changed since your last call.
- Project-wide context (architecture, conventions, product goals) lives in project specs: read them with `get_project` before planning, and add new ones with `add_spec`.
- Ask anything unclear with `add_epic_questions` before starting an epic. Questions are threads: people can open them too, and anyone adds details with `reply_to_question`. Tasks can't start while questions are open; read the answers and the replies (`messages`) with `get_epic` and follow them.
- A plan for new work becomes one epic with its tasks and specs, created in a single `create_epic` call.
- Every spec includes a plain-language `brief` for non-engineers.
- Move each task as you work with `set_task_stage_status`: dev, then test, then deploy; in_progress when you start, done when you finish.
- Read a task's comments in `get_task` (people comment too, act on them) and record findings, decisions or blockers with `add_task_comment`.
- Before you end your work, call `set_session_summary` with a short recap of what the session did; it shows on the Sessions page.
- Never create a Briefline project yourself; ask when the repository names none.
```

In each repository, write the project key once in `AGENTS.md`:

```markdown
Briefline project: SHOP
```

Claude Code reads `CLAUDE.md` rather than `AGENTS.md`, so make `CLAUDE.md` contain one line, `@AGENTS.md`.

**REST:** `GET /api/v1` lists every operation, and `GET /api/v1/openapi.json` describes them in OpenAPI 3.1.
The in-app page **API & MCP** (`/docs`) shows the same list with copy-paste examples.

Agents send an OAuth access token issued for `/mcp` in the `Authorization: Bearer` header. The dashboard uses its
`briefline_session` login cookie. The presence of an `Authorization` header selects bearer authentication. REST
requests authenticated by a cookie require a same-origin `Origin` header on writes and are attributed to the
signed-in person. `POST /api/v1/specs/{spec}/viewed` requires a dashboard session and records that a person opened
the spec.

```bash
# Plan a whole epic in one call
curl -X POST localhost:5173/api/v1/projects/SHOP/epics \
  -H "authorization: Bearer $ACCESS_TOKEN" -H 'content-type: application/json' -H 'x-actor: shop:my-agent' -d '{
  "title": "Search v2",
  "tasks": [{ "title": "Search endpoint", "specs": [{ "title": "API spec", "content": "# ..." }] }]
}'

# Report progress (move_task also reorders: {"stage":"dev","status":"done","beforeTask":"SHOP-3"})
curl -X PUT localhost:5173/api/v1/tasks/SHOP-7/stages/dev \
  -H "authorization: Bearer $ACCESS_TOKEN" -H 'content-type: application/json' -d '{"status":"done","note":"Merged #128"}'
```

Cancelling: `update_task` with `cancelled: true` (`PATCH /api/v1/tasks/{task}`, optional `cancelReason`) keeps a task on the board but leaves it out of epic, project and ticket progress; its stage statuses are kept and stage changes are refused until `cancelled: false` restores it.

Task comments: `get_task` returns `comments` (markdown, oldest first) and task lists carry a `commentCount`. `add_task_comment` (`POST /api/v1/tasks/{task}/comments`) works for anyone; `update_task_comment` and `delete_task_comment` (`/api/v1/task-comments/{comment}`) only for the comment's author (403 otherwise).

### Image uploads

Images (PNG, JPEG, GIF, WebP, up to 10 MB; the type is detected from the bytes, SVG is refused) can be embedded in the
markdown of tasks, specs, comments, threads and project descriptions. In the dashboard, paste or drop an image into a
markdown field, or press **Add image**; it is uploaded and `![name](/attachments/<id>)` is inserted at the cursor. While
a task, spec or thread reply is still being created, the image is stored on its project. Agents call `upload_attachment`
(`POST /api/v1/attachments`, `{ "target": { "type": "project|task|spec", "id" }, "filename", "data": "<base64>" }`) and
paste the returned `markdown` into a spec, task description or comment. `list_attachments` (`GET /api/v1/attachments?type=&id=`)
and `delete_attachment` (`DELETE /api/v1/attachments/{attachment}`) manage them over REST and the dashboard; they are not MCP tools. The dashboard form posts
`multipart/form-data` (`file`, `targetType`, `targetId`) to `POST /attachments`. Images are served at
`/attachments/<id>` behind the same sign-in as the dashboard, and deleted with their project, task or spec. Files live
in an `attachments` folder next to the database (`BRIEFLINE_ATTACHMENTS_DIR` overrides it); the Docker image sets
`BODY_SIZE_LIMIT=15M` so adapter-node accepts the base64 payload.

Projects keep a user-defined order (drag them in the sidebar or on the projects page, or call `move_project` with `beforeProject`; omit it to move last).
Epics keep a user-defined order within their project (drag them on the project timeline, or call `move_epic` with `beforeEpic`; omit it to move last). `get_project` with `ready: true` lists only the epics ready to work on (no open questions, specs approved, not done) in that order.

Conventions: ids and keys are interchangeable (`SHOP`, `SHOP-E1`, `SHOP-12`); `X-Actor` names who made a change in
the activity log and ticket comments; errors are `{ "error": { "code", "message", "issues" } }`.
Activity (`GET /api/v1/activity`, filtered by `project` or `epic`) is paginated, newest first: pass `limit` (default 50, max 200) and
`offset`, and read `{ items, total, limit, offset, hasMore, nextOffset }` to fetch older entries. It is a REST endpoint, not an MCP tool.

### How-to guide

`how_to` (`GET /api/v1/how-to`, optional `topic`) explains Briefline's concepts to an agent and is listed as a normal MCP
tool. Without a topic it returns the overview and the list of topics: `overview`, `workflow` (the MCP instructions),
`inbox`, `agents`, `threads`, `specs` and `tickets`.

### Inbox

Every change to a task (create, edit, cancel, restore, comment, stage change), and every thread added to or answered on an
epic, flags it in the **Inbox** (`/inbox`) for everyone except whoever made it: the person sees what agents changed, an
agent sees what people and other agents changed. Each viewer has its own state.
`get_inbox` (`GET /api/v1/inbox`, optional `project`) lists the items the calling agent has not acknowledged up to their
latest change, oldest first, each with `kind` (`task` or `epic`), `key`, `changes` (the others' activity since that agent's
last acknowledgement), `seq`, `ackedBy` (`[{ agent, ackedAt, upToDate }]`) and, for tasks, the `assignee`. After handling
items, an agent calls `ack_inbox` (`POST /api/v1/inbox/ack`) with `{ "items": ["SHOP-12", { "item": "SHOP-E1", "seq": 42 }] }`:
a key acknowledges up to the latest change, `{ item, seq }` up to the `seq` the agent read, so a change that arrived in
between stays visible. Acknowledging is idempotent and per agent; an unknown key fails and acknowledges nothing. On the
dashboard, **Mark seen** (`mark_inbox_seen`, not an MCP tool) clears an item for the person only, and **Dismiss** (`dismiss_inbox`, not an MCP tool) clears it for everyone; a later change flags it again.

### Agents

An MCP session names itself with `register_agent` (`POST /api/v1/agents/register`, `{ "repo": "acme/shop", "name": "optional", "role": "optional" }`):
`repo` is the GitHub project (`owner/repo` from `git remote get-url origin`, or the folder name), and the agent name becomes
`shop:agent` (or `shop:<name>`) for every later request in that session, so it carries over between sessions. When the name is held by a
live session, the new one gets the lowest free suffix (`agent-2`, `agent-3`...); a holder that ended or is quiet for 20 minutes is replaced. An unregistered session whose `X-Actor` is already used by a
live session gets `<actor>-2`, `-3`... `list_agents` and the session pages show `repo`, `name` and `role`.

When an agent sets a task to `in_progress` with `set_task_stage_status` and the task has no assignee, it becomes the assignee;
if another agent holds the task the call succeeds and the response carries `claimedBy`. Every MCP `tools/call` response may
end with a second text item `{ "meanwhile": { "items": [{ actor, message, target, createdAt }], "andMore": 0 } }`: up to 20
changes by other actors since the session's previous response, oldest first.

### Sessions

Every MCP connection is an agent session, so you can see what happened yesterday. On `initialize` the server creates a
session and returns its id in the `Mcp-Session-Id` header; MCP clients such as Claude Code send it back on every later
request. Each activity entry made through that connection stores the session id (`sessionId`); REST and dashboard
changes, and entries recorded before sessions existed, have none. An unknown id (for example after a database reset) is
created on the fly, and `DELETE /mcp` with the header marks the session ended.

- The **Sessions** page (`/sessions`) groups sessions by day with the agent and client, time range, projects touched and
  a recap (tasks done, stage changes, specs, threads, replies, answers). A session opens to its summary and activity.
  Sessions that changed nothing are hidden.
- `get_last_session` (`GET /api/v1/sessions/last`, optional `project`, `actor`, `activityLimit`) returns the most recent
  other session that has activity, as a session with its paged activity, or `{ "session": null, "message": "No previous session" }`.
  Agents call it at the start of a session for context on work already done.
- MCP tools / REST: `set_session_summary` (`PUT /api/v1/sessions/summary`).
  The agent writes a short markdown recap for the user's profile; without `session` it applies to the caller's current
  session, and each call overwrites the previous summary.
- Activity is never pruned, so session history is kept.

### User profile

After you choose a password at signup, `/welcome` asks for your name, role and comfort with code. The Profile entry in
the sidebar edits it later, including the preferred language for briefs. Each account has its own profile. Agents get it in the
MCP `initialize` instructions once set, so they adapt their tone and how technical their briefs are. Over REST,
`GET /api/v1/profile` (`get_user_profile`) returns `{ profile, guidance }`.
`update_user_profile` (`PUT /api/v1/profile`) sets it. The Claude-based `translate_spec` also writes briefs for this
reader, and dashboard actions appear in the activity log under your name.

## Ticketing

Set up ticketing in two steps.

1. **Connections** (top-level **Ticketing** menu): one per account in an external system, with its settings (site URL,
   workspace) and API key. Keys are encrypted with AES-256-GCM and never shown again; leave the field empty on edit to
   keep the saved key, or use **Clear** to remove it.
2. **Project settings**: select a connection, fill in the project-level field (Plane project id, Jira project key,
   Linear team key, GitHub default repository) and **map statuses**: Not started, Dev, Test, Deploy and Done each to
   one external state. **Suggest mapping** proposes backlog/unstarted, started and completed states; rows left on
   Default keep the provider's own rule.

Then link an epic (and optionally a task) to a ticket. With automatic sync on, every stage change moves the ticket to
the mapped state (and posts an optional comment). A task is Not started until work begins, then follows its current
stage (Dev, Test, Deploy), then Done; an epic follows its current stage the same way. If a mapped state no longer exists
remotely the default is used and the sync job records it. Each push is a **sync job**: visible in the sync log, with
its error, and retryable.

`BRIEFLINE_SECRET_KEY` is required in production and encrypts the API keys. Generate it (32 bytes, base64 or hex) with:

```bash
openssl rand -base64 32
```

Without it keys cannot be saved, and keys already stored cannot be read. Each connection keeps its own key and
belongs to one team; the server never reads provider credentials from its environment.

| Provider  | Connection fields                     | Project fields              | Default status rule (unmapped rows)                      | Key (stored on the connection) |
| --------- | ------------------------------------- | --------------------------- | -------------------------------------------------------- | ------------------------------ |
| `github`  | —                                     | default repository          | Done → closed, otherwise open                            | API token                      |
| `jira`    | site URL, account email               | project key, preferred done | status category transition (To Do, In Progress, Done)    | API token                      |
| `linear`  | workspace slug                        | team key                    | first workflow state of type unstarted/started/completed | API key                        |
| `plane`   | workspace slug, API URL (self-hosted) | project id                  | first state of group unstarted/started/completed         | API key                        |
| `webhook` | endpoint URL, ticket URL template     | —                           | POSTs JSON, signed with `x-pm-signature: sha256=…`       | Signing secret (optional)      |
| `dry-run` | ticket URL template                   | —                           | Records the update without calling anything              | —                              |

Mappable states come from the system: Plane states, Linear team workflow states, Jira project statuses (a push picks
the transition whose target is the mapped status; an issue already in it is left alone), GitHub `open`/`closed`. The
webhook provider has no states. Operations: `list_ticketing_connections`, `get_ticketing_connection`,
`create_ticketing_connection`, `update_ticketing_connection`, `delete_ticketing_connection` (refused while projects use
it), `test_ticketing_connection`, `list_ticketing_states` and `set_project_ticketing` (REST and dashboard only, not an MCP tool). Secrets are write-only: responses
carry `hasSecret` and `secretSource` (`stored`, `env` or `none`). Pushes to the same ticket run in order.
Add a provider by implementing `TicketProvider` (`src/lib/server/modules/ticketing/provider.ts`) and registering it
in `registry.ts`.

## Human briefs

`translate_spec` (button **Translate for humans**) writes a brief for a spec. Without configuration it uses an offline
rule-based translator that reads the headings AI agents usually write (Goals, Scope, Acceptance criteria, Risks,
Open questions…). With `ANTHROPIC_API_KEY` set it uses Claude (`PM_BRIEF_MODEL`, default `claude-opus-5-5`, structured
output) and falls back to the offline translator if the call fails. Editing a spec's content clears its brief.

## Architecture

Feature-Sliced Design in `src/lib`, layers importing only from layers below:

```
routes/        SvelteKit routes: load data, export the shared `run` action, render a page
lib/pages/     Page compositions (home, project, project-settings, epic, task, docs, login)
lib/widgets/   app-shell (sidebar), epic-header, epic-timeline, stage-board, spec-panel, activity-feed, sync-log
lib/features/  User actions: project/epic/task forms, change-task-status, spec-editor, translate-spec,
               link-ticket, sync-ticket, configure-ticketing, delete-entity, theme-toggle
lib/entities/  Display of domain objects: work-status, task, epic, project, spec, activity, sync-job
lib/shared/    domain (types, zod schemas, progress math), config/tokens, ui (shadcn primitives + small
               design-system components + markdown viewer), lib (format, run-operation)
lib/server/    Backend (server-only): db, modules/<domain>/{repository,service}, api, mcp, http
```

The shared route map (`src/lib/shared/domain/api-routes.ts`) defines each operation's name, HTTP method and path.
The server catalog (`src/lib/server/api/operations/`) adds the Zod input and handler used by REST and MCP. OpenAPI
is generated from the catalog. The dashboard's `runOperation` helper builds requests from the shared map and calls
the same REST endpoints, so validation and business rules are shared by humans and agents.

Services emit **domain events**; the activity log and ticket sync subscribe to them.

### Server slices

`src/lib/server/modules` is split into slices. Each slice owns its tables:

| Slice               | Modules                                            | Tables                                                                                                |
| ------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Identity            | users, teams, profile, `auth/`                     | users, teams, team_members, team_invites, login_sessions, email_tokens, user_identities, user_profile |
| Planning            | projects, epics, tasks, specs, questions, comments | projects, epics, tasks, specs, spec_versions, epic_questions, question_messages, task_comments        |
| Ticket sync         | ticketing                                          | ticketing_connections, sync_jobs, ticket_comments, ticket_description_hashes                          |
| Agents and activity | sessions, activity, presence, inbox                | activity, activity_counter, agent_sessions, session_cursors, agent_presence, inbox, inbox_acks        |
| Attachments         | attachments                                        | attachments                                                                                           |
| OAuth               | oauth                                              | oauth_clients, oauth_codes, oauth_tokens                                                              |

Rules:

1. A module reads or writes only its own tables.
2. A module calls another module only through its `service.ts` or a small exported read port (for Planning,
   `planning/lookup.ts`), never through another module's `repos.*` or `repository.ts`.
3. Cross-domain reactions go through the event bus.

Exception: a module may `JOIN` another slice's table read-only as a read model, to show a name or filter by
visibility in one query. It never writes another slice's table. The current read-model joins:

- `activity/repository.ts` and `inbox/repository.ts` join `tasks`, `epics` and `projects` (Planning).
- `sessions/session-queries.ts` joins `projects` (Planning) and reads `activity` (same slice).
- `comments/repository.ts` and `questions/repository.ts` read `users.name` for author names (Identity), as does
  `core/author.ts` for the `*_user_id` columns of tasks.
- `projects/repository.ts` joins `ticketing_connections` for the provider name (Ticket sync).
- `core/viewer.ts` (`projectVisible`, `epicVisible`, `taskVisible`) reads `projects`, `epics` and `tasks` to scope every query to the viewer's teams.

## Design tokens

`src/lib/shared/config/tokens/tokens.css` defines three tiers: primitives (`--p-*` palette and scales), semantic tokens
(surfaces, `--status-*`, `--stage-*`, `--priority-*`, feedback, motion) for light and dark, and the Tailwind theme
mapping in `src/routes/layout.css` (`bg-status-done`, `text-stage-test`…). Components take a **tone**
(`src/lib/shared/config/tokens/index.ts`) rather than a color, so the palette changes in one place.

## Markdown extensions

`MarkdownViewer` renders untrusted markdown safely: raw HTML is escaped and links with unsafe protocols are dropped.
Built-in extensions: callouts (`> [!WARNING]`), heading anchors, code blocks with copy buttons, task lists, external
links, and **Mermaid diagrams**: ` ```mermaid ` blocks render as diagrams (loaded only when a page has one), follow
the light/dark theme, show the parse error when invalid, and are repeated in the Human brief tab. The spec editor's
**Insert diagram** menu adds starter templates. Add your own:

```ts
import type { MarkdownExtension } from '#lib/shared/ui/markdown/index.ts';

export const jiraKeys: MarkdownExtension = {
	name: 'jira-keys',
	postprocess: (html) =>
		html.replace(/\b([A-Z]+-\d+)\b/g, '<a href="https://jira.example.com/browse/$1">$1</a>'),
	enhance: (node) => {
		/* runs in the browser on the rendered DOM; return a cleanup function */
	}
};
```

Pass it with `<MarkdownViewer source={md} extensions={[jiraKeys]} />` (or `extensions` on `SpecPanel`), or add it to
`defaultMarkdownExtensions` to apply it everywhere. An extension can also provide a `marked` extension to change parsing.

## Configuration

| Variable                                              | Default                                                   | Purpose                                                                          |
| ----------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `DATABASE_URL`                                        | `postgres://briefline:briefline@localhost:5432/briefline` | PostgreSQL connection string; migrations run on start                            |
| `BRIEFLINE_ATTACHMENTS_DIR`                           | `data/attachments`                                        | Where uploaded images are stored                                                 |
| `PM_PUBLIC_URL`                                       | — (required in production)                                | Public URL: OAuth issuer, MCP resource, links in mails and ticket comments       |
| `PM_SEED_DEMO`                                        | `true`                                                    | Demo project for the first account in an empty database (any earlier user: none) |
| `SMTP_HOST`, `SMTP_PORT`                              | — / `587`                                                 | Mail server for signup and reset links (Brevo: `smtp-relay.brevo.com`, 587)      |
| `SMTP_USER`, `SMTP_PASS`                              | —                                                         | SMTP login                                                                       |
| `SMTP_FROM`                                           | —                                                         | Sender address; `SMTP_HOST` and `SMTP_FROM` are required in production           |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | —                                                         | OpenID Connect single sign-on; all three enable it (https issuer in production)  |
| `OIDC_NAME`                                           | `SSO`                                                     | Label of the button: "Sign in with ..."                                          |
| `ADDRESS_HEADER`                                      | — (`x-forwarded-for` in the compose file)                 | Header with the client address, so sign-in throttling counts real clients        |
| `BRIEFLINE_SECRET_KEY`                                | —                                                         | Required in production; seals login cookies and encrypts ticketing API keys      |
| `BRIEFLINE_DEBUG_TICKETING`                           | —                                                         | Set to `1` to log every ticketing request (failed ones are always logged)        |
| `BRIEFLINE_ALLOW_PRIVATE_FETCH`                       | — (off)                                                   | Hostnames (comma-separated) or `true`: lets ticketing reach private addresses    |
| `ANTHROPIC_API_KEY`                                   | —                                                         | Use Claude for human briefs                                                      |
| `PM_BRIEF_MODEL`                                      | `claude-opus-5-5`                                         | Claude model for briefs                                                          |

Requests with an `Origin` header from another site are refused on `/api` and `/mcp`.

## License

Copyright (C) 2026 BinariesWorld. Briefline is free software under the [GNU Affero General Public License v3.0](LICENSE). You can use, modify, self-host and share it, including at work. If you distribute a modified version, or run one as a network service, you must publish its full source under the same license.

### Task comment syncing

With automatic ticket sync and comments enabled in project ticketing settings, comments on a task with a linked ticket are mirrored to that ticket. New comments include the full text and author attribution; edits update the same remote comment, and explicit deletions remove it. Comments on tasks without their own linked ticket stay in Briefline. Task descriptions are mirrored as a separate technical-description comment. Each change updates that comment; if the provider reports that it is missing or cannot be edited, a new comment is posted. Clearing the description removes its mirrored comment. The provider ticket’s own title and description are preserved.

Comment pushes are recorded in the sync log and failed jobs can be retried. Retries use the current local comment, so an old failed edit cannot overwrite a newer edit or recreate a deleted comment. Existing comments are synced when edited; enabling sync does not backfill them automatically.

The generic webhook emits `ticket.comment` with `ticket` and `comment: { id, remoteId, body, action }`; `action` is `create`, `update`, or `delete`. Consumers should use the stable local `id` to upsert comments and avoid duplicates on delivery retries. A delete carries `body: null`.
