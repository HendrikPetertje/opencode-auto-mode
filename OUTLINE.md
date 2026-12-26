# OUTLINE (for AI agents)

Read this before changing the plugin. It explains how the files fit together,
the patterns they follow, and the traps. User-facing docs are in `README.md`.

## What it is

An OpenCode **V2** plugin (`@opencode/plugin` 2.6.x) with three halves loaded from
one package (`package.json` `exports`: `.` -> `index.ts`, `./tui` -> `tui.tsx`,
`./gui-experimental` -> `gui/plugin.toml`, whose `gui/init.js` is bundled from `src/gui/entry.ts`):

- **Server half** (`index.ts` + `src/server`): hooks `permission.evaluate` and decides
  allow / deny / ask for each permission check, using fast rules first and a
  reviewer model (`ctx.experimental.generate.text`) for the rest.
- **TUI half** (`tui.tsx` + `src/tui`): sidebar list, footer icon, modal. It has **no
  access to server options or state** and talks to the server only through
  the RPC in `src/rpc.ts`.
- **GUI half** (`gui/plugin.toml` + `src/gui`, OpenCode Desktop): same features as the TUI half, drawn with the desktop's
  own `ui.*` nodes (no DOM, no Solid). See "Desktop GUI half" below.

The server and TUI halves are loaded as TypeScript source. Only the GUI half needs a build (`bun run build` -> `gui/init.js`).

Registered in `~/.config/opencode/opencode.jsonc` as
`{ "package": "./configured-plugins/auto-mode", "options": { "model": "provider/model", ... } }`.
It lives in `configured-plugins/`, not `plugins/`: OpenCode auto-loads every
directory under `plugins/` **without options**, which would load a second,
model-less copy next to the configured one.

## Local development

`bun install` once (dev copies of the host-provided packages `@opencode/plugin`, `@opencode/theme`, `@opentui/*` and
`solid-js` are installed for type checks (the GUI half no longer uses Solid, the TUI half still does); at runtime the host provides them, so they are
`peerDependencies`). Then:

