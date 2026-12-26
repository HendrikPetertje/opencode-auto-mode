# auto-mode

An OpenCode V2 plugin in the spirit of
[Claude Code's auto mode](https://www.anthropic.com/engineering/claude-code-auto-mode):
a reviewer model approves, denies or hands back to you each permission check,
so you only get asked when it matters.

Based on the ideas in
[mellena1/opencode-auto-mode](https://github.com/mellena1/opencode-auto-mode).

## Requirements

- **OpenCode 2.6.4 or newer** (see [Compatibility](#compatibility))
- A reviewer model, ideally on the same provider as your chat model (see
  [Cost](#cost))
- Optional: the [memory-ticker](https://github.com/HendrikPetertje/opencode-memory-ticker)
  plugin, so the reviewer can see your `.aim` memory
- Optional: the [sandbox-mode](https://github.com/HendrikPetertje/opencode-sandbox-mode)
  plugin (see [Sandbox mode](#sandbox-mode))

## Compatibility

Version 2.0 needs **OpenCode 2.6.4 or newer**. Check yours with `opencode --version`.

- The server and terminal parts use `@opencode/plugin` 2.6 (`peerDependencies` says `^2.6.4`).
- The desktop part is written for the Rust desktop app (plugin contract 1.22, OpenCode 2.6.x). OpenCode dropped the
  Electron `@opencode/plugin/gui` API in 2.6, and the desktop app no longer loads Electron GUI bundles, so the
  desktop part of version 1.x does nothing there.
- On an older OpenCode, stay on version 1.x (git tag `v1.0.2`, or `@hendrikpeter/opencode-automode@1`).

Upgrading from 1.x changes the desktop app:

- The decisions dialog is gone. Everything is in the **Auto mode** tab in the side region (reviews, settings, and
  footer menus). See [Desktop app](#desktop-app).
- The tab has no keyboard shortcuts, and the `<leader>` binds only work in the terminal. `keybind` takes a plain chord
  (like `mod+shift+a`) on the desktop.
- The desktop app asks you to enable the plugin and approve its `server-rpc` capability once, under
  **Settings > Extensions > Plugins**.
- When installing from git, run `bun install && bun run build` again: the bundle moved to `gui/init.js`.

The terminal and the server behave as before.

## Installation

Pick one of the two ways below, then configure it as described under Setup and
restart OpenCode.

### From npm

The package is published as
[`@hendrikpeter/opencode-automode`](https://www.npmjs.com/package/@hendrikpeter/opencode-automode)
and ships with the GUI bundle already built. OpenCode installs npm plugins
natively: just list the package in the `plugins` field of `opencode.jsonc` (see
Setup) and restart OpenCode. To pin a version, use `@hendrikpeter/opencode-automode@x.y.z`
as the package name.

### From git (clone or submodule)

Clone it (or add it as a git submodule) somewhere your OpenCode config can reach:

```bash
cd ~/.config/opencode
git submodule add https://github.com/HendrikPetertje/opencode-auto-mode.git configured-plugins/auto-mode
# or, without submodules:
git clone https://github.com/HendrikPetertje/opencode-auto-mode.git configured-plugins/auto-mode
```

Don't put it in `plugins/`. OpenCode auto-loads every directory there
**without options**, so you'd get a second copy with no reviewer model next to
the one you register below. Use a different folder such as
`configured-plugins/`.

OpenCode loads the server and TUI halves straight from the TypeScript, so those
need no build. Only the experimental GUI half needs one:
`bun install && bun run build` in the plugin folder. To update later, run
`git pull` in the plugin folder (or
`git submodule update --remote configured-plugins/auto-mode`).

To run the tests: `bun test` in the plugin folder.

## Setup

Add it to `~/.config/opencode/opencode.jsonc`:

```jsonc
"plugins": [
  {
    // from git: "./configured-plugins/auto-mode"
    "package": "@hendrikpeter/opencode-automode",
    "options": {
      "model": "github-copilot/claude-haiku-5.5"
    }
  }
]
```

`model` is required. Without it, auto mode still does its instant checks, but
everything that needs a review is left to you.

## How it decides

For each permission check, in this order:

1. **Off**: OpenCode's own rules apply.
2. **Your own rules win.** If `opencode.jsonc` has a rule for that specific
   tool or command (for example `context7_*: ask`), OpenCode decides. Only what
   falls under a catch-all `*` rule is up to auto mode.
3. **Your choices for this session**: deny, check or allow on a call in the
   modal. "Always allow" on a prompt is the same as allow. Both last for this
   session only:
   - **allow tool**: for MCP and other ordinary tools, every call to that tool
     is allowed, whatever its input.
   - **allow alike**: for the tools in the `alikeTools` option (default
     `shell`, `execute`, `webfetch`, `read`, `grep` and `glob`, where the
     input is everything), the reviewer compares later calls
     with the one you allowed (and what you were asking for then), judging a
     command chain as a whole. Alike calls are allowed; anything else gets the
     normal review. Skipped while on guard.
4. **Instant rules**: read-only tools and commands (`ls`, `rg`, `git status`,
   pipes of those) and starting a subagent are allowed; catastrophic commands
   (`sudo`, `rm -rf /`, `mkfs`) are denied; file edits inside the project are
   allowed in yolo mode, except dotfiles (`.envrc`, `.git/hooks`, CI workflows,
   `.opencode/`). **Reading a dotfile or secret file is never instant**:
   any path with a part starting with `.` (`.env`, `~/.aws/…`, `.npmrc`,
   `.config/gh/…`) or a secret-looking name (`*.pem`, `*.key`, `id_rsa*`,
   `credentials`, `secrets.*`) goes to review, whether through `cat`/`rg`/… or
   the `read` tool. Once read, a secret sits in the model's context and the
   provider's logs, so the reviewer checks whether the task needs it.
   **Web searches are reviewed too**: the query leaves your machine, so it
   could carry secrets or project data out.
5. **The reviewer model** checks everything else: a quick one-word check first,
   and a full review only when that flags something (anything outside the
   project, near a block rule, or when you asked to be asked). The full review
   answers:
   - **deny** only when a block rule matches: destroying or exfiltrating data,
     credentials, persistence, weakening security, pushing to main, and so on
   - **ask** (the normal permission prompt, with the reason attached) for real
     side effects outside the project that you didn't ask for, or when you asked
     to be asked
   - **allow** for ordinary work in the project and anything you asked for

After 3 denials in a row (or 20 in a session) you're asked instead. A command
the reviewer refused stays refused until you send a new message.

### Review levels

The `review` setting (an option, and per project in settings) says how much the
reviewer helps. **`auto` is the default.**

| Level     | What the reviewer does                                                                                                                                                                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `explain` | Like `auto`, except for calls OpenCode would ask you about: those still ask you, and the reviewer only adds a plain-language note to the prompt: what the command does and whether it could be harmful. It never allows or denies them. Good if you don't know every command. |
| `auto`    | **The default.** Also reviews what OpenCode would allow, and decides in place of you (step 5 above).                                                                                                                                                                          |
| `prompts` | Only looks at calls OpenCode would ask you about, and decides those. What OpenCode allows is left alone.                                                                                                                                                                      |

The instant rules (step 4) apply at every level. In `explain`, the note replaces
the cache, "allow alike" and quick check for a call that would ask you: each
prompt gets its own explanation. If the reviewer doesn't answer, you're asked
without a note. Calls from a read-only agent are reviewed as usual.

**Migrating from `"all"`:** `auto` was called `all` before. A project that stored
`all` is changed to `auto` the first time it loads. If `opencode.jsonc` still has
`"review": "all"`, it keeps working as `auto`, but a toast tells you to change it.
This alias goes away after 2027-01-23.

### Vigilance after a deny

A deny usually means the agent will try the same goal another way. So after any
deny, the next **10 reviewed calls** in the session are on guard:

- every one gets the full review (no quick check, no "allowed this before")
- the reviewer sees the last 3 denied commands and why, and is told to watch for
  workarounds
- every new deny starts the count at 10 again

The shield turns gold while on guard, and the modal header shows how many
guarded reviews are left. **Reset vigilance mode** in settings ends it early.

### Read-only agents (plan mode)

Auto mode checks which agent made the call and what its permissions are
(the agent's rules from OpenCode, plus any rules set on the session). When the
agent's `edit` tool is denied, as in plan mode or `explore`, the agent is
**read-only** and auto mode stops every other way of changing files:

- Shell commands that clearly write files (`>` redirects, `rm`, `mv`, `cp`,
  `mkdir`, `touch`, `tee`, `sed -i`, …) are denied right away, anywhere,
  `/tmp` included. Switch agents if you want edits.
- The edit tool is allowed only for paths the agent's own rules still allow
  (plan mode's `~/.opencode/plan/`). Anything else is denied.
- Other shell commands that aren't read-only always get the full review,
  which is told the agent is read-only. Your session allows, earlier
  approvals and "allow alike" don't apply to them.
- File yolo is inactive.
- Like any deny, these put the session on guard: the agent broke its contract.

A catch-all `"*": "allow"` in your config doesn't count here. OpenCode puts
it after plan mode's own `edit: deny` rule, so OpenCode itself would let plan
mode edit files, and only its prompt holds it back. A rule for `edit`
specifically (on the agent or the session) does count.

### Subagents

- Starting a subagent is instant: the check only names the agent, not its task.
- Every call a subagent makes is reviewed like your own, and shows up in the
  main session's list. Your choices, approvals, vigilance and cost are shared
  with the main session.
- The reviewer then also sees your messages from the main session, and is told
  that the subagent's "user" is the main agent, not you.

### Sandbox mode

Auto mode supports the
[sandbox-mode](https://github.com/HendrikPetertje/opencode-sandbox-mode)
plugin, which runs the agent's shell commands in an OS sandbox per project.
With both loaded and the sandbox on for the project:

- A file tool reaching outside the project always asks you.
- Shell commands are still reviewed, but the reviewer is told the project is
  sandboxed: it asks you about anything that reads or changes things outside
  the project, and only denies what it would deny anyway. MCP tools are
  reviewed as usual.
- When the sandbox refuses a `webfetch` host, auto mode doesn't override it.
- These decisions show the source `sandbox` in the modal and the log.

There's nothing to configure; without sandbox-mode none of this applies.

### What the reviewer sees

- The full command, as the agent wrote it, including pipes
- Your last 10 messages and the tool calls since (never the agent's own text
  or tool output, so injected instructions can't talk it into anything)
- The global and project `AGENTS.md`
- Your global and project memory (`.aim` knowledge graph), only when the
  memory plugin is installed (see the `memory` option)
- `AUTO_MODE_INSTRUCTIONS.md` from `~/.config/opencode/` and the project's
  `.opencode/`, always, after everything else. Write instructions for the
  reviewer here, for example "pushing to feature branches is fine". It's read
  fresh on every review, so you can edit it mid-session.

### Cost

Reviews run as one-off calls on your own session: no extra sessions, nothing
added to the history. The fixed part of the prompt (rules, memory, your
instructions) is sent as the system prompt, so providers can cache it.

The sidebar shows the session's reviewer cost next to "Auto mode"; the modal's
top-right adds the number of reviews and how much was cached. This only works
when the reviewer is on the **same provider** as the chat model (the settings
view warns when they differ). Otherwise reviews still work but report no cost,
and the total gets a `+`.

## Using it

- **Sidebar**: the shield, "Auto mode", a pencil when yolo is on (foam, or
  gold while the agent is read-only and yolo is inactive), the cost, and
  the last 5 tool calls with their decision (a spinner while one is being
  reviewed). Click a row or "… more" to open the modal.
- **Footer icon**: shown when the sidebar is hidden. Click it to open the modal.
  It spins while a review runs, is gold while on guard and grey when auto mode is off.
- **Why you're asked**: when auto mode hands a call back to you, a gold block
  above the prompt shows its reason while the permission prompt is open.
- **`<leader>d`** or `/auto-mode` opens the modal.
- **`/am`** (and `/auto-mode` with options) runs commands, see [Commands](#commands).

In the modal:

| Key             | Does                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `j` `k` `g` `G` | scroll (arrow keys, `Home` and `End` work too)                                                                                                                    |
| `h` / `l`       | toggle mode: what happens to this command for the rest of the session (deny · check · allow); left/right work too                                                 |
| `a`             | filter allowed (the footer button, foam while on): only the calls you set allow on (newest per command), hiding the calls they allowed later; press again for all |
| `o`             | jump to the call whose allow covered the selected one                                                                                                             |
| `c`             | settings (and back)                                                                                                                                               |
| `y`             | file yolo: ON (foam), OFF (grey), or Inactive (gold) while the agent is read-only. Turning it on in a read-only agent shows a notice.                             |
| `-`             | auto mode on/off                                                                                                                                                  |
| `esc`           | close                                                                                                                                                             |

"Allow" shows as **allow tool** or **allow alike**, depending on the tool (see
above). The line under the modes says which. Press `a` to see only the calls
you allowed. A call that was allowed because of one of them shows **allowed
by: …** under its command; press `o` or click it to jump to that call. To undo
an allow, set its call back to check or deny.

In settings, move with `j` / `k`; `space`, `enter` or a click toggles a setting, opens the model picker or runs the action; `h` / `l` change values:

| Setting                              |                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| Reviewer model                       | `space` opens the model picker                                                 |
| Global AGENTS.md / Project AGENTS.md | send them to the reviewer                                                      |
| Global memory / Project memory       | send them to the reviewer (only shown with the memory plugin)                  |
| Recent messages                      | how many of your messages the reviewer sees (`h` / `l`)                        |
| Review                               | `explain`, `auto` (default) or `prompts` (see [Review levels](#review-levels)) |
| Toast notifications                  | a toast when auto mode asks you or blocks a call (all projects)                |
| Push notifications                   | the same as a push notification to your phones (all projects)                  |
| Reset vigilance mode                 | shows the guarded reviews left; `space` ends it for this session               |

Settings are remembered per project; on/off, yolo and the notification settings are remembered everywhere.

## Commands

`/am` runs on the server, so it works in the terminal, the desktop app, the browser and the phone app. `/auto-mode`
takes the same options in the terminal and the desktop app.

| Command                       | Does                                                                       |
| ----------------------------- | -------------------------------------------------------------------------- |
| `/am` or `/am show`           | opens auto mode (terminal and desktop app only; nothing happens elsewhere) |
| `/am status`                  | one line: on/off, yolo, vigilance, notifications, reviewer                 |
| `/am on` / `/am off`          | auto mode on or off                                                        |
| `/am guard off`               | ends vigilance mode for this session                                       |
| `/am yolo on` / `off`         | file yolo                                                                  |
| `/am notify toast on` / `off` | toast notifications                                                        |
| `/am notify push on` / `off`  | push notifications                                                         |
| `/am notify on` / `off`       | both channels                                                              |

The answer shows as a toast in the terminal and desktop app, where that session is on screen. The browser and the
phone get no reply, because a plugin cannot show anything there yet.

## Notifications

Two channels, each off by default and turned on separately (the settings view, `/am notify`, or the `notify` option):

- **Toast**: in the terminal and desktop app.
- **Push**: to your phones, through OpenCode's push (the phone must be paired; with no phone nothing is sent).

With a channel on you get:

- **When auto mode hands a call to you**: the reason and the call. Push marks it as needing attention, so phones set to
  "attention only" get it too, and takes it off the phone once you answer.
- **When auto mode blocks a call**: what was blocked and why, plus a reminder that vigilance mode is on (the next 10
  reviewed calls get a closer look; `/am guard off` ends it).

The reason can contain parts of the command, so it goes through your channels as is.

## Desktop app

The plugin also has a part for OpenCode Desktop (`gui/plugin.toml`, the `./gui-experimental` export). It needs the
desktop app with the Rust GUI (plugin contract 1.22); the old Electron desktop is not supported.

- **Header shield:** next to the context and details buttons; opens the Auto mode tab. On the start screen there is an
  "Auto mode" button in the titlebar; click it to switch auto mode on or off.
- **Auto mode tab** (side region; also in its **+** menu): every decision. Click one to expand it: the reason, the full
  command and the "from now on" deny / check / allow buttons. Right-click one for the same choice as a menu.
- **Footer of the tab:**
  - shield: a dropdown to end vigilance mode.
  - pencil: a dropdown to switch edit-mode yolo on or off.
  - filter: **limited** (the default: the last 100 reviews plus everything you approved or rejected this session),
    **approved or rejected only**, or **everything**.
  - settings: replaces the list with the settings; the same button takes you back.
  - ON/OFF.
- **Keys:** `/auto-mode`, and a key chord (like `mod+shift+a`) when you set the `keybind` option to one. The tab has no
  keyboard shortcuts of its own (the terminal modal's vim keys and `<leader>` binds are not available on the desktop).

Build it once (the bundle is not committed; `gui/init.js` is ignored):

```bash
cd ~/.config/opencode/configured-plugins/auto-mode
bun install
bun run build
```

Then enable the plugin in the desktop app under **Settings > Extensions > Plugins** and approve its capability
(it asks for `server-rpc`, to call this plugin's server part). Rebuild after changing the desktop part
(`src/gui`, `src/shared`); the app asks again, because approval is tied to the file contents.

## Development

```bash
bun install          # once
bun run verify       # typecheck, Biome (lint + format), tests, GUI build
bun run format       # write Biome's formatting (spaces, single quotes)
```

The server and terminal parts run from the TypeScript source; only the desktop part needs `bun run build`.
`OUTLINE.md` explains how the code is organised.

## Options

| Option            | Default                                                    |                                                                                                                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model`           | required                                                   | `"provider/model"`; the default reviewer. Pick another per project in settings (space on **Reviewer model**). Keep it on the same provider as your chat model: only then are reviews priced and cached.                                                                                           |
| `messages`        | `10`                                                       | how many of your recent messages the reviewer sees                                                                                                                                                                                                                                                |
| `includeAgentsMd` | `true`                                                     | `true`/`false`, or `{ "global": true, "project": false }`                                                                                                                                                                                                                                         |
| `memory`          | `"auto"`                                                   | use the `.aim` memory: `"auto"` when the memory plugin's tools (`*aim_memory_*`) are registered, `true` always, `false` never. Without it the memory settings are hidden and nothing is read, so auto mode works on its own                                                                       |
| `includeMemory`   | `true`                                                     | same shape as `includeAgentsMd`; only applies when memory is in use                                                                                                                                                                                                                               |
| `memoryDir`       | `"~/.aim"`                                                 | global memory directory                                                                                                                                                                                                                                                                           |
| `memoryFile`      | `"memory-current.jsonl"`                                   | file name inside `.aim` directories                                                                                                                                                                                                                                                               |
| `yoloEdits`       | `true`                                                     | allow file edits inside the project without review                                                                                                                                                                                                                                                |
| `enabled`         | `true`                                                     | on/off at first start (the toggle is remembered after that)                                                                                                                                                                                                                                       |
| `review`          | `"auto"`                                                   | `"explain"` to still decide what would ask you but get a note on what each prompt does and how it could go wrong, `"auto"` (default) to let the reviewer decide, `"prompts"` to only review what would otherwise ask you (see [Review levels](#review-levels)). `"all"` is the old name of `auto` |
| `log`             | `true`                                                     | write decisions to `~/.local/state/opencode-auto-mode/decisions.jsonl` (latest 1000 kept; **Open log folder** in settings opens it)                                                                                                                                                               |
| `iconOnly`        | `false`                                                    | desktop: the start screen's top bar button shows only its icon (the text moves into the tooltip)                                                                                                                                                                                                  |
| `keybind`         | `"<leader>d"`                                              | opens the modal                                                                                                                                                                                                                                                                                   |
| `notify`          | `{ "toast": false, "push": false }`                        | which notification channels start on; the settings view and `/am notify` change them for good                                                                                                                                                                                                     |
| `alikeTools`      | `["shell", "execute", "webfetch", "read", "grep", "glob"]` | tools where "allow" means **allow alike** (reviewer-checked) instead of the whole tool. Wildcards work (`"github_*"`); `[]` makes every allow a whole-tool allow                                                                                                                                  |
| `policy`          | built in                                                   | `{ "trusted": [], "blocks": [], "exceptions": [] }` replaces the reviewer's rules                                                                                                                                                                                                                 |

The `includeAgentsMd`, `includeMemory`, `messages` and `review` options set the
defaults; the settings view changes them per project.

## Troubleshooting

- **"auto-mode hit an error, so you decide"**: a check crashed and was handed to
  you, as designed. The cause is in `plugin.log`.
- **After editing the plugin's files**, OpenCode reloads it while it runs. That
  can mix old and new code for a moment (errors, stale sidebar); restart
  OpenCode if anything looks off.
- **"Always allow" didn't stick**: press `a` in the modal to list your allows.
  If it's empty, the reply wasn't stored; `plugin.log` shows why.

## Files

- `decisions.jsonl` and `plugin.log` in `~/.local/state/opencode-auto-mode/`
- `OUTLINE.md` explains the code, for agents working on it

## License

MIT
