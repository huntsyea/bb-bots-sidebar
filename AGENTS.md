# Independent Bots development

Work on `main` in the installed Bots Sidebar source checkout. Confirm its path
with `bb plugin list` before editing. Do not edit or reload older personal-workspace
worktrees. Build and reload `bots-sidebar` from this checkout; verify the installed
source before deploying. The owner requested private, ID-keyed state,
not bot-home projects or special execution directories. Explicit user-created
work projects are allowed, but never create a backing project for bot storage.
Keep all UX refinements intact.
A code-only downgrade is not a data rollback: preserve the plugin DB backup before
restoring an older metadata format.

Private state design: use the plugin SQLite database as the durable authority,
with private per-bot Markdown/JSON exports under its own data directory. Embed
identity/instructions/memory into agent context; tools infer bot ID from explicit
thread bindings. Bot chats use personal workspaces or explicit work projects;
new-chat defaults follow project ownership without changing storage location.
No new backing projects, no state files in user repositories. Preserve
existing conversation histories and track legacy home project IDs for compatibility.

## Plugin identity

- Runtime ID: `bots-sidebar`; package: `bb-plugin-bots-sidebar`; display name:
  Bots Sidebar. The sidebar heading can remain Bots.
- `bots` is another marketplace plugin's ID. Do not add a runtime alias or read
  its private directory/KV automatically. Our old local namespace was migrated
  explicitly with backups. Historical thread origin IDs remain unchanged; durable
  bindings identify our old conversations. New starts must use `bb.pluginId`.
- Keep native tool names, SQL table names, RPC names, and existing `bots:` client
  preference/composer-draft keys stable. They are not runtime plugin identities.

## Data and state contract

- A bot has its own ID/name/private state and many linked projects. Never infer identity,
  activity, visibility, or thread ownership from a linked project's ID.
- A work project may have exactly one owner, independently of its many members.
  Persist ownership in `bot_project_owners` with a unique project key. Owning
  implies membership; leaving releases ownership; releasing keeps membership.
  Never automatically promote an existing membership to ownership.
- Existing thread bindings win, then explicit server-issued bot-start tokens,
  then parent/fork context. Only otherwise default NEW project threads to its
  owner. Never reassign old history or capture threads created before a claim.
  Explicit bot starts and new inherited contexts join that bot to the work project
  without changing its owner. Personal/legacy-home projects cannot be owned.
  Unassigned conversations still belong in Chats. Preserve all main pointers.
- Preserve the first-turn dispatch binding before agent configuration; a
  fire-and-forget thread.created event alone is insufficient. Configuration
  lookups are read-only; they must not preempt an inherited binding + join.
- Legacy migration is snapshot-based and read-only for old projects. Keep old
  main pointers/history. Import v2 state from legacy homes once when available,
  preserving a cached fallback and warning if unavailable; never overwrite newer
  private state on a later retry.
- Bot state belongs to plugin storage, never a working repository. State writes
  use SQLite transactions and expected hashes/revisions. Markdown/JSON files are
  private exports, not a second write interface or runtime working directory.
- Editing a bot must not rename or relocate linked projects. Native tools act
  only on the current bot and should not expose storage paths to the agent.
- `bot_update_state` is the durable-write tool: always require target + action.
  Identity/set requires a fresh revision. Memory is at most 3000 characters on every
  write; append/forget operates on exact single-line facts. Memory overwrite requires
  content + expectedSha256 from a fresh read, and never retries whole-document bytes
  against a newer hash. Overflow errors explain read/condense/overwrite. Preserve
  older oversized memories for reading and explicit compaction; settings set/unset only changes selected top-level keys;
  project join/leave/own/release changes membership/ownership atomically, never
  project files or historical conversation bindings. Reapply semantic edits on bounded CAS
  retries, never retry stale whole-file bytes. No shared-memory scope or routines.

# Bots sidebar UX contract