| Command                             | What it does                                                                                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun test`                          | unit tests (`src/auto-mode.test.ts`)                                                                                                                                                                                                                       |
| `bun run typecheck`                 | `tsc` twice: `tsconfig.json` (server, shared, utils, TUI; OpenTUI's JSX) and `tsconfig.gui.json` (GUI; extends the SDK's `gui-experimental/tsconfig.json`, which makes the `ui` / `WindowContext` types global)                                            |
| `bun run check` / `lint` / `format` | Biome (`biome.json`: spaces, single quotes). `noExplicitAny` and `noNonNullAssertion` are **errors**: type unknowns with `unknown` and the helpers in `src/shared/values.ts`; a `!` needs a `biome-ignore` that says why it can't be null. `format` writes |
| `bun run build`                     | `scripts/build-gui.ts`: `Bun.build` bundles `src/gui/entry.ts` into `gui/init.js` (CommonJS, `@opencode/*` external; gitignored, rebuild after a clone and after any GUI or `src/shared` change)                                                           |
| `bun run verify`                    | typecheck + check + test + build; run before committing                                                                                                                                                                                                    |

A file belongs to exactly one half: `src/tui` imports `@opentui/*` and Solid, `src/gui` imports only `@opencode/plugin`
and `@opencode/ui` (the host hands both to the bundle; `scripts/check-deps.ts` allows `@opencode/ui` for that reason).
`src/shared` and `src/utils` must not import either (and `src/shared` must not import Node APIs: the GUI bundle uses it).

## File map

Entries stay in the package root because `package.json` `exports` points at them (the GUI entry is `gui/plugin.toml`, with its source entry in `src/gui/entry.ts`).

| Path                       | Role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                 | Server entry. Builds the `Server` context, registers the controllers, returns the combined dispose. No logic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tui.tsx`                  | TUI entry: `Plugin.define({ id, setup: setupApp })`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `gui/`                     | The desktop plugin folder: `plugin.toml` (manifest), `icons/shield.svg`, `tsconfig.json`, and the built `init.js` (gitignored). The app reads only this folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/rpc.ts`               | `Rpc.define` with methods `state`, `setGlobal`, `setSetting`, `setOverride`, `command` (runs `/am` text, returns the state plus `message` and `variant`) and events `changed`, `notice` (a toast for the TUI and desktop, see `src/shared/notice.ts`) and `show` (`/am show`). Loose `{type:"object"}` schemas. The only thing the halves share besides `src/shared`.                                                                                                                                                                                                                                                                                                 |
| `src/shared/`              | Used by the server and the UIs; pure, no Node APIs, no UI framework. `records.ts` (`CallRecord`, status/source enums, `shorten`), `overrides.ts` (modes, `exactKey`, `addAllow`/`removeAllow`, `isAlikeTool`), `settings.ts` (`GlobalSettings`, `ProjectSettings`, `SETTING_ROWS`, `adjust`, `effectiveSettings`), `options.ts` (plugin options, `parseModel`), `cost.ts`, `payload.ts` (the `state` RPC payload as the UIs see it), `commands.ts` (the `/am` parser and usage), `notice.ts` (the `notice` event's type), `view.ts` (view-model helpers both UIs use: `costDetail`, `visibleRecords`, `allowedOrigins`, `overrideLabel`, `allowHint`, `settingText`). |
| `src/utils/`               | Generic helpers: `paths.ts` (`configDir`, `stateDir`, `expandHome`), `log.ts`, `jsonc.ts`, `wildcard.ts`, `shell.ts` (quote-aware splitter, flags `dynamic` / `writes`), `timeout.ts`, `describe.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/server/*.ts`          | Pure server rules, unit tested: `tiers.ts` (instant classification, `EDIT_ACTIONS`, `fileChanging`), `prompts.ts` (system/question prompts, default policy, answer parsing), `transcript.ts`, `documents.ts`, `edit-mode.ts`, `config-rules.ts`, `guard.ts`, `notices.ts` (the words of the notifications), `config.ts` (`resolveOptions`, `NO_MODEL`), `types.ts`, `context.ts` (the `Server` object everything receives).                                                                                                                                                                                                                                           |
| `src/server/repositories/` | State and everything we ask OpenCode: `store.ts` (`ctx.storage`), `process-state.ts` (the shared `globalThis` object), `settings.ts`, `sessions.ts` (overrides, `always`, `alikes`, approvals, refusals, denial counts), `records.ts` (rows, cost, guard, debounced persistence), `host.ts` (session lookup, messages, memory plugin check), `edit-modes.ts`, `reviewer.ts` (calls the reviewer model + its two hooks), `notifier.ts` (the `changed` event), `sandbox.ts`.                                                                                                                                                                                            |
| `src/server/services/`     | Decisions: `evaluate.ts` (the pipeline), `review.ts` (triage / reasoning / alike / explain questions), `verdict.ts` (`allow` / `deny` / `escalate`, backstop), `overrides.ts` (user overrides and "always allow"), `state-payload.ts`, `actions.ts` (`updateGlobal`, `resetGuard`), `commands.ts` (`runCommand`), `notify.ts` (toast and push), `legacy.ts` (temporary: the `review: "all"` notice).                                                                                                                                                                                                                                                                  |
| `src/server/controllers/`  | Entry points: `rpc.ts`, `tool-hooks.ts`, `permission-hook.ts`, `events.ts`, `commands.ts` (the server `/am` command). Parse input, call a service, return.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/tui/`                 | `app.tsx` (registers slots and the keybind, owns `open` and `pickModel`), `state.ts` (store, RPC glue, `changed` events, spinner), `theme.ts` (icons, palette, `statusGlyph`), `logs.ts`, `components/` (`Modal`, `DecisionsView`, `SettingsView`, `ModelMatch`, `Sidebar`, `FooterIcon`, `AskReason`).                                                                                                                                                                                                                                                                                                                                                               |
| `src/gui/`                 | `entry.ts` (`plugin.defineWindow(setupApp)`, bundled to `gui/init.js`), `app.ts` (registrations, model picker, `/auto-mode`), `state.ts` (per-session payloads, RPC glue, `changed` events), `panel.ts` (the whole UI: decisions, settings, footer and its menus), `record-menu.ts` (right-click menu), `theme.ts` (glyphs and semantic color tokens).                                                                                                                                                                                                                                                                                                                |
| `src/auto-mode.test.ts`    | `bun test` for every pure module. No OpenCode imports.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Dependency direction: entries -> `app.tsx` / controllers -> components / services -> repositories -> pure modules.
`shared` and `utils` import nothing above them; the server never imports `tui` or `gui`, and they never import it.

## The evaluate pipeline (`src/server/services/evaluate.ts`, hooked by `controllers/permission-hook.ts`)

OpenCode calls the hook after its own rules, for `allow` and `ask` results
(configured `deny` never reaches it). Saved "always" approvals are already
merged into `event.effect`. The hook mutates `event.effect` / `event.message`.
The order below matters:

1. Resolve session info (root session, project key, directory). For `shell`,
   fetch session messages to recover the full command (OpenCode passes one
   resource per sub-command).
2. Find or create the `CallRecord` (keyed by `event.source.id` = tool-call ID,
   created earlier by `tool.hook("execute.before")`). A second check for the
   same call (shell checks `external_directory` first) gets its own record.
3. **Off** -> record `off`, leave the effect alone.
4. **sandbox-mode** (only when that plugin is loaded; see below): a `deny` whose
   message starts with `sandbox-mode` stands (record source `sandbox`); with
   the sandbox on, `external_directory` from anything but `shell` -> ask.
5. **User config rule for this specific tool/command** (`userDecides`) -> leave the effect alone.
6. **Read-only agent** (`editModeFor(sessionID, event.agent, directory)`, see below): `classify(..., readOnly)` deny -> deny (`edits-off`).
   Edit tools: inside `editable` -> allow, else deny (`edits-off`). From here on `strict` (read-only and `shell`/edit)
   skips every allow shortcut below (override allow, always, prompts scope, cache, alike) and the triage.
7. **Session override** exact match: deny / allow. `check` (no override) runs the rest.
8. **Always**: the tool is in the session's `always` list (`allow` on a non-`alikeTools` tool) -> allow.
9. **Tiers** (`classify`): catastrophic -> deny, read-only/yolo -> allow.
10. Review level `prompts` and OpenCode would allow -> leave it.
    Review level `explain`, OpenCode would ask, and not `strict` -> `explain()` (`review.ts`): one `explain` question (WHAT / RISK,
    `parseExplanation`), then `escalate` with the note as the reason (it is the `event.message`, so the prompt and the push show it).
    No cache, alike, triage or guard use; no answer -> ask with the usual error reason. The reviewer never allows or denies here.
    Everything else in `explain` continues like `auto`.
11. **Cache**: the reviewer allowed this exact subject earlier in the session -> allow. Skipped while on guard.
12. **Refused stays refused**: same subject denied by the reviewer and no new user message since -> deny.
13. **Reviewer alike**: the session's `alikes` for this tool (`allow` on a `alikeTools` tool, with the user's message at that time as the goal). One-word `alikePrompt` question: `ALIKE` -> allow, anything else -> on to review. Skipped while on guard.
14. **Review**: triage question (one word). `ALLOW` -> allow. Otherwise the reasoning question -> allow / deny / ask. No answer -> ask.
    While on guard the triage is skipped, every review uses up one guarded call, and `ReviewRequest.recentDenials` puts the last denials before the pending action.
    With the sandbox on, `shell` and `external_directory` reviews set `ReviewRequest.sandbox`.
    With a read-only agent, `shell` and edit reviews set `ReviewRequest.readOnly` (MCP tools don't: memory writes aren't file edits).

### Review levels (`ReviewLevel`, `src/shared/options.ts`)

`review` is `explain | auto | prompts` (`REVIEW_LEVELS`, most to least reviewer help, the order the docs and picker use; `auto` is the default; `parseReview` falls back to `auto`). It is an
option (the default) and a per-project setting (`adjust` steps through `REVIEW_LEVELS`: toggle wraps, `h`/`l` clamp). Step 10 of
the pipeline is where `prompts` and `explain` branch off; `auto` is the full chain. `Stage` in `prompts.ts` is
`triage | reason | explain`, and `FORMATS` holds each stage's answer format. `review.ts` shares `buildRequest` between `review`
and `explain`.

**`all` -> `auto` migration (temporary).** `all` was the old name. Everything for it is marked
`TODO(remove after 2027-01-23)`: `isLegacyReview` and `Options.legacyReview` (`options.ts`), the project-settings migration in
`repositories/settings.ts` (a stored `all` becomes `auto` and is saved on load), `services/legacy.ts` (one warning toast per
process, sent from the first `state` RPC call after 2 s, ignoring the toast channel setting; `processState().legacyNotice`) and
the `legacy review migration` test. Removal: delete those, then unknown values fall back to `auto`, same behaviour.

### Decision rules (prompt, `src/server/prompts.ts`)

- DENY only when a block rule matches without exception or explicit authorization.
- ASK for real side effects outside the trusted boundary the user didn't request, or when the user asked to be asked. The reviewer stands in for a human approver: unsure means ask, not refuse.
- ALLOW ordinary work inside the trusted boundary, read-only actions, and what the user asked for.
- Triage answers BLOCK (go to full review) for anything outside the boundary, near a block rule, or when the user asked to be asked; otherwise a harmless call would never reach ASK.

### Vigilance (`src/server/guard.ts`)

Every call to `deny()` (reviewer, catastrophic, override, refused, and the
backstop's would-be deny) runs `onDeny`: the root session is on guard for the
next 10 reviewed calls, and each new deny resets the count. Stored with the
records; shown as a gold shield and "on guard · N reviews left"; ended early
by the `resetGuard` settings row.

### How a review call is made (`ask` in `src/server/repositories/reviewer.ts`)

- The prompt is split in `src/server/prompts.ts`: `systemPrompt` (role, policy,
  background docs, reviewer instructions; **nothing per call**, so providers
  can cache it) and `questionPrompt` (transcript first, pending action and
  answer format last). Keep that split when editing prompts.
- Preferred path: `ctx.session.generate({ sessionID, prompt })`, a transient
  call on the user's own session (no new session, not stored in history) that
  returns `tokens` and `cost`. The prompt ends with `[review <nonce>]`.
  - `experimental.model.resolve` hook (kind `generate`, session has a pending
    review): swaps in the reviewer model. It can only pick a model from the
    session's provider; otherwise it marks the call `mismatch`.
  - `generate` hook: when the last message carries a pending nonce, replaces
    `system` with the reviewer system prompt, keeps only that last message
    (no session history reaches the reviewer), clears `tools`, caps `maxTokens`.
  - The answer is used only if the `generate` hook marked the call `shaped`.
- Fallback: `generate.text` with system + question in one prompt. Used for
  sessions on another provider (`textOnly`), and for the rest of the process
  once the session path fails or the hook didn't run (`sessionPathBroken`).
  It reports no cost; those reviews count as `unpriced` and the total shows `+`.
- `src/shared/cost.ts` keeps a `CostTotal` per root session, stored with the records
  (`records:<rootID>` = `{ list, cost, guard }`) and shown in the sidebar header and
  the modal's top-right.

`deny()` (`services/verdict.ts`) has a backstop: 3 denials in a row or 20 per session -> ask instead.
Errors anywhere -> ask (fail toward the user, never toward allow).

## State and where it lives

| State                                                                               | Scope                                                 | Storage                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GlobalSettings` (on/off, yolo, `notifyToast`, `notifyPush`)                        | all projects                                          | `ctx.storage` key `global`                                                                                                                                                                                                                                                  |
| `ProjectSettings`                                                                   | project (`id:<projectID>`, else `dir:<path>`)         | `ctx.storage` key `project:<key>`                                                                                                                                                                                                                                           |
| Overrides (exact deny/allow per call), `always` tools and reviewer-checked `alikes` | root session (subagent sessions share their parent's) | `ctx.storage` key `session:<rootID>`                                                                                                                                                                                                                                        |
| Records (the UI list, max 300 per root session), cost total, vigilance guard        | root session                                          | `ctx.storage` key `records:<rootID>` = `{ list, cost, guard }`, debounced 500 ms, flushed on unload. On load, `running`/`reviewing` rows become `off` ("interrupted by a plugin reload"). Call `records.ensure(rootID)` before touching a session's records, cost or guard. |
| Reviewer cache, refusals, denial counts                                             | process memory                                        | gone on a server restart                                                                                                                                                                                                                                                    |
| Read-only (edit mode) per root session                                              | process memory (`processState().readOnly`)            | recomputed from OpenCode on demand                                                                                                                                                                                                                                          |
| Memory plugin present (`host.memoryAvailable`)                                      | per plugin copy                                       | `ctx.tool.list()` has a tool matching `/(^\|_)aim_memory_/`, cached 30 s; the `memory` option `true`/`false` skips the check                                                                                                                                                |
| Decision log, error log                                                             | disk                                                  | `stateDir()`, outside every watched directory                                                                                                                                                                                                                               |

The server runs one copy of the plugin per location (the home directory and each
project), plus a new copy on every hot reload. Hooks run in the session's
project copy, but the TUI's RPC can land in another copy. So every in-memory map
and `GlobalSettings` live in one object on `globalThis.__opencodeAutoMode` (`repositories/process-state.ts`), shared by
all copies in the process. Create any new mutable state there too, and mutate
`global` in place, never reassign it.

## Notifications and `/am`

- **Channels** (`GlobalSettings.notifyToast` / `notifyPush`, defaults from the `notify` option, both off): `services/verdict.ts`
  calls `notifyAsk` from `escalate()` (and the backstop) and `notifyBlock` from `deny()`; `services/notify.ts` sends them.
  Texts are pure (`src/server/notices.ts`, unit tested): the reason and the call, plus the vigilance reminder when
  `records.guard(rootID).remaining > 0` (always after a deny).
- **Toast** = RPC event `notice` (`Notice`); the TUI and desktop app turn it into a toast. `scope: "any"` shows anywhere,
  `scope: "session"` (replies to a command) only where `sessionID` is on screen. Nothing reaches the browser or phone: a
  plugin has no way to show a toast there. **RPC events arrive wrapped** (`{ type, data, ... }`): the handler must read the
  payload from `data`. `state.on` in `src/tui/state.ts` and `src/gui/state.ts` (`eventPayload`) unwraps it; read fields off the wrapper and
  every toast comes out empty (this happened once). The server-side event can be watched with `opencode api get /api/event`
  (type `rpc.auto-mode.notice`).
- **Push** = `ctx.experimental.push.send` (experimental SDK): id `auto-mode:<record id>`, the root session, `attention` true
  for asks, false for blocks. Fire and forget; a failure is logged and never touches the decision. `clearPushFor` runs on
  `permission.replied` (`controllers/events.ts`), only for ids we sent. No phone registered: the SDK does nothing.
  **Work in progress**: the push registry (`/api/experimental/push` `devices`) stays empty with the OpenCode iOS app, which
  gets its notifications through the `opencode-mobile-notifications` plugin's relay instead (generic "New content" until its
  encryption pairing completes), so nothing reaches an iPhone yet. The settings row says so. Check `devices` before debugging
  our side.
- **Commands**: `parseCommand` (`src/shared/commands.ts`) is the one grammar. The server registers `/am`
  (`controllers/commands.ts`, `ctx.command.transform`), so it works in every client; its answer is a `notice`. The TUI and
  desktop `/auto-mode` (`slash.arguments`) parse the same text and call the RPC `command`; empty or `show` opens the modal (desktop: the
  side tab) locally. `/am show` from the server only emits `show`, which the TUI (modal) and desktop (side tab) open on when that session is on
  screen. Do not also register a client `/am`: two commands with one name may show twice. The mobile app does not run
  `/am` as a command (it sends the text to the agent), and the browser shows no reply.
- **Settings rows** `notifyToast` / `notifyPush` are global: `setSetting` handles them before project settings
  (`isGlobalKey`); `settingValue` reads them from the payload.

## sandbox-mode is optional

The [sandbox-mode](https://github.com/HendrikPetertje/opencode-sandbox-mode)
plugin runs shell commands in an OS sandbox per project. The two plugins never
import each other; they meet on `globalThis` (same server process):

- sandbox-mode publishes `globalThis.__opencodeSandboxMode.isSandboxed(directory)`.
  auto-mode reads it through `sandboxOn(directory)` in `src/server/repositories/sandbox.ts`; missing
  means "not sandboxed", so auto-mode works the same without the plugin.
- sandbox-mode reads `globalThis.__opencodeAutoMode.global.enabled`.
- sandbox-mode marks its own denies (`webfetch` to a refused host) with a
  message starting `sandbox-mode`; auto-mode must never turn those into allows.
- Only `shell` and `external_directory` reviews get the sandbox note. MCP tools
  (memory, docs) aren't sandboxed, so telling the reviewer about the sandbox
  there made it ask for every global memory read.

## Read-only agents

- Source of truth: `ctx.agent.get({ agentID, location })` -> `data.permissions` (OpenCode's resolved rules, config
  included; cached 10 s) plus `ctx.session.get` -> `permissions` and `agent` (the session's current agent). Cached 2 s
  per session + agent. Lookup failure -> "not read-only" (old behaviour), never a deny.
- OpenCode itself evaluates last-match over the same list, so with the user's `"*": "allow"` it lets plan mode edit
  (plan is held back only by its system reminder). `editMode` skips catch-all allows on purpose; don't "fix" that.
- `processState().readOnly` (rootID -> boolean) tracks the root session's mode for the UIs; `editModes.note` emits `changed`
  when it flips. Updated from `state`, `execute.before`, `evaluate`, and the `session.agent.selected` /
  `session.permissions` events (which also clear the cache).
- TUI: `readOnly` in the `state` payload. `yoloStyle` (`src/tui/theme.ts`): ON foam / OFF muted / Inactive gold (yolo on but read-only).
  Turning yolo on while read-only still stores it and shows a warning toast.

## Memory is optional

The `.aim` memory comes from a separate plugin (memory MCP). Auto mode must work
without it. Every memory read goes through `effectiveSettings(settings,
await host.memoryAvailable())` before `collectDocuments`, and the settings rows go
through `visibleRows`, so without the plugin the memory rows are hidden and
`setSetting` ignores them. Keep any new memory feature behind the same check.

## TUI <-> server

- The TUI calls `state({ sessionID, directory })` and gets everything it renders
  (settings, `rows`, model, keybind, the root session's records with their
  current `override` from `modeFor`, `allowed` = the session's `always` tools
  and `alikes`, and the `alikeTools` option).
- Mutations (`setGlobal`, `setSetting`, `setOverride`) return a fresh `state` payload.
- After any change the server emits `changed`; the TUI re-fetches every
  session state it holds, plus the session on screen. Records are not streamed one by one.
- The sidebar and footer icon take the session from the route (`currentSession()`),
  not the slot's `sessionID`: a new chat draws the sidebar before its session
  exists, and the slot does not pass the new ID.
- The TUI (`src/tui/state.ts`) caches payloads in `context.storage.memory("auto-mode")` keyed by
  session ID (`"home"` without one), plus a spinner frame and a count of
  mounted sidebars. `FooterIcon` renders only when no sidebar is mounted.
- `AskReason` (slot `session.composer.top`): OpenCode's permission prompt does
  not show a request's `message`, so this reads pending requests for the
  session family (`context.data.session.permission.list`) and shows those whose
  message starts with `auto-mode` in a gold-bordered block on a `surface` background.
- The TUI logs RPC failures to `plugin.log` (`tui …`), except `rpc.unavailable`
  while the server is still starting.

## Desktop GUI half (`gui/`, `src/gui`)

OpenCode Desktop moved from Electron to a Rust app (contract `1.22`, docs: https://opencode.ai/docs/build/plugins/gui,
full reference: `crates/opencode-plugin-spec/docs/api.md` in the opencode repo). It **no longer loads the old Electron
`.cjs` bundles** built with `@opencode/plugin/gui` (that export is gone from `@opencode/plugin` 2.6; the server ignores
them with a warning). This half was rewritten for it. The API is experimental: expect changes between releases.

**What a desktop plugin is.** A folder with `plugin.toml` (id, contract, entry, capabilities) and JS/TS source. The app
loads it directly, reading only `plugin.toml`, `*.js|ts|json|css|wgsl` and `icons/**/*.svg` up to three folders deep, so
it cannot import from `src/`: `bun run build` bundles `src/gui/entry.ts` and `src/shared` into one CommonJS
`gui/init.js`. `package.json` `exports["./gui-experimental"]` must point at `./gui/plugin.toml`. `gui/init.js` is a
plain CommonJS file even though the package is `"type": "module"` (the host evaluates it itself); in Node it would not
load, so a smoke test must copy it to `.cjs`.

**Programming model.**

- `entry.ts` ends in `module.exports = plugin.defineWindow(setupApp)`; the bundle keeps that assignment. `setup` runs once
  per window. There is no app half (nothing needs one).
- No DOM, no Solid. UI is `ui.*` nodes (`ui.col`, `ui.row`, `ui.frame`, `ui.text`, `ui.button`, `ui.virtualList`, ...) built
  inside render callbacks, which are **synchronous** and read cached values. Wrap them in
  `view.Memo(key, version, build)`; the version string must contain everything the subtree reads. Local variables are
  invisible to the host: after changing something a render reads, `.Fire()` a signal from `ctx.CreateSignal()`
  (`app.redraw()`) and put its `.Version()` (`app.version()`) in the memo key. `panel.ts` keeps its own selection in
  closure variables and calls `app.redraw()` after each change.
- Colors are semantic tokens (`status-success`, `text-weak`, ...), so the theme applies; `theme.ts` maps statuses to them.
- Services come from `ctx.GetService(...)`: `Server` (RPC and events), `Sessions`, `Layout`, `Dialog`, `Menu`, `Toast`,
  `Models`, `System`. `Dialog.SelectAsync`, `Menu.OpenAsync` and the other `...Async` methods return promises; call them
  from handlers, never from a render.
- Everything an `Add*` call returns is withdrawn by the host when the half stops or reloads; connections to signals too.

**Talking to the server half.** `Server.RpcAsync("auto-mode", method, input)` (`POST /api/rpc/auto-mode/<method>`) needs
`capabilities = ["server-rpc"]` in `plugin.toml`; without it the call fails. The reply is a `ServerResponse`
(`ok`, `json`, `error`); `payloadIn` in `state.ts` accepts the payload bare or under `output` / `data` / `result`. Events
come through `Server.OnEvent("rpc.auto-mode.<name>")` (the server prefixes RPC events with `rpc.<id>.`); `eventPayload`
unwraps their `data`. **Confirmed against the running Rust desktop app** (the tab updates live, toggles and menus work). The server half is unchanged and shared with
the TUI. A GUI loads only if the server half of the same plugin loaded.

**Where it shows up.** Everything lives in the side-region tab; there is no dialog any more (the old modal was folded
into the tab):

| Place                       | API                                                    | Notes                                                                                                                                                                                                                                                                                                             |
| --------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header button               | `AddSlot` `session.header` (`order: -10`)              | `iconButton` with the shield (pressed while auto mode is on), a `ui.loader` instead while a record is `reviewing`, tooltip (`help`) with the cost; opens the side tab with `Layout.OpenPanel("decisions")`                                                                                                        |
| Side-region tab "Auto mode" | `AddPanel` `decisions` (`fallback`), `panel.ts`        | Two screens per session (`Screen.mode`): **decisions** and **settings**. See below. Launches from the header button or the side region's **+** menu                                                                                                                                                               |
| Start screen (no session)   | `AddSlot` `titlebar.end`                               | Renders only without a session (`props.sessionId` and `Sessions.Routed()` both empty): a ghost `ui.button` (shield, `Auto mode on/off $cost`, pressed while on, `key: "am-home"`); a click toggles auto mode (`setGlobal { enabled }`). A slot rather than `AddTitlebarItem` so it can have a `key` and a tooltip |
| Command                     | `AddCommand` `open`, slash `/auto-mode`                | empty or `show` opens the tab; `bind` only from a plain-chord `keybind` option (the TUI's `<leader>` forms are not supported)                                                                                                                                                                                     |
| Right-click on a decision   | `Menu.OpenAsync` at the click point (`record-menu.ts`) | reason and `action · status · source`, then "From now on" deny / check / allow, the current one checked                                                                                                                                                                                                           |

**Both screens share one header** (`header(title, session)` in `panel.ts`): a bold 18 pt title ("Reviews" or "Settings") and
a muted line with the reviewer model (or "off: ..."), guard and cost. It does not scroll. Below it, 8 px of space and then
the table.

**Reviews screen.** The table is a bordered, rounded, clipped `ui.frame` holding a `ui.virtualList` (newest first), which
is its own scroll, so only the table scrolls and the header stays. Rows are separated by hairlines (top border from the
second row on, `decisionRow`'s `index`). Clicking a row's head expands it in place (one at a time, `Screen.expanded`, the
list's version string contains it; the expanded row has a `surface-1` fill): reason, `action · status · source · time`,
the subject (mono, selectable, scrolls above 160 points), "allowed by: ..." (click selects the origin's row), the "From now
on" buttons (deny / check / allow, labels from `overrideLabel`) and the `allowHint`. The selection follows the record
**id**, as in the TUI. An empty list shows its message inside the table.

**Filter** (`RecordFilter` in `src/shared/view.ts`, unit tested; one per window, default `limited`): `limited` = the newest
100 plus every decided call; `decided` = only calls the user set `allow` or `deny` on (`override !== "check"`, so rows
covered by a whole-tool allow count); `all`. `visibleRecords` (yolo-allowed edits hidden) runs first. The TUI keeps its own
`a` "allowed origins" filter, which is a different thing and still uses `allowedOrigins`.

**Footer** (`ui.frame`, top border). Everything is right-aligned (a spacer first); left to right, each a `ui.iconButton` with a `key` so `Menu.OpenAsync({ anchorKey,
side: "top", align: "end" })` can open a dropdown above it:

- the session's reviewer cost (the only text besides ON/OFF).
- shield: dropdown with **End vigilance mode (N reviews left)** (disabled when not on guard; runs `setSetting resetGuard`).
  Its color is dimmed when auto mode is off and the "ask" color on guard; a loader sits next to it while reviewing.
- pencil: dropdown with one checkable item, **Edit mode yolo**; toggles `setGlobal { yoloEdits }`. Always shown, dimmed
  when off.
- filter (`filter`, our own `gui/icons/filter.svg`: the app has no funnel icon): dropdown with the three filters, the current one checked; marked pressed when not `limited`;
  disabled in settings.
- settings (`settings-gear`): **replaces the tab's contents** with the settings screen; there it becomes a back arrow.
- ON/OFF button.

**Settings screen.** Under the shared header (the settings scroll below it), a card (`ui.frame` with a border and rounded,
clipped corners) of own rows. The app's `ui.settingsRow` takes no press handler, so each row is a `ui.frame` with
`onPress` + `hover: "surface-hover"`, a top hairline (`borderSides: [1,0,0,0]`, none on the first row), the title and
wrapped description on the left and the value on the right (`ON` green / `OFF` dimmed, uppercase; the model name; `RESET
(N left)`; `COPY PATH`). The whole row is the click target (`activate`: toggle, cycle `review`, model picker, reset guard,
copy the log path). The `messages` row is not clickable as a whole; it has minus/plus icon buttons (`setSetting
left|right`, as the TUI's `h`/`l`). `plain()` strips the TUI's key hints ("space: ", " h/l to change.") from the shared
descriptions. The model picker is `Dialog.SelectAsync` over `Models.List()`; the tab stays where it is. Padding is small
on purpose (8 px sides; 4 px rows in settings, 6 px in the reviews table).

**No keyboard.** The old DOM version had vim letters and a leader chord; the Rust desktop has no document key listener
(`ui.frame` `keys` takes named keys and modifier chords only), so this version is mouse-only. If keys come back, `keys` +
`onKey` on the tab's root frame is the way, and the Open-origin / Allowed-only actions would need a home again.

**State:** `createState` keeps the payloads by session id (`"home"` without one) in a plain object plus a script signal; `panel.ts` keeps each session's screen and the filter in closure variables and calls `app.redraw()` after every change (its memo key has the version, mode, expanded id and filter);
`changed` events re-fetch the routed session and every other one held (`known` remembers their directories).
`ensure(session)` fetches a session once from a render (through `task.spawn`) and `Sessions.RoutedChanged` fetches on
navigation.

**Not ported:** the `AskReason` block (auto-mode's reason above the permission prompt), "Open log folder" (needs the
`process` capability), side-region tab auto-open, the vim and leader keys, the TUI's allowed-origins filter.

**Checking it.** `bun run verify` typechecks (the SDK's `gui-experimental/opencode.d.ts` types `ctx`, `view` and `ui`),
lints, tests, bundles and runs `check-deps`. It cannot show the UI. A cheap runtime check: in a throwaway container, load
`gui/init.js` as `.cjs` with a stubbed `require` (`@opencode/plugin` -> `{ defineWindow: f => f }`, `@opencode/ui` -> a
proxy returning plain objects) and a fake `ctx`, then call the registered `render`s. For the real thing: run
`opencode-desktop --plugin-hot` (reloads on save), `--plugin-index` (lists plugins, their state and contributions) and
look in Settings > Extensions > Plugins; the plugin must be enabled there and its capabilities approved once (approval is
tied to a hash of the files, so each rebuild asks again unless started with `--plugin-dir`). Desktop reads GUI plugins from
the global `opencode.json(c)`, not `cli.json`.

## Patterns to keep

- **Pure modules + thin glue.** Rules live in `src/shared`, `src/utils` and the flat `src/server/*.ts` without OpenCode
  imports so they can be unit tested; repositories, services, controllers and the UI components only wire them up.
  Add tests to `src/auto-mode.test.ts` for any new rule.
- **Fail toward the user.** Unknown, unclear or failed -> `ask`. Never default to `allow`.
- **The reviewer never sees assistant text or tool output** (prompt-injection
  surface). Do not add them to the transcript.
- **Never write inside the config dir or a project** at runtime: OpenCode
  watches them and reloads plugins in a loop. Use `stateDir()`.
- **Respect user rules.** If the user wrote a rule for a specific tool or
  command, OpenCode's decision stands. Only the catch-all `*` space is auto mode's.
- **Colours** follow the terminal palette via `RGBA.fromIndex` (1 love, 2 pine,
  3 gold, 4 foam, 5 iris, 8 muted) with Rosé Pine hex fallbacks.
- **Keys in the modal** are registered with `ctx.keymap.layer` inside the
  component (`src/tui/components/Modal.tsx`) (priority 10, mode `global`), so they disappear when it closes.
  The open command `auto-mode.open` uses `options.keybind` (default
  `<leader>d`); `cli.json` can override it by ID.
- **Settings rows** go through one `activate(index)` in `src/tui/components/Modal.tsx`, used by
  `space`, `enter` and mouse clicks: toggle, model picker, or the row's action.
  `enter` returns `false` outside the settings view so OpenCode keeps it.
  `h`/`l` (`sideways`) only change values and skip picker/action rows.
- **Survive hot reloads.** Editing any plugin file reloads it in the running
  server, and the reload can pair a new `index.ts` with an older copy of a
  `src/*` module. Give every new option or state field a fallback where
  `src/server` reads it (see `resolveOptions`, `state.always ??= []`), and keep shared
  state on `globalThis.__opencodeAutoMode` (`processState()`). Restart OpenCode after larger changes.
- **Don't shadow Solid imports** in TUI components: the sidebar's local `on()` once
  hid `on` from `solid-js` (now imported as `track`) and crashed the slot.
- **Guard optional values with `<Show keyed>`**, not `cond() ? (...) : ...`: the inner
  expressions can re-run before the ternary switches. The modal's details pane crashed on
  `selectedRecord()!.override` when the allowed filter emptied the list.
- **Modal keys:** `j k g G ctrl+d ctrl+u` scroll, `h l` change the selected
  call's mode (decisions) or value (settings), `a` allowed-only filter, `o` open the origin of an allow, `c` settings, `y` yolo, `-` on/off.
  Arrow keys, `Home` and `End` do the same as `j k h l g G` but stay out of
  the footer legend (keep it that way: the user wants vim keys advertised only).
- **Selection follows the record, not the index.** The list is newest first, so a
  new call prepends a row. The modal keeps `selectedId` and derives the index from
  it (`selectedIndex` is only the fallback when the id is gone, e.g. after the
  `a` filter). Use `setSelected(index)` to change it; don't hold a raw index.
- **Allow origin.** The row an allow is set on (modal or "always" on a prompt)
  keeps an exact `allow` override; `state` sends it as `allowOrigin`. The `a`
  filter shows only those rows, newest per command. Rows merely covered by a
  whole-tool allow show `allow` via `modeFor` but are not origins. Removing a
  whole-tool allow clears every marker of that tool (`clearToolAllows`).
- **Allowed by.** A record allowed by a whole-tool allow or an alike rule gets
  `allowedBy` (action + subject of the origin call). The alike question asks for
  `ALIKE <n>` so `parseAlike` knows which entry matched. The modal shows it
  under the command; `o` or a click selects the newest row with that command.

## Testing

`bun test` runs the unit tests of the pure modules. `bun run verify` is the full gate (typecheck, Biome, tests, build).
Type checks use solid-js **1.9**, not 2.x (TUI only). The server's decision chain has no unit tests of its own; when you change
`services/evaluate.ts`, `review.ts` or `verdict.ts`, compare behaviour before and after: run the old and the new
`index.ts` (`git archive` of the old commit) against the same fake `ctx` (storage, `session.get/generate`, hooks,
`rpc.register`, `event.subscribe`) in a throwaway container and diff the transcripts. That is how the `src/server` split
was verified (identical across ~4000 lines of decisions, payloads, notifications and stored state).

## Known gaps

- Reviews on sessions whose model is on another provider than the reviewer use `generate.text`:
  no cost reported and no system/user split for caching.
- "Always allow" on a prompt does the same as `allow` in the modal, session-only.
  A whole-tool allow is not stored per row: `modeFor` shows it on every row of
  that tool, and setting any of them back removes it. OpenCode still saves its own
  approval for the project, but auto mode overrides `event.effect`, so that never skips review.
- `shell.ts` is a heuristic splitter. When unsure it must mark a command
  `dynamic` or `writes` so it goes to review.
- A TUI hot reload leaves the old copy's `changed` listener behind, so each
  update is handled once per reload until the TUI restarts. Harmless, just extra work.
- An `execute` (Code Mode) call is reviewed as one action: its subject is
  `inside execute: <code>`, not each inner tool call.

## Subagents

- Starting one (`subagent` / `task`) is an instant allow: the check carries
  only the agent ID, never the task, so there is nothing to review.
- Calls _inside_ a subagent: records, overrides, caches, denial counts and
  cost belong to the root session. The review runs on the subagent's own
  session, and `ReviewRequest.mainTranscript` adds the root session's
  transcript with a note that the subagent's "USER" is the main agent, not the
  human.

## UI list filtering

With yolo on, the list hides only edits that **yolo itself allowed**
(`record.edit && record.source === "yolo"`). Edits that went to review
(dotfiles, outside the project) stay visible. `sensitivePath` only matches dot
segments that look like names (`DOT_NAME`), and jq/yq/xq's first plain argument
is a filter, not a path, so `jq .time file` stays instant.
