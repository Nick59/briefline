# Briefline: code quality rules

These rules come from the architecture audit (PR #11). They hold for every change. A rule marked
**check** has a command that must return nothing.

## Commands

- `pnpm lint`, `pnpm check` and `pnpm test` must pass before you hand work back.
- Run `pnpm lint:svelte` on changed `.svelte` files.
- `make test` runs the unit tests with the Postgres ones, and `make test-e2e` runs e2e. Both use a
  throwaway Postgres container on port 5433 (`make test-db`), never the app's database. When one
  cannot run, say so in the report.
- Use pnpm only. After any dependency change, commit the synced `pnpm-lock.yaml`. CI installs with
  a frozen lockfile.
- A dev server never uses port 5173, which is the user's. Use another port and a scratch database,
  and report anything you leave running.
- `pnpm format` reformats the whole repo. Run prettier only on the files you changed.

## Server: slices and ownership

The server is cut into slices. Each slice owns its tables:

| Slice     | Modules                                                      | Tables                                                                                                |
| --------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Identity  | users, teams, profile, identity, `auth/`                     | users, teams, team_members, team_invites, login_sessions, email_tokens, user_identities, user_profile |
| Planning  | projects, epics, tasks, specs, questions, comments, planning | projects, epics, tasks, specs, spec_versions, epic_questions, question_messages, task_comments        |
| Ticketing | ticketing                                                    | ticketing_connections, sync_jobs, ticket_comments, ticket_description_hashes                          |
| Agents    | sessions, activity, presence, inbox, agents                  | activity, activity_counter, agent_sessions, session_cursors, agent_presence, inbox, inbox_acks        |
| Boards    | boards                                                       | board_items, board_stamps, board_views                                                                |
| Reminders | reminders                                                    | task_reminders                                                                                        |
| Artifacts | artifacts                                                    | artifact_docs                                                                                         |
| OAuth     | oauth                                                        | oauth_clients, oauth_codes, oauth_tokens                                                              |
| Others    | attachments (attachments), briefs, guide, search (no tables) |                                                                                                       |

1. **A module writes only its own slice's tables.** To change another slice's data, call that
   slice's service. For example, Identity and Ticketing change `projects` through `ProjectService`.
2. **A module never imports another slice's `repository.ts`.** Reach another slice through its
   service or a read port such as `planning/lookup.ts` (`PlanningLookup`, `requireProject`).
   Type-only imports of a repository from the slice's own `repositories.ts` aggregate are allowed.
   **check:** `grep -rn "from '\.\./[a-z-]*/repository\.ts'" src/lib/server/modules --include=*.ts | grep -v repositories.ts`
3. **A service receives only what it uses.** `ServiceDeps` is `{ db, events }` and nothing more.
   Inject repositories as `Pick<SliceRepositories, 'a' | 'b'>` plus named read ports, and wire them
   in `container.ts`. Never add a repository to `ServiceDeps`.
4. **A cross-slice reaction is an event,** published on `deps.events`. Planning never calls
   Ticketing or Activity. They subscribe to it.
5. **All SQL lives in a `*repository.ts` or `*-queries.ts` file** of the owning module, or in
   `auth/` for the login store. Services, routes, `api/`, `mcp/` and `http/` never import the
   `db/connection.ts` query helpers (`one`, `all`, `run`). Services may import `transaction` and
   nothing else from that file.
   **check:** `grep -rln "import {[^}]*\b\(one\|all\|run\)\b[^}]*} from '.*db/connection" src/lib/server --include=*.ts | grep -v "repository\|-queries\|auth/\|\.test\."`
6. A join that reads another slice's table is allowed only as a read query owned by the reader,
   and it never writes. Prefer a read port when one exists.
7. Constants and mappers that other modules need go in `constants.ts` or a mapper file, never in
   `repository.ts`.
8. Bind every value as a named parameter. A `${}` in SQL may hold only a constant or a fixed-list
   value. Every query that touches team data is scoped through `core/viewer.ts`
   (`inTeams`, `projectVisible`, `epicVisible`, `taskVisible`).

## Server: API surface

- Operations live in `api/operations/<domain>.ts`, one file per domain, gathered in `index.ts`.
  Never put two domains in one file.
- Define each operation's HTTP method and path in `shared/domain/api-routes.ts`. The dashboard and
  server catalog both use this map.
- Routes stay thin. A `+page.server.ts` delegates to `app().<service>`. Keep business rules in
  services and SQL in repositories.
- Membership management (teams, invites) stays out of the operations catalog on purpose, so an
  OAuth token cannot reach it. Keep it in form actions.
- Errors are `core/errors.ts` classes (`NotFoundError`, `ConflictError`, `ForbiddenError`,
  `InvalidInputError` ...). Never throw a bare `Error` for a user-facing failure.
- Validate input with the zod schemas in `shared/domain/schemas/<slice>.ts` at the service boundary.

## Server: database

- Briefline is deployed. Never edit a migration that is already committed in `drizzle/`. For a schema
  change, edit `db/schema/<slice>.ts`, then run `pnpm exec drizzle-kit generate --name <change>` and
  commit the new SQL file, its snapshot and the journal.
- A migration keeps the existing data. Migrations run when the server starts.
- One Drizzle schema file per slice.

## Security invariants

- Tokens (sessions, signup, reset, invites, OAuth) are 32 random bytes, and only their SHA-256 is
  stored.
- After the first auth step, an email comes from a token or the sealed cookie, never from a form
  field or an API payload. An invite is accepted only by the account whose email it was sent to.
- REST accepts OAuth bearer credentials or a browser session. An `Authorization` header selects
  bearer authentication. Session writes require a matching `Origin` and use the signed-in person
  as the actor. MCP requires OAuth.
- Every redirect built from user input goes through `safeNext`.
- A URL stored from user input is rendered as `href` only after a scheme check (`http:` or
  `https:` only).
- No new `{@html}` sink. Markdown goes through `shared/ui/markdown` (the renderer escapes it).
- The server fetches a user-supplied URL only through `http/safe-fetch.ts`, which blocks private
  addresses and checks every redirect.

## Client: Feature-Sliced Design

Layers, from lowest to highest: `shared` → `entities` → `features` → `widgets` → `pages` → `routes`.

1. **Import only from lower layers.** Never import upward, and never import across siblings in the
   same layer. A piece that two features need moves down to `shared/ui` or `shared/lib`.
   **check:** `grep -rln "#lib/\(entities\|features\|widgets\|pages\)" src/lib/shared`, then the same
   check for `entities` (features, widgets, pages), `features` (widgets, pages) and `widgets` (pages)
2. Client code never imports `#lib/server`.
3. Import a slice through its `index.ts`, never through its inner files.
4. **No `fetch()` in a component.** Put data access in `model/*.ts`, or in `model/*.svelte.ts` when
   it holds runes state. Use `postAction` for form actions and `runOperation` for REST
   operations.
   **check:** `grep -rn "fetch(" src/lib --include=*.svelte`
5. Use the house components before native widgets or new ones: `shared/ui/primitives` (shadcn),
   `Field`, `ConfirmAction`, `EmptyState`, `RelativeTime`, `PageHeader`, `PasswordInput`.
6. Dialogs use the standard widths: `sm:max-w-md` for a confirm or a short form, `sm:max-w-lg` for
   a form, and `sm:max-w-2xl` or wider for editors. Never ship the primitive's default
   `sm:max-w-sm`.
7. Avoid `Set` and `Map` in reactive state (lint rule). Use arrays or records.
8. Every interactive element has an accessible name. An icon-only button carries an `aria-label`.

## Svelte 5 and SvelteKit

**Legacy Svelte syntax is forbidden.** Use runes mode only, in new and touched code alike. Do not
use `export let`, `$:`, `on:event` directives, `<slot>`, `$$props`, `$$restProps`, `$$slots`,
`createEventDispatcher`, `beforeUpdate` or `afterUpdate`, `<svelte:component>`, the `svelte/store`
stores (`writable`, `readable`, `derived`) or `$app/stores`. A file that uses any of them is
rejected.
**check:** `grep -rnE 'export let |^\s*\$:|on:[a-z]+=|<slot|\$\$(props|restProps|slots)|createEventDispatcher|beforeUpdate|afterUpdate|svelte:component|svelte/store|app/stores' src --include=*.svelte --include=*.ts`

**Components**

- Declare props with `let { a, b }: Props = $props()` and a named `interface Props`. Use
  `$bindable()` only for real two-way bindings, such as an input value or an `open` flag.
- Use `onclick={...}` handlers, snippets with `{@render ...}`, and callback props named
  `onsomething`.
- Pass the rest of the props to the root element (`{...rest}`) only in wrapper components.
- Every `{#each}` gets a key: `{#each items as item (item.id)}`.
- Merge classes with `cn()` from `#lib/shared/lib/utils`, and accept a `class` prop when a parent
  needs to size the component. Never use string concatenation.
- For bits-ui triggers, use the `child` snippet (`{#snippet child({ props })}`) to render the house
  `Button`, as the existing dialogs do.

**Reactivity**

- Use `$derived` for any value computed from state. Use `$derived.by(() => ...)` when it needs
  statements.
- Avoid `$effect`. Use it only to sync with something outside Svelte (the DOM, storage, a
  subscription), and return a cleanup function when it subscribes. Never use `$effect` to set state
  derived from other state.
- Read state without tracking it through `untrack()`, as when a dialog resets its fields on
  open. Seed local state from a prop with `$state(untrack(() => prop))`.
- Shared or complex state lives in a `model/*.svelte.ts` file as a class with `$state` fields or a
  function that returns getters.
- Keep state immutable at its edges. Replace arrays (`items = [...items, x]`) rather than relying
  on deep mutation of data passed down as props.

**SvelteKit**

- Use `page` and `navigating` from `$app/state`.
- Build every internal link with `resolve()` from `$app/paths` (the `svelte/no-navigation-without-resolve`
  lint rule). A lower-layer component receives an already resolved `href`.
- Load data in `+page.server.ts` and pass it down as props. A page component (`src/lib/pages`)
  receives data as props, and a route file only renders it.
- Call catalog operations with `runOperation`, which uses REST and refreshes page data after a
  successful mutation by default. Use form actions (`use:enhance`, `postAction`) for dashboard forms
  outside the operations catalog.
- Use `<svelte:head><title>… · Briefline</title></svelte:head>` in every route `+page.svelte`.
- Keep server-only code in `$lib/server` or `*.server.ts`, never in a universal `+page.ts`.

**Styling and accessibility**

- Use Tailwind 4 utilities and the theme tokens (`bg-card`, `text-muted-foreground`,
  `bg-sidebar-accent` ...). No raw hex colors and no component `<style>` blocks unless a utility
  cannot express the rule.
- Labels: a `Field` with `for`, which matches the input `id`. Use `role="alert"` for form errors and
  `role="status"` for async results. Set `aria-current="page"` on the active nav link.
- Respect `prefers-reduced-motion` for any animation you add beyond the primitives.

## Size limits

A file you create or grow must stay under these limits. When a file you touch is already over, do
not make it bigger: split out what you change, following the splits in `ARCHITECTURE-AUDIT.md` §4.

| Kind                   | Limit     | Split into                                                                   |
| ---------------------- | --------- | ---------------------------------------------------------------------------- |
| Server or shared `.ts` | 300 lines | module functions that share a small context, with the class kept as a facade |
| `.svelte` component    | 150 lines | subcomponents plus a `model/` file for state and data access                 |
| One function or method | ~50 lines | named steps                                                                  |

## Code style

- Write a comment only for a non-obvious reason: a workaround, a gotcha or a specification
  reference. Never restate the code, and never describe a use case or a bug in a comment.
- Write the smallest change that solves the task. Add no option, abstraction or "for later" code
  that nobody asked for.
- Use local imports with the `.ts` extension, and the `#lib/...` alias across folders.
- A promise is never left floating (lint enforces it).
- New logic (a branch, a parser, money or security) comes with a test next to the code
  (`*.test.ts`). A user journey change updates its e2e spec.
- The project has no CHANGELOG. Never create one.

## Git

- Never merge a pull request without the user's explicit approval.
- Commit only the files of your change. Untracked files that belong to the user stay out.