Preserve the approved interaction model below. An older source snapshot once
reintroduced removed controls during development. Do not restore old snapshots
or reintroduce hover toolbars when making unrelated changes.

- Clicking a bot opens its first ordered top-level conversation, which unfolds the
  bot like any navigation into it. No special main UI: legacy main pointers remain
  compatibility data.
  A separate end chevron toggles the whole list and counts the top-level conversations
  it lists (completed ones stay behind the "N completed" toggle).
  Double-clicking the bot name/avatar also toggles the list; the first click
  retains normal navigation, without repeating it on the second click.
  Bots start collapsed. Viewing one of a bot's conversations, or the bot starting live
  work or waiting for input, unfolds it. Only those transitions expand; the user can fold
  it again, and it stays folded until the next transition. Dialog assignment never expands.
  Successful outside conversation drops immediately unfold the destination bot,
  then scroll the added conversation into view when the refreshed list renders.
  Explicit expansion shows all roots, including the former main. Children retain
  independent disclosure; reveal active ancestor paths only within an expanded bot.
- Drag above/below a sibling to reorder it, or use Move to top in its context menu.
  Dropping a Chat on a bot's avatar makes it first; the rest of the row atomically
  assigns and appends it. Highlight the two drop zones while dragging. Shift-drop places it
  first instead. Both unfold the destination. Dropping an existing root on its own
  bot row moves it first. Short row hints: Add to end / Make first; longer help
  belongs in the drag ghost. Use a single subtle row boundary and filled active
  zone, not nested outlines or dashed avatar borders. Hide the row + during dragging.
  Shift-drop retains nesting. Persist threadOrder privately in the plugin DB;
  manual order wins, unplaced roots/siblings follow newest-created first. Activity,
  unread state, pinning, and navigation never reshuffle them. No bot-root overflow.
  Do not change bindings, parents, projects, environments, or historical main
  pointers to reorder. Click target, activity badge, project defaults,
  and default bot-message destination use the same first visible root that is not
  completed (one rule, `mainConversationId`).
  Bot rows retain the bot name and role/title, followed by owned project names
  in the subtitle. Never substitute a conversation title or show member-only
  projects as owned. Keep this label stable when folding; truncate with full hover text.
- Counts/chevrons never navigate. No Topics/Main's children labels or divider.
  No multi-action hover overlay toolbars. Bot conversation rows show complete and then
  the one inline archive button at the right edge, revealed on hover/keyboard focus
  (always on touch) and reserving no width otherwise so titles get the full row. A
  completed row keeps its complete box visible so it can be undone. Archive never moves
  into a pop-down overlay. Chats rows show the inline hover archive button only. Both
  sit LEFT of the count/chevron. Keep controls outside the navigation link and prevent
  their clicks from navigating or toggling children. Use BB Button/Tooltip and
  the native archive action, which also archives child conversations.
- The Bots header has ONE + dropdown: Bot / Section / Project. Do not restore a
  separate + Section button or make + directly open the bot editor. Section creation
  is explicit and cancellable; standalone project creation must not create a bot.
  Portaled dropdown/context-menu Content needs `usePortalScopeProps()` so scoped
  plugin CSS applies. Highlight Radix `data-highlighted` for mouse and keyboard;
  keep disabled entries unhighlighted. Verify computed styles in the browser.
- Each bot row has ONE inline + before its list disclosure, shown on hover
  or keyboard focus and always available on touch. Reserve its width; no layout
  shift or overlay toolbar. Keep it separate from opening a conversation, disclosures, and
  bot reordering. Use BB Button/Tooltip. + and New conversation use an available
  owned project (owned first-conversation project first, then linked order), otherwise personal.
  Membership alone never chooses the default. Refresh ownership before opening;
  use the bot's configured host and preserve composer overrides after opening.
  Empty bots use the same ordinary new-conversation composer and ownership defaults.
- Bot settings (avatar, role, SOUL, section) belong in **Edit bot**. Menus are
  opened only by right-click/keyboard context-menu actions.
