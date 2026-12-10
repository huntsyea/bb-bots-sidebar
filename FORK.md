# Fork notes

Local fork of [tobi/bb-bots-sidebar](https://github.com/tobi/bb-bots-sidebar).
`main` is our branch, pushed to `origin` ([huntsyea/bb-bots-sidebar](https://github.com/huntsyea/bb-bots-sidebar)).
The `upstream` remote is fetch-only (push is disabled).

- **Base:** upstream `v1.1.0` (`f239974`, BBP-90; previously `v1.0.0`)
- **Installed in BB from:** this directory (`bb plugin install <path>`)

## Compact mobile layout (BBP-88) — 2026-12-10

Built on `sync/BBP-88` from main `1353e48`. Frontend only: no RPC, schema,
stored-data or plugin-identity change. The only new client keys are the
per-browser `bots:panel-open-compact` preference and the host's transient
`data-bots-panel-fill` attribute.

Pattern: a **collapsed summary bar**, not an avatar strip. Folded, the Bots
panel is one 40px row (chevron, BOTS, bot count, "1 waiting · 2 working ·
1 unread"). Open, it fills the drawer and bb's thread list is hidden until it
folds, so the drawer always has one vertical scroll container. The avatar strip
was rejected: it drops the conversation trees, subtitles and owned projects,
moves every row action into a long-press, adds a horizontal scroller, and
would rewrite most of the AGENTS.md row contract. Sharing one scroller with
bb's list (moving the host inside it) was rejected because bb windows that
list and its sticky headers; extra content above them would offset both.

Gating: `COMPACT_LAYOUT_QUERY` (`(max-width: 767.98px), (pointer: coarse)`, the
same rule as bb's `isCompactViewport`) sets `data-compact` and switches the
layout. `TOUCH_TARGET_QUERY` (`(max-width: 767.98px), (any-pointer: coarse)`)
sets `data-touch-targets` for 40px sizing, so a hybrid touch laptop (fine
primary pointer, coarse any-pointer) keeps the desktop layout with
finger-sized controls. Every new CSS rule keys on one of those attributes or on
`data-bots-panel-fill`. On desktop the markup is identical
(snapshot captured from main before any change), and the live 1280×800 preview
matched main on every panel element's box, font, colours and spacing.

Contract differences on compact only (also in AGENTS.md): folded by default and
drawer-filling when open; + always visible; 40px targets; subtitles wrap to two
lines; unfinished conversation rows drop the inline complete/archive pair (the
long-press menu has Mark complete and Archive), while a completed row keeps its
box for one-tap undo.

Measured in the live shell at 390×844 with the candidate bundle swapped in
(writes blocked):

| | main | candidate |
|---|---|---|
| Bots panel, folded | 329px (always open) | 57px |
| Thread list height | 416px (356px with a bot unfolded) | 688px folded; hidden while Bots fill the drawer |
| Vertical scroll containers with a bot unfolded | 2 (panel at 45vh + thread list) | 1 |
| Panel targets under 40px | 18 folded / 25 open | 0 / 0 |

Review fixes (Codex NO-GO on `9314759`, thr_e2se6wrjfp):

| Finding | Fix |
|---|---|
| High: blank sidebar after switching to the full Bots provider while the compact panel was open (fill attribute kept, list hidden) | `fill` now requires the panel to be rendered (`host`, no full Bots list, compact, open); the effect clears the attribute on unmount and on every change; the CSS hide rule also skips any list containing `.bots-sidebar`. |
| Medium: hybrid touch laptops kept small controls | `TOUCH_TARGET_QUERY` with `any-pointer: coarse` drives `data-touch-targets`; size rules moved to it, layout rules stay on `data-compact`. |
| Medium: portaled menus under 40px | `TouchTargetsContext` gives the Create… dropdown and the bot/section context menus `data-touch-targets`; their items are 40px on touch only. BB's native conversation menu is its own bottom sheet on mobile (about 38px rows) and is not ours to style. |
| Medium: tests did not drive transitions | The matchMedia double fires `change` events; tests cover compact→desktop→compact resizes, undocking a hybrid laptop, the provider switch, a stale fill attribute, unmount, menu sizes, and the long-press menu actually completing and archiving the pressed row. |

Tests: `tests/mobile-layout.test.tsx` (16) covers the media query, the desktop
snapshot and shared preference, the folded bar and its summary, the
drawer-filling single scroller, the separate compact preference, 40px targets
(bar, Create…, +, bot and conversation disclosures, completed toggle, complete
box, rows and row links), the dropped inline pair, wrapped subtitles, and the
review transitions above. It stubs its own `localStorage`, so it also passes without
`--no-experimental-webstorage`.

Baselines on this host (Node v26.7.0): `npm test` passes 624/624 at main,
633/633 at `9314759` and 640/640 with the review fixes; bare `npx vitest run` fails the same 43 localStorage tests at main
and here. `bb plugin types --check` (the last step of `npm run check`) fails at
main and here with identical output, because the host now runs bb 0.52.0 /
SDK 0.6.255 against the fork's 0.6.216 pin. Repinning is a separate SDK task.

## Upstream 1.1.0 merge (BBP-90) — 2026-12-09

Merged `upstream/main` (`f239974`, release 1.1.0) into `sync/BBP-90` with a real
merge commit. Version is now 1.1.0; the fork keeps its own SDK pin and engines.

What came in: conversation completion (hover checkbox, "N completed" reveal),
auto-complete/auto-archive settings, auto-unfold on navigation and activity,
workflow runs as virtual children, the handoff rule, the thread bot picker with
"change bot" from the header and Info tab, the Info-tab bot prompt preview, and
the additive `thread_completion` / `thread_detached` tables.

Conflicts and how each was resolved:

| File | Resolution |
|---|---|
| `PLUGIN_OVERVIEW.md` | Upstream's tightened wording with the fork's requirements (BB 0.51.0, SDK 0.6.216). |
| `package.json` | Version 1.1.0 from upstream; kept `@get-bb/plugin-sdk` 0.6.216 and `bb >=0.51.0` / `bbPluginSdk >=0.6.216`. |
| `package-lock.json` | Regenerated with `npm install`, never hand-merged. |
| `contract.ts` | Union: the fork's `sidebar_mode_*` methods plus upstream's `thread_bot`, `thread_bot_prompt`, `conversation_set_bot`, `workflow_runs`, and the extended `bots_list` (`completions`, `detachedThreadIds`). |
| `server.ts` | Union: `createBotService` and the fork's sidebar-mode/instructions-preview imports alongside completion, workflow runs and handoff; `registerBotsCli` keeps the fork's deps object and adds `completionRecords`; `botService.validateLinks` and the fork's 4-argument `listBotConversations` at the new call sites. |
| `lib/bots-cli.ts` | Kept the fork's `defineCli` commands, settings gate, delete and approval flow; ported upstream's completed-aware default recipient (`mainConversationId` over `completionRecords`) into `bb bots list` and `bb bots message`. |
| `app.tsx` | Kept the fork's page-based editor and its `hooks/use-bot-data.ts` (upstream's inline hook and `BotEditor` dialog were deleted, as before); took upstream's completion, workflow, auto-unfold and thread-bot wiring. Row layout stayed the fork's (right-end count/chevron, inline complete + archive); see below. |
| `tests/*` (4 files) | Kept the fork's page-based expectations and adapted the fixture props upstream did not know (`experimental_scrollElement`, `workflow_runs` reads, completion-aware archive/row order). |

SDK 0.6.216 ports of upstream code:

| Upstream | Fork |
|---|---|
| `experimental_threadHeaderAction` + `PluginThreadHeaderActionProps` for the header bot picker (retired in 0.6.216; its documented replacement, a header thread action, cannot hold a picker). | A slim right-aligned `experimental_threadHeaderRow` (`ThreadBotHeaderRow`). The Info-tab row and prompt section keep their public slots. `tests/thread-bot-ui.test.tsx` pins the header row. |
| `isBusy` read `activity.activeGoalCount`, removed in 0.6.216. | The busy test covers live work, queued input, a pending question, workflows, background agents/commands and plan mode only. |
| Upstream `listBotConversations(bb, bot, resolveOwner)` (3 args). | The fork's 4-argument form (`store.owner` first) at every call site, including upstream's new `conversation_set_bot`. |
| Upstream rows led with a disclosure and showed archive in a pop-down below the complete box. | The fork keeps AGENTS.md's row contract: count and chevron at the RIGHT end, complete then the single inline archive button before them, no overlay menu, no leaf spacer. |
| Upstream `searchQuery` test props. | `experimental_scrollElement`, per the BBP-78 table. |

Defaults and data: auto-complete stays on at 72 h and auto-archive stays off
(upstream's defaults). `thread_completion` and `thread_detached` are appended
migrations; no existing bot row, `bot_state` row or project owner row is
rewritten, and nothing is migrated. `bb bots message` now defaults to the first
ordered root that is not completed, the same conversation the sidebar opens.

Codex review fixes after the merge (each with a regression test that failed first):

| Issue | Fix |
|---|---|
| Auto-archive only saw one bot's conversations, so a pinned/working/waiting child owned by another bot was archived by cascade. | The evaluator reads hidden rows too and skips a candidate while any descendant of the complete native subtree is pinned, busy, or waiting for input. |
| `listBotConversations` (BBP-57) ignored `thread_detached`, so moving a parent carried a "No bot" child to the new bot and cleared its marker. | The in-memory resolver takes the detachment lookup and stops its walk at a detached conversation; `bb bots list`'s activity walk stops there too. |
| `ownersByThread` ignored detachment, so the schedule completed a "No bot" conversation. | The completion walk stops at a detached conversation, so it and anything inheriting through it belong to no bot. |
| `routeNewThread` fell through to project-default routing, so a pending "No bot" conversation was rebound on its first message. | Routing returns early for a detached conversation, and the store's project-default binder refuses to bind or clear one. |
| Handoff placement worked only when the source was already in `threadOrder`, so a handoff of an older unordered conversation became main. | `adoptInherited` takes the branch's effective order and inserts the handoff in the source's slot, still preserving every stored entry. |
| The listing did not ask for hidden rows, so a pinned or working hidden descendant never reached the cascade check; the fake host also ignored `includeHidden`. | The listing passes `includeHidden: true`, and the fixture's `threads.list` stub filters hidden rows unless asked, like the SDK. |
| The cascade guard only refused pinned or busy descendants, so a child that was another bot's idle main, or an unfinished detached child, was archived with its parent. | A candidate is archived only when every descendant would itself be archivable: no bot's main, not pinned/busy/pending, and completed (or completed by its own bot's decision in this pass). Anything else skips and retries. |
| Rebuilding the order from the branch's roots dropped `threadOrder` entries of other branches when placing a handoff before an unordered source. | The placement merges: the handoff goes after the last already-ordered conversation preceding its source, still-unordered ones are pinned before it, and every existing entry keeps its position. |

Validation: `npm run typecheck`, `npm test` (623 tests in 60 files: 571 before the
merge, 611 after it, 12 regression tests for the two reviews) and
`bb plugin build .` pass in the isolated worktree. No plugin was reloaded or
installed and no live data was touched.

## Current requirements — 2026-12-06

`package.json` requires BB `>=0.51.0` and Plugin SDK `>=0.6.216` (BBP-78; BB
0.51.0 ships SDK 0.6.216). The SDK stays a devDependency: bb shims it at
runtime, so nothing about it belongs in the installed production tree. The
README states the same minimums; its Git install example still selects upstream.
This fork is installed from `/Users/huntsyea/Dev/bb-plugins/bb-bots-sidebar`.
The BBP-5 merge is now in `main`. The preparation results below are historical.

## Plugin SDK 0.6.216 (BBP-78)

Repinned from 0.6.79 and ported to the current contract. `npm run typecheck`,
`npm test`, `bb plugin build` and `bb plugin types --check` pass.

| SDK break in 0.6.216 | How the fork handles it |
|---|---|
| `experimental_useThreadActions`, `experimental_ThreadActionsMenu` and `experimental_ThreadActionsContextMenu` take `{ id }` and resolve the action target themselves; `PluginThreadActionTarget.environment` now also needs `status` and `hostLifecycle`. | The hand-built target is gone (`lib/thread-action-target.ts` deleted): rows pass their `PluginSidebarThread` straight through, and the unused `useArchiveThread` helper was removed. |
| `PluginSidebarThread` gained `parentNotifications` and `experimental_statusChangedAt`; `activity.goals` and the `goal` indicator were removed. | Fixture rows carry the new fields; `lib/conversations.ts` no longer lists the retired `goal` indicator, and the two parametrized cases for it are gone (541 → 539 tests before the adoption test below). |
| `PluginThreadListProps` dropped the deprecated `searchQuery` and requires `experimental_scrollElement`. | Every test mount passes `document.body` as the scroll element. |
| `PluginMentionSearchContext` requires `experimental_signal`. | The test context supplies an `AbortController` signal. |
| `ThreadResponse.runtime` requires `failure`; `ThreadListArgs.limit` is required. | CLI test rows pass `failure: null`; the backend fixture types its `threads.list` stub args locally. |
| The fake host withholds a thread event for a thread created inside a running `spawn`/`fork` call until that call returns, as bb does. | The backend fixture's `spawn` stub fires `thread.created` without awaiting it and tracks every delivery (`trackEvent`). `settleEvents` drains them and fails on any handler error; it runs after every `callRpc`/`runCli` that spawned, before a reload, and before teardown (`disposeHosts`). The lost-response test settles explicitly because its RPC rejects. |
| `@get-bb/plugin-sdk/testing`'s thread-action resolver receives `{ id }`, not the row. | `tests/sidebar-host.ts` reads the rendered row from `sidebarThreads` for its read/unread label. |

Adoptions that replaced hand-written code:

| Was | Now |
|---|---|
| The Bots page was registered inside `try`/`catch`, falling back to id `bots-visible` because 0.6.79 rejected `experimental_hideFromNavigation`. | One registration with `experimental_hideFromNavigation: true`; `tests/bots-page.test.tsx` pins it. |
| `~` in a host path was joined with `node:path` for the host's flavor. | `experimental_joinHostPath`. |
| `botInstructions` cut bot name, id, role, SOUL and memory with `String.slice`. | `experimental_sliceUtf16Head`, so a cut never splits a surrogate pair. |
| Title fallbacks read `displayTitle ?? title ?? titleFallback ?? "Untitled conversation"`. | The SDK-provided `displayTitle`. |

`SidebarConversationStatus` keeps its own precedence (pending input, then work,
then an unread error, then a draft, else the host's indicator) instead of
`experimental_resolveThreadStatus`: the SDK's order differs for an idle unread
thread with a draft, an unread failure with background work, an unread failure
waiting for input, and row statuses during work. `tests/conversation-status-glyph.test.tsx`
now pins the glyph or completion dot for every state, so a later adoption has
to keep those answers.

Not adopted, with reasons, are listed in the BBP-78 task report: lazy-loading
the Bots page needs a module split, and `experimental_showErrorToast`,
`experimental_useTabVisible` and `experimental_searchPickerOptions` would
change visible behaviour.

No user-visible behaviour changed in this upgrade.

## Our changes

| Change | Main files |
|---|---|
| Threads / Bots tabs above the sidebar list. They pin BB's `sidebar.threadListProvider`. Threads follows the list chosen in Settings → Appearance. The sidebar mode module (`createSidebarMode`) owns the remember-on-read rule, the `sidebar:code-provider` KV key and the revision-checked write; server.ts only maps `sidebar_mode_get/set` to it (BBP-54). | `components/sidebar-mode-tabs.tsx`, `lib/sidebar-mode.ts`, `sidebar_mode_*` in `server.ts` and `contract.ts` |
| The Bots list shows only bots. The unassigned Chats pane is opt-in ("Show unassigned chats" in the + menu). | `app.tsx` (`SHOW_CHATS_KEY`) |
| Plugin SDK 0.6.216 (BBP-78; 0.6.79 in BBP-34, and 0.6.49 needed BB ≥ 0.46.1). Row actions use BB's native context menu and archive action; navigation uses the public SDK. | `app.tsx`, `components/conversation-archive-button.tsx`, tests |
| `bb bots` manages bots: `show`, `create`, `update`, `projects join/leave/own/release`, `sections list/create/rename/delete`, `chat`, plus the existing `list` and `message`. Built with `defineCli`. | `lib/bots-cli.ts` |
| Bot writes (create, update, project roles, sections, visibility, starting conversations) live in one service shared by the sidebar RPCs, the CLI and the bots' own tools. | `lib/bot-service.ts`, `server.ts` |
| A bot change is checked as a whole before it runs (BBP-53, fixes BBP-47). `checkBotChange` returns the checked change or a coded refusal (`project_owned`, `invalid_name`, …). `applyBotChange` checks it, lets the caller confirm it, then checks again under the locks and writes. `bb bots create/update --dry-run` and the approval form both show the checked change. Updates name only the fields that change, plus one revision (`updatedAt`); the `bot_update` RPC keeps `expectedStateHashes` as an extra precondition. An update that changes nothing writes nothing. | `lib/bot-service.ts`, `lib/bots-cli.ts`, `lib/bot-change-approval.ts`, `tests/bot-service.test.ts` |
| "Agents may create bots" setting (Off / Ask / Allow, default Ask; stored name `agentBotChanges`) gates `create` and `update` from a BB thread; Ask shows an approval form in that thread. The bots CLI module defines the setting itself (BBP-54). | `bb.settings.define` and `authorize` in `lib/bots-cli.ts`, `components/bot-change-approval.tsx`, `lib/bot-change-approval.ts` |
| `listBotConversations` answers ownership in memory over the listed threads with `resolveOwner`'s rule and falls back to `resolveOwner` only for an unlisted ancestor (BBP-57). This removes about one `threads.get` per open thread from every reorder, drop-to-end assign and `bb bots message`. Offered upstream as [tobi/bb-bots-sidebar#8](https://github.com/tobi/bb-bots-sidebar/pull/8), the same change; drop this row once that merges and is synced. | `lib/bot-conversations.ts`, call sites in `server.ts` and `lib/bots-cli.ts`, `tests/bot-conversations.test.ts` |
| Deleting a bot (BBP-65): `bb bots delete <bot> [--dry-run] [--json]`, the `bot_delete` RPC and "Delete bot…" in the bot's menu, as a checked change in the bot write module. It is refused while the bot owns a project (`project_owned`) or a change approval for it is pending (`approval_pending`). An agent's delete always shows the approval form, even with Allow. Before anything is deleted, it writes `state/_deleted-bots/<bot-id>-<UTC stamp>.json` under the plugin data folder (format `bots-sidebar.deleted-bot` v1: the full stored record, bindings, legacy records and readable SOUL/MEMORY/settings) and reads it back. Deleting removes the bot's rows, bindings, starts and private records; its conversations stay as ordinary threads. The bot's own `state/<bot-id>/` export folder is left in place. No schema change. | `lib/bot-service.ts`, `lib/bot-export.ts`, `remove` in `lib/bot-store.ts`, `lib/bots-cli.ts`, `components/bot-delete-dialog.tsx`, `components/bot-change-approval.tsx`, `app.tsx`, `bot_delete` in `contract.ts`/`server.ts` |
| Read-only `instructions_preview({ botId, projectId })` RPC for Memory Lab (BBP-73, SPEC §8 H2). It returns `{ botId, projectId, mode, instructions, characters }`, where `instructions` comes from the same `botInstructions(bot, botProjectContext(...))` call the agent configure path makes, and `mode` is the project relationship (owner, member, unjoined, personal or legacy-home). It reads the stored record and the project list only, with no writes and no state preparation. An unknown ID returns `Bot not found: <id>` or `Project not found: <id>`. | `lib/instructions-preview.ts`, `instructions_preview` in `contract.ts`/`server.ts`, `tests/instructions-preview.test.ts` |
| Conversation completion is upstream's (BBP-90): complete and archive stay inline at the right edge before the count/chevron, completed rows leave the bot's list behind an "N completed" toggle, and auto-complete/auto-archive are plugin settings. The row keeps the fork's right-end disclosure rather than upstream's leading chevron. | `components/conversation-row-actions.tsx`, `components/conversation-complete-checkbox.tsx`, `lib/completion.ts`, `lib/completion-server.ts`, `lib/conversations.ts`, `style.css` |
| The thread bot picker is upstream's, in a slim header row and the Info-tab row, because SDK 0.6.216 retires the inline header-action slot. | `components/thread-bot-picker.tsx`, `thread_bot` / `thread_bot_prompt` / `conversation_set_bot` in `contract.ts`/`server.ts` |
| Workflow runs appear as virtual children of their starting conversation, and handoffs stay with the bot they continue (BBP-90). | `lib/workflow-runs.ts`, `lib/workflow-runs-server.ts`, `lib/handoff-source.ts`, `components/workflow-runs.tsx` |
| Bots is a collapsible panel above the thread list instead of a Threads / Bots tab pair (live since 2026-12-03, recorded in BBP-76). | `app.tsx`, `components/sidebar-mode-tabs.tsx`, `tests/sidebar-bots-panel.test.tsx` |
| Full-page bot editor (BBP-76). Edit and Create open a page at `/plugins/bots-sidebar/bots/<botId>[/<section>]` or `bots/new` instead of a modal, and Settings has a Bots section that lists bots and links there. One scrolling form: Identity, Instructions, Memory, Projects, New conversations, Advanced, Delete. Unsaved drafts stay in sessionStorage; a bot changed elsewhere is rebased per field and conflicts are shown. Frontend only: no RPC, schema or storage change. Creating a bot lands on its page rather than opening its first conversation. | `components/bots-page.tsx`, `lib/bot-draft.ts`, `lib/bots-page.ts`, `hooks/use-bot-data.ts`, `components/launch-preset-editor.tsx`, `components/ui/settings-section.tsx`, `components/ui/icon.tsx` (both vendored from bb's plugin registry, desktop-v0.51.0) |
| Tests run with `--no-experimental-webstorage`, so Node 26's global `localStorage` does not shadow jsdom's. | `package.json`, `tests/setup.ts` |
| Compact (phone / coarse-pointer) layout for the Bots panel (BBP-88): a folded one-row summary bar by default, a drawer-filling list with one scroll container when open, 40px targets (also on hybrid touch laptops and in portaled menus), wrapped subtitles, and no inline complete/archive on unfinished conversation rows. Desktop with a mouse is unchanged. See the BBP-88 section below. | `hooks/use-compact-layout.ts`, `components/bots-activity-summary.tsx`, `app.tsx`, `style.css`, `tests/mobile-layout.test.tsx` |

Keep the plugin id `bots-sidebar` and the KV key `sidebar:code-provider`. Changing either loses stored state.

## BBP-5 preparation — 2026-10-18

Merged upstream `ab0e490` and `d54ae23` on `sync/BBP-5` in the isolated
`../.worktrees/bb-bots-sidebar-BBP-5` worktree. Rollback point:
`df530b00eee5a9917307328d8895d15363520698`.

The merge keeps our tabs, opt-in Chats, management CLI, shared write service,
and agent approval controls. Launch-preset creation goes through that shared
service. SDK fixtures use upstream's native-action test host; Node 26 webstorage
protection and our test setup remain enabled.

Typecheck and build pass. Tests: 434 pass, 38 fail (472 total), compared with
416 pass, 37 fail in the `test-baseline-2026-10-18.md` attachment on BBP-7. All 37 baseline
failure names remain. The only added failure is:

- `tests/server.test.ts > private bot identities > persists launch presets privately and preserves them through older clients and reloads`

This new upstream test also fails on upstream `d54ae23` alone: `ENOENT` reading
the private `state/<bot-id>/bot.json` export. No baseline failure was removed.
The remaining 18 added tests pass. Live UI validation remains for approved reload.

BBP-14 resolved these failures: the SDK test host used the macOS temp path under
`/var`, a symlink to `/private/var`. Private exports correctly reject symlink
ancestors. The Vitest configuration now uses the real temp root for test workers;
production confinement checks are unchanged. The main baseline passes 453/453
tests; the merged branch passes 472/472, including launch-preset persistence.

Package engines require BB `>=0.46.1` and SDK `>=0.6.49`; the SDK dependency is
pinned to `0.6.49`. Build metadata confirms BB `0.46.1`, SDK `0.6.49`, and plugin
ID `bots-sidebar`.

The installed main checkout and its output remain untouched during preparation.
Before reloading, verify that no bot approval is pending and
use the single-outage reload below
under [ADR-0001](/Users/huntsyea/Dev/bb-plugins/docs/adr/0001-warden-reload-approval.md). Do not install from the worktree.

## Reload and rollback safety (BBP-15)

Since 2026-10-31, reloads of this fork need no approval from Hunter or Warden
(ADR-0007): the Manager runs them with the ADR-0001 safety steps and reports the
result to Warden afterwards. The script
never stops BB or its database writer. Its reload command disables only
bots-sidebar, backs up data, fast-forwards main, installs dependencies, builds,
and enables the plugin once to load the new output. Its separate backup command
disables and re-enables only bots-sidebar without changing code. Run it with
Bash, SQLite 3, Git, Node.js, and the BB CLI installed; reload also requires npm.
It requires explicit paths and has no live-data default.

Read-only inspection on 2026-10-18 found the live directory at
`/Users/huntsyea/.bb/plugins/bots-sidebar`, containing `data.db` and `state/`.
Recheck the installed source and data location before deployment. Backups contain
private bot state. Keep them outside Git checkouts and do not attach them to tasks.

### Before a reload

1. Follow Warden's reload order: model-profiles, cursor-sidebar, then bots-sidebar.
   Check that no bot approval is pending. Record main's commit and confirm that
   main can fast-forward to the reviewed `sync/<KEY>` branch. Record a fresh
   rollback commit; `df530b00eee5a9917307328d8895d15363520698` is the historical
   BBP-5 rollback point.
2. Validate the target ref with typecheck and the full test suite in an isolated
   worktree before the maintenance window. Confirm that the installed source is
   this main checkout, main is clean, bots-sidebar is enabled, no approval is
   pending, and no external process writes its data. Do not run concurrent
   backups, merges, builds, or plugin enable operations. Create an external backup
   root, then run from the installed main checkout:

   ```sh
   mkdir -p "$HOME/.bb/backups/bots-sidebar"
   bash "scripts/reload-safety.sh" reload "sync/<KEY>" \
     "$HOME/.bb/plugins/bots-sidebar" "$HOME/.bb/backups/bots-sidebar"
   ```

   The command runs this sequence in one outage:
   `bb plugin disable bots-sidebar` → SQLite backup and `state/` copy →
   backup integrity check → `git merge --ff-only <ref>` → `npm ci` →
   `npm run build` → `bb plugin enable bots-sidebar`.
   Enable loads the new code; do not run a second reload. BB and its database
   writer keep running. SQLite is authoritative; plugin isolation protects the
   separate state copy.

   Record the timestamped backup path printed before merge. The source database
   is opened read-only. The backup uses DELETE journal mode and needs no WAL
   sidecars. A zero exit status confirms the complete sequence, but does not
   replace the runtime checks below.
3. Verify main is at the intended ref. Check running status with `bb plugin list`,
   plugin logs, the bot list, private state, and conversation creation. Do not
   save launch presets until the update is stable. Report results to Warden.

If backup or merge fails, main stays at its original revision. If install, build,
or enable fails after a successful merge, main stays at the target revision;
dependencies or build output can be incomplete. There is no automatic code or
data rollback. The EXIT trap attempts to enable the plugin on every failure
after isolation starts, including INT/TERM. This can load old or incomplete
output after a failed build: check plugin status and logs, then repair or use
the rollback procedure below. If enable fails, the script exits with an error
and prints the manual recovery command. SIGKILL or host failure cannot run the
trap. An already-disabled plugin is rejected without changing its status.
Failed backup directories remain for inspection; do not use them.

For an approved backup without a deployment, use `backup DATA_DIR BACKUP_ROOT`.
It uses the same backup and cleanup logic and enables the plugin after the
integrity check. This command also causes a plugin outage.

### Roll back after a failed reload

First take another backup of the failed version's data:

```sh
bash "scripts/reload-safety.sh" backup \
  "$HOME/.bb/plugins/bots-sidebar" "$HOME/.bb/backups/bots-sidebar"
```

Then run `bb plugin disable bots-sidebar` before changing data. Keep only this
plugin disabled until the old code and compatible data are both in place. BB and
its database writer must keep running. Keep the safety script accessible from
the sync worktree. If the plugin cannot enable for backup, resolve that failure
before proceeding; do not bypass backup isolation.
Choose one data recovery method before reverting the code:

- **Keep current bot edits:** run `rollback-presets` with the recorded rollback
  revision against the disabled plugin's database, before restoring that code.
  Run it from the main checkout, which still has the script (BBP-67, ADR-0004).
  It strips launch presets **only when the target can't read them**:
  - If `03daa73` is not an ancestor of the target, it strips every preset,
    including JSON null.
  - Otherwise it bundles the target's own `contract.ts` from Git and parses the
    stored preset rows with the target's `metadataSchema`. It strips only the
    rows whose `launchPreset` that schema rejects.
  - If no row is rejected, it leaves every preset untouched and says so. Every
    rollback target since `03daa73` (including `f693a2e`, `d58746c`, `3c8d018`,
    `fb8e9b4` and `b8d94b2`) keeps real presets such as Frontier's.
  - It refuses, changing nothing, if the target is unknown or its schema can't be
    bundled or loaded; then decide by hand.
  - A strip runs in one transaction and prints the changed-row count. Use
    `--dry-run` first to see the decision.
  - Bots deleted since the backup stay deleted; their exports in
    `state/_deleted-bots/` remain the restore source.
  - Other fields and tables remain intact. A note is printed if the target's
    schema also rejects other fields; those need their own assessment.

  ```sh
  bash "scripts/reload-safety.sh" rollback-presets "<rollback revision>" \
    "$HOME/.bb/plugins/bots-sidebar/data.db" --dry-run
  bash "scripts/reload-safety.sh" rollback-presets "<rollback revision>" \
    "$HOME/.bb/plugins/bots-sidebar/data.db"
  ```

  `strip-launch-presets DATA_DB` remains as the unconditional manual strip; do
  not use it for a rollback to a target that reads presets.

- **Restore pre-update state:** with bots-sidebar disabled, preserve the entire
  current data directory in a separate recovery folder. Use SQLite `.restore` to restore the
  chosen backup's `data.db` into the target database, then replace `state/` with
  the matching backup copy. Then copy `state/_deleted-bots/` back from the
  preserved current folder: it holds the exports of bots deleted since the
  backup, and SQLite cannot regenerate it. Do not copy a database over active WAL sidecars or
  combine a database and state directory from different backups. This discards
  bot changes made since the backup. Verify `PRAGMA integrity_check` returns `ok`.

Only after `rollback-presets` or the restore, restore the recorded code revision in main,
run `npm ci` and `npm run build`, then run
`bb plugin enable bots-sidebar`. Verify the bot list, state, logs, and running
status. Report the rollback result to Warden. A code-only rollback to `df530b0`
or earlier is unsafe: the old strict metadataSchema rejects any `launchPreset`
key, including JSON null; `rollback-presets` strips for such targets. Private files are exports; after a strip, the
restored code regenerates them from SQLite when state is prepared. The exception
is `state/_deleted-bots/` (BBP-65): those exports are the only copy of deleted
bots, so never delete or overwrite that folder during recovery.

Validation used copies only: a read-only live backup contained five bots. Adding
a preset in a separate copy made main's unchanged `createBotStore().list()` throw;
stripping it restored exact equality with all five original decoded records.
The committed script test covers WAL backup, state copying, spaces/apostrophes in
paths, null/absent presets, repeat runs, unrelated fields/tables, and an unchanged
source database. No live strip, deployment, or reload was performed.

## Warden corrections — 2026-10-19 (BBP-17)

- Key presence is the compatibility test. Use
  `json_type(data,'$.launchPreset') IS NOT NULL` for every presence check. JSON
  null returns the text `null` from `json_type`, so it counts as present. On the
  read-only live check, Chief had a real preset and Warden had JSON null: two
  incompatible records for the strict schema in `df530b0`, the predecessor of
  `03daa73`, and earlier. Strip removes the top-level key for both values.
- Never suspend the BB server or its database writer for backup or rollback.
  That freezes every thread. The script disables only bots-sidebar around the
  DB/state copy and re-enables it afterward, including error cleanup. Do not run
  concurrent backups, plugin enable operations, or external writes during this
  interval. Disable/re-enable loads installed plugin output; use backup only in
  an approved maintenance window. This correction was tested with CLI stubs and
  temporary databases; the live plugin was not disabled or reloaded.

Read-only preset count (safe while the plugin runs):

```sh
bash "scripts/reload-safety.sh" count-launch-presets \
  "$HOME/.bb/plugins/bots-sidebar/data.db"
```

Tests cover real and null presets separately, source preservation, WAL backup,
plugin isolation during the copy, and cleanup after copy/database/CLI failures.
The implementation uses one cleanup function and the existing SQLite tools;
no runtime code or build output changes are required.

## Taking an upstream update

```sh
bash "/Users/huntsyea/Dev/bb-plugins/sync-forks.sh"
```

The root [sync-forks.sh](/Users/huntsyea/Dev/bb-plugins/sync-forks.sh)
fetches and reports upstream changes; it does not merge or deploy.
Prepare the selected upstream release in an isolated `sync/<KEY>` worktree.
Preserve the fork changes above, record the rollback commit, and validate the
candidate there. Report conflicts, results, and engine/SDK compatibility to Warden.
Follow the [Warden reload protocol (ADR-0001)](/Users/huntsyea/Dev/bb-plugins/docs/adr/0001-warden-reload-approval.md)
for approval, fast-forward, deployment order, and runtime checks. Use the
single-outage procedure above for an approved bots-sidebar deployment.