- Reorder bots and move them between sections by dragging; never add arrow
  controls back to the row. The null/default section is Main and has no sidebar
  heading. Preserve explicit custom sections. The Section dropdown includes
  Create New… (not a separate always-visible creation button).
- Keep Create/Edit compact: small avatar beside name/role, Bot / Context /
  Projects tabs, one logical file editor at a time, and a fixed visible
  Save/Cancel footer. Do not bring back the tall stretching avatar panel or stack
  all settings in one long form. Preserve drafts across tabs. Storage is private
  and automatic: no home path picker or custom-working-directory control.
  Projects shows only linked projects, Member / Owner roles, and an unlink action.
  Add existing… opens a searchable picker; New project… opens an inline work-project
  form with an explicit machine and folder browser. Keep it mounted across tabs.
  A conflicting owner is shown and disabled. Save desired linked/owned IDs together;
  retain drafts on conflict. Explicitly creating a project happens immediately,
  then drafts Owner membership for the bot's Save. Cancelling a bot must not delete
  an explicitly created project or discard its files; explain this in the UI.
- Bot context contains fixed guidance + SOUL.md + MEMORY.md (full compliant memory).
  Per-bot AGENTS.md is retired; preserve historical text as inactive private data,
  never inject it or offer it as an editable state file. Workspace AGENTS.md still applies.
- Edit bot is the single editor and is a page, not a dialog (BBP-76): nav panel
  `bots`, sub-path `<botId>[/<section>]` or `new`, plus a Bots section on the
  plugin's Settings page. One scrolling form with sections Identity, Instructions
  (SOUL.md), Memory (MEMORY.md), Projects, New conversations and Advanced
  (settings.json). Avatar click opens a compact appearance popover; one small dice
  button beside the avatar randomizes the draft. Do not restore the modal,
  separate Appearance/State tabs or a View bot state action. Draft rules live in
  `lib/bot-draft.ts`: drafts persist in sessionStorage only, and a bot changed
  elsewhere is rebased field by field with conflicts shown, never silently lost.
  Save all changed fields atomically with the original revision and per-file hashes;
  invalid JSON/conflicts keep every draft and never partially save identity/state.
- Avatars are ordered-dithered (4×4 Bayer) two-tone 3D solids: sphere, torus,
  capsule, cube, cone, or octahedron. `lib/dither.ts` is a pure renderer that emits
  SVG unit-square paths; never add canvas or DOM rendering (jsdom has no canvas).
  `BotIcon` uses `clamp(round(size/2), 10, 32)` cells so cells are whole pixels.
  Selected bots add a thin `--foreground` ring. Faces, eyes, expressions, and idle
  motion are never drawn again.
- Every bot has a chromatic shadow→highlight gradient: ten named presets plus
  custom Shadow and Highlight pickers in Edit bot. `solid` and `gradient` are
  OPTIONAL in `avatarSchema`; the legacy `color/shape/expression/motion` fields
  stay required and are still written (`color` follows the highlight). Stored bots
  derive both through `resolveDither()` at render time: never migrate or rewrite
  stored metadata. Solid mapping is sphere for round/blob/droplet, cube for
  squircle, capsule, cone for triangle, octahedron for hexagon, and torus for
  cloud. Legacy shapes and colours remain compatibility data; keep the Bloub MIT
  attribution in THIRD_PARTY_NOTICES.md.
- New bot drafts randomize solid, gradient, and the legacy fields ONCE. Existing
  bots and rerenders never reroll. Offer Randomize appearance explicitly. Presets
  and random defaults stay chromatic; no black/white/cream/gray (including
  migration fallbacks).
- Working bots shimmer through four dithered light frames with a CSS steps
  animation. Reduced motion shows frame 0 only with no animation.
- When a conversation finishes, the avatar pulses once (~1.4s scale plus a green
  or red glow) on a false→true unread transition, then keeps a solid green dot
  (done) or red dot (error) until the conversation is read. Mounting with
  notifications already unread never pulses. `hooks/use-notification-pulse.ts`
  owns the transition; the avatar wrapper sets `data-pulse` plus a key and clears
  it on animationend. Waiting takes precedence over working. Dots stay visible
  under reduced motion; animations stop.
- All three New conversation actions open the SAME native composer popup directly.
  Never restore a separate project pre-select/Continue screen. Use ownership-aware
  defaults for the generic new-chat action, the selected host's checkout for
  explicit project chat, and a fresh
  managed worktree for worktree chat. Use row context or the first conversation's still-linked
  project, then linked-first available fallback. The native project picker stays
  editable; hold seeds stable after opening so refreshes cannot reset user choices.
- New conversation in worktree ALWAYS seeds a fresh managed worktree with an
  explicit hostId (clicked conversation host, or first-conversation/default machine for bot menu).
  Do not reuse the clicked worktree or omit hostId: the host composer ignores a
  host environment seed without it. Keep draft keys distinct by worktree host and
  verify actual picker state. Preserve user overrides; unavailable hosts/sources
  may be reconciled by the host composer, never silently claim same-host success.
- Editors require an explicit Save click. Enter in text inputs must not submit;
  SOUL.md must accept normal newlines. The bot editor can create a section.
- The Bot tab includes New conversations. Persist optional launchPreset metadata with
  the same identity revision and atomic Save; omitted fields from older clients
  preserve it, null clears it. Native provider/model and permission pickers use
  the bot's selected host. Model/permission overrides are opt-in; existing bots
  inherit project defaults. A worktree preference changes only generic + starts
  in owned projects, never personal chats or explicit checkout/fork actions.
  Starter prompts seed empty drafts only. Capture all seeds on opening, never
  reapply them over submitted selections, and forward executionInputSources and
  provider-defined reasoning/service-tier values unchanged. New-chat presets
  do not apply to forks. Keep tests/public-sdk.test.ts passing.
- Do not restore Move main or Make main. Keep existing histories and legacy pointers.
- Keep the later additions: worktree composer, conversation/Chats menus and
  rename/archive, older unassigned Chats grouped under N Other, and status icons.
- Highlight the actual current chat with `[aria-current="page"]` styles (the
  Tailwind `aria-current:` variant only matches `true`). Child branches default
  closed. Put the child count and disclosure chevron at the RIGHT end (`6 ›`), not on
  the left; no disclosure spacers for leaf rows and never overlay toolbars. Upstream
  1.1.0 leads rows with a chevron and reserves a `.conversation-disclosure-slot` on
  leaves; the fork keeps its right-end rule (BBP-90). Workflow child rows may still
  use the leading slot. Selected rows use background highlighting only, without a
  left stripe. Reveal the current chat's ancestor path on navigation.
- The avatar's bottom-right activity badge reflects its FIRST conversation, not
  aggregate bot work. Small pulsing dots to its left count other working threads,
  including collapsed descendants; three slots maximum, with + and an exact-count
  tooltip on overflow. Keep an idle first conversation visually distinct from busy others.
  Waiting takes precedence over working; preserve unread errors, ignore archived
  activity, and disable all animation under reduced motion. Counts never navigate.
- Thread bot picker: every thread's header (a slim right-aligned `experimental_threadHeaderRow`,
  because SDK 0.6.216 retires the inline header-action slot and its header thread action
  cannot hold a picker) and Info tab (`experimental_threadInfoRow`, thread group) show its
  bot as a "No bot"/bot select, registered regardless of which thread list is active. The
  header row renders nothing when the thread has no bot (assign from the Info tab). This explicit user choice is the
  one place a conversation may move between bots (`conversation_set_bot`): its subtree
  in the old bot moves with it, the target joins a work project as Member, and main
  pointers stay. "No bot" writes `thread_detached`, which stops parent/fork inheritance
  everywhere — server routing, the client tree, `listBotConversations` (so moving a parent
  never carries it), the CLI's activity walk, scheduled completion, and the store's
  project-default binder — until an explicit assignment clears it. Routing never steals.
- Bot prompt preview: an Info tab section (`experimental_threadInfoSection`, group "0_bot",
  directly below the details rows) shows the bot's system-prompt additions via
  `thread_bot_prompt`, built by the same `botAgentConfiguration` as `bb.agents.configure`.
  Each block starts folded; never fork that text into a second formatter.
- Handoffs: a new top-level thread whose FIRST message is BB's native handoff
  (`Continue from @thread:<id>`) or the handoff plugin's `handoff-<id>-<ts>.md`
  attachment joins the continued thread's bot (at creation via `titleFallback`, or at
  first dispatch while `pending`), placed just before the continued root in
  `threadOrder` so a handoff of the main becomes main. For a bot with no manual order,
  the placement pins the conversations that already precede the continued one in the
  effective newest-first order, so a handoff of an older conversation never sorts to
  the top and becomes main. The insertion merges into the stored order, so ids of
  other branches (reordered children) keep their relative positions. Never reassign on later mentions,
  for non-pending threads, or from unassigned chats (project default applies instead).
- Workflows: live BB workflow runs appear as virtual child rows of the conversation that
  started them (after real children; not threads, no complete/archive). The source is
  the workflows plugin's hidden agent threads (`originPluginId: "workflows"`,
  `lifecycleOwnerThreadId` = owner, run name/id parsed from `titleFallback`); it
  archives finished agents, so only live agents are known. A run reveals its agent
  threads; viewing an agent unfolds its bot, owner, and run. A newly started run reveals
  itself once. A live run keeps its owner busy for completion and reopens it.
- Completion (plugin DB `thread_completion`, never BB thread state): a completed bot
  conversation leaves its bot's list. Live work, a pending question, queued input, or
  attention newer than completedAt reopens it; `thread.active`/`interaction.pending`/
  `thread.unarchived` clear the row and restart its idle clock. The viewed conversation
  always stays visible with its ancestors. Hidden completed trees appear behind a small
  "N completed" toggle below the expanded list. Manually completing covers the subtree;
  un-completing affects only that row. Working rows cannot be completed.
  The first ordered root that is not completed is the bot's main: click target, badge,
  defaults. Auto-complete (default on, 72 h / 3 days idle) and auto-archive (default off, N days
  after completion; 0 = immediately) are native plugin settings, run every 15 minutes, and
  never touch the main, pinned, or busy conversations. A parent auto-completes only after
  its whole subtree qualifies. Auto-archive only archives top-most fully completed subtrees,
  and only after checking the whole native subtree — hidden rows and children owned by
  another bot included — because native archive cascades. A candidate is archived only when
  every descendant would itself be archivable: no bot's main, not pinned, working, or waiting
  for input, and either completed or completed by its own bot's decision in the same pass.
  An unowned, detached, or other-bot conversation that is not complete keeps the whole
  subtree in place; the next pass retries.
- Completed conversation status is a green dot when unviewed, then a smaller gray
  dot after viewing—not a checkmark. Preserve working/waiting/error indicators.
- Unassigned Chats may be assigned through the dialog or dragged onto a bot row.
  Offer all bots, not only existing project members. Join a valid work project as
  Member atomically with the new binding; do not move the thread's project,
  environment, history or main pointers, and never steal existing associations.
  Personal chats need no membership. Keep legacy-home recovery rules.
  Conversation dragging is pointer-based within the sidebar: keep BB's split
  pointer handler, cancel on Escape/blur/unmount, and let drag-to-split take over
  outside the sidebar. Show a drop target/ghost, suppress click-through, preserve
  bot reorder dragging, and keep the assignment dialog for keyboard/touch.
- Chats is a collapsible, vertically resizable bottom section. Keep its size and
  collapsed state per client; the hidden-bot toggle belongs below the bot list,
  not in the Bots heading. Do not reintroduce the per-row activity dates.
- Compact layout (BBP-88): phone widths and coarse pointers only, from
  `COMPACT_LAYOUT_QUERY` in `hooks/use-compact-layout.ts` (bb's own
  `isCompactViewport` definition), which sets `data-compact` on `.bots-sidebar`.
  Touch sizing is separate: `TOUCH_TARGET_QUERY` adds `any-pointer: coarse`, so
  hybrid touch laptops keep the desktop layout but set `data-touch-targets`.
  Compact implies touch targets; mouse-only desktops set neither attribute.
  Every compact rule in style.css keys on one of those attributes or the panel
  host's `data-bots-panel-fill`; desktop markup and layout stay byte-for-byte the
  same (`tests/mobile-layout.test.tsx` snapshots it). Both queries follow resizes
  and pointer changes live. The panel starts folded to one
  full-width bar (chevron, BOTS, bot count, and "N waiting · N working · N unread"
  while folded) and remembers that choice under `bots:panel-open-compact`, apart
  from desktop's `bots:panel-open`. Open, it has no 45vh cap: it fills the drawer
  and hides bb's thread list until it is folded again, so the drawer has exactly
  one scroll container. Fill only while the panel actually renders: the full
  Bots provider (Settings → Appearance), unmounting, or leaving compact clears
  the attribute, and the CSS never hides a list that contains `.bots-sidebar`.
  Never nest a second scroller there or move the host into
  bb's windowed thread list. With touch targets every control is at least 40px;
  bot rows show + and the count/chevron side by side at 40px each. Portaled
  menus (Create…, bot and section menus) get `data-touch-targets` from
  `TouchTargetsContext` and 40px items; BB's native conversation menu is its own
  bottom sheet on mobile. On compact only, subtitles wrap to two lines and
  conversation rows drop the inline complete/archive pair (long-press opens the
  same menu with Mark complete and Archive); a completed row keeps its 40px box.
  Mobile type follows bb's 15px thread rows.
- Before reloading, run `npm run typecheck`, `npm test`, and `bb plugin build`.
  `tests/sidebar-ux.test.tsx` protects the approved interactions, not just markup.
  For visual changes also check the live UI on hover, menu open, and edit open.

## Screenshot privacy

- Tracked screenshots must use synthetic bots, projects, machines, and conversations.
  Never capture live private sidebars, chat content, identity, memory, or host labels.
  Crop to the component being illustrated and verify every image before committing.
- Keep original private audit evidence outside the repository. Replacing a tracked
  screenshot does not remove its earlier versions from Git history; inspect history
  separately before public publication.

## Bot coordination

- Use the public mention-provider API for @ completion. Search all bots by name,
  role, or stable ID without project/visibility filtering; @bots is discovery.
  Bound results and resolve IDs against current metadata at send time. A mention
  is a reference only: never send, create a main, reassign, join/own projects, or
  disclose private SOUL/memory/settings as a side effect.

- Agent context states its relationship to the current project (owner/member/unjoined),
  naming the owner when present. Personal and legacy-home chats are explicit exceptions.
  Configuration stays read-only; project state reads refresh the relationship.
- `bb bots list` exposes paginated public metadata, never private bot documents.
  `bb bots message` uses native `threads.send` with `queue-if-active` and the invoking
  `senderThreadId`. Default to the first visible ordered root that is not completed (the same
  root the sidebar navigates to); explicit reply threads must resolve to the recipient bot. Resolve sender identity from bindings/inheritance, not project ownership.
  Never forge a sender, auto-create a conversation, or change permissions/bindings to send.
- Frame messages as asynchronous agent coordination, not user approval. Include an exact
  sender-conversation reply command and discourage acknowledgement-only loops.
  Test delivery with the SDK fake host; never send unsolicited live test messages.
