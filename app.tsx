import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { DragEvent, PointerEvent as ReactPointerEvent, ReactElement } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useConversationDrop } from "./hooks/use-conversation-drop";
import { useConversationReorder } from "./hooks/use-conversation-reorder";
import {
  definePluginApp,
  experimental_THREAD_INFO_ROW_GROUPS,
  experimental_ThreadActionsContextMenu as ThreadActionsContextMenu,
  useSdk,
  useSidebarThreadShortcut,
  ThreadTitle,
  experimental_useSidebarThreadSplit,
  experimental_useSidebarThreads,
  useRpc,
  useBbNavigate,
  useBbContext,
} from "@get-bb/plugin-sdk/app";
import type {
  PluginSidebarThread,
  BbNavigate,
  PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import type { BotMetadata, BotSection, rpcContract } from "./contract";
import { orderedBotConversationTree, conversationOwners, conversationTree, isBusy, splitCompletedConversations } from "./lib/conversations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RenameConversationDialog } from "@/components/rename-conversation-dialog";
import { SidebarConversationStatus } from "@/components/sidebar-conversation-status";
import { BotActivityBadge, botUnreadNotifications } from "@/components/bot-activity-badge";
import { BotNotificationPulse } from "@/components/bot-notification-pulse";
import { ConversationArchiveButton } from "@/components/conversation-archive-button";
import { ConversationRowActions } from "@/components/conversation-row-actions";
import { useWorkflowRuns, useWorkflowRunsData, WorkflowRunRow, WorkflowRunsContext } from "@/components/workflow-runs";
import type { WorkflowRun } from "@/lib/workflow-runs";
import { BotNewConversationButton } from "@/components/bot-new-conversation-button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ResizableChats } from "@/components/resizable-chats";
import { useSidebarTabsHost } from "@/components/sidebar-mode-tabs";
import { modeForProvider } from "./lib/sidebar-mode";
import { BotChangeApprovalForm } from "@/components/bot-change-approval";
import { BotDeleteDialog } from "@/components/bot-delete-dialog";
import { BOT_CHANGE_APPROVAL_RENDERER } from "./lib/bot-change-approval";
import { ConversationDialog } from "@/components/conversation-dialog";
import type { ConversationTarget } from "@/components/conversation-dialog";
import { AssignConversationDialog } from "@/components/assign-conversation-dialog";
import * as ContextMenu from "@radix-ui/react-context-menu";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ProjectCreateDialog } from "./components/project-create-dialog";
import type { ProjectCreationActions } from "./components/project-create-form";
import { usePortalScopeProps } from "./lib/portal-scope";
import { conversationLaunchProjectId, ownedConversationProjectId, projectLaunchEnvironment, worktreeLaunchEnvironment, worktreeLaunchHostId } from "./lib/worktree-launch";
import { SidebarBotIcon } from "./components/sidebar-bot-icon";
import { useBotData, type ProjectOption } from "./hooks/use-bot-data";
import { BotsPage, BotsPageSidebar, BotsSettingsSection, useBotsPageTitle } from "./components/bots-page";
import { BotsActivitySummary } from "./components/bots-activity-summary";
import { TouchTargetsContext, useCompactLayout, useTouchTargets, useTouchTargetsAttribute } from "./hooks/use-compact-layout";
import { BOTS_PANEL_PATH, botSubPath, NEW_BOT_SUBPATH } from "./lib/bots-page";
import type { EditorSection } from "./lib/bot-draft";
import { ThreadBotHeaderRow, ThreadBotInfoRow, ThreadBotPromptSection } from "./components/thread-bot-picker";
import "./style.css";

const MENU_ITEM_CLASS = "bot-menu-item cursor-default select-none rounded-sm px-2 py-1.5 text-xs outline-none data-[disabled]:opacity-40";

function isPersonalOrLegacyHome(projectId: string, bot: BotMetadata, personalProjectId: string | null): boolean {
  return projectId === personalProjectId || projectId === bot.legacyHomeProjectId;
}

function availableWorkProjects(projects: ProjectOption[], bot: BotMetadata, personalProjectId: string | null): ProjectOption[] {
  const linked = new Set(bot.linkedProjectIds);
  const work = projects.filter((project) => !isPersonalOrLegacyHome(project.id, bot, personalProjectId));
  return [...work.filter((project) => linked.has(project.id)), ...work.filter((project) => !linked.has(project.id))];
}

function allowsConversationProject(projectId: string, bot: BotMetadata, personalProjectId: string | null, projects: ProjectOption[]): boolean {
  if (projectId === personalProjectId) return true;
  if (isPersonalOrLegacyHome(projectId, bot, personalProjectId)) return false;
  return bot.linkedProjectIds.includes(projectId) || projects.some((project) => project.id === projectId);
}

function TinyIcon({ name }: { name: "chevron" | "plus" | "edit" | "folder" | "hide" | "show" | "up" | "down" | "main" }) {
  return (
    <svg className="tiny-icon" aria-hidden="true" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {name === "chevron" ? <path d="m7 5 5 5-5 5" /> : null}
      {name === "plus" ? <path d="M10 4v12M4 10h12" /> : null}
      {name === "edit" ? <><path d="m4 14 1 2 2-1 8-8-3-3-8 8Z" /><path d="m10.5 5.5 3 3" /></> : null}
      {name === "folder" ? <path d="M2.5 6.5h6l1.5 2h7.5v7h-15v-9Zm0 0v-2h5l1.5 2" /> : null}
      {name === "hide" ? <><path d="M3 3l14 14" /><path d="M8.2 6.2A7.8 7.8 0 0 1 10 6c4.5 0 7 4 7 4a12 12 0 0 1-2.1 2.5M11.7 13.8A7.8 7.8 0 0 1 10 14c-4.5 0-7-4-7-4a12 12 0 0 1 2.1-2.5" /></> : null}
      {name === "show" ? <><path d="M3 10s2.5-4 7-4 7 4 7 4-2.5 4-7 4-7-4-7-4Z" /><circle cx="10" cy="10" r="2" /></> : null}
      {name === "up" ? <path d="m5 12 5-5 5 5" /> : null}
      {name === "down" ? <path d="m5 8 5 5 5-5" /> : null}
      {name === "main" ? <path d="M10 3.5 12 7l4 .7-2.8 2.9.5 4.1L10 13l-3.7 1.7.5-4.1L4 7.7 8 7l2-3.5Z" /> : null}
    </svg>
  );
}

type MenuItem = { label: string; action: () => void; disabled?: boolean };
function RowContextMenu({ children, items }: { children: ReactElement; items: MenuItem[] }) {
  const portalScope = usePortalScopeProps();
  const touchTargets = useTouchTargetsAttribute();
  return <ContextMenu.Root>
    <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
    <ContextMenu.Portal>
      <ContextMenu.Content {...portalScope} {...touchTargets} className="z-50 min-w-52 max-w-[calc(100vw-12px)] rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
        {items.map((item) => <ContextMenu.Item key={item.label} disabled={item.disabled} className={MENU_ITEM_CLASS} onSelect={item.action}>{item.label}</ContextMenu.Item>)}
      </ContextMenu.Content>
    </ContextMenu.Portal>
  </ContextMenu.Root>;
}

function ConversationContextMenu({ children, thread, items = [], dragging }: {
  children: ReactElement;
  thread: PluginSidebarThread;
  items?: MenuItem[];
  dragging?: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const sdk = useSdk();
  return <>
    <ThreadActionsContextMenu
      thread={thread}
      dragging={dragging}
      requestRename={() => setRenaming(true)}
      inline={items.map((item) => ({
        key: item.label,
        group: "00-bots",
        action: { label: item.label, icon: "MessageCircle", disabled: item.disabled, run: item.action },
      }))}
    >{children}</ThreadActionsContextMenu>
    {renaming ? <RenameConversationDialog title={thread.title ?? thread.titleFallback ?? "Untitled conversation"} onSave={async (title) => { await sdk.threads.update({ threadId: thread.id, title }); }} onClose={() => setRenaming(false)} /> : null}
  </>;
}

function useConversationBranch(threadId: string, activeThreadId: string | null, activePath: Set<string>) {
  const containsActive = threadId !== activeThreadId && activePath.has(threadId);
  const [expanded, setExpanded] = useState(containsActive);
  const childrenId = useId();
  const rowRef = useRef<HTMLAnchorElement>(null);
  // Other branches start closed. Reveal the active path on navigation, without
  // forcing it back open when the user deliberately collapses it afterwards.
  useEffect(() => { if (containsActive) setExpanded(true); }, [activeThreadId, containsActive]);
  useEffect(() => {
    if (threadId === activeThreadId) rowRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [threadId, activeThreadId]);
  return { expanded, toggle: () => setExpanded((current) => !current), reveal: () => setExpanded(true), childrenId, rowRef, containsActive };
}

/** A newly started workflow reveals its virtual row once; folding afterwards sticks. */
function useRevealLiveWorkflows(workflows: readonly WorkflowRun[], reveal: () => void) {
  const liveKey = workflows.filter((run) => run.status !== "idle").map((run) => run.key).join(" ");
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const fresh = liveKey.split(" ").filter((key) => key && !seen.current.has(key));
    for (const key of fresh) seen.current.add(key);
    if (fresh.length) reveal();
  }, [liveKey]);
}

/** The right edge of a row: child count and disclosure. Leaf rows draw nothing. */
function BranchToggle({ title, count, expanded, childrenId, onToggle }: { title: string; count: number; expanded: boolean; childrenId: string; onToggle: () => void }) {
  if (!count) return null;
  return <button type="button" className="conversation-disclosure" aria-label={`${expanded ? "Collapse" : "Expand"} children of ${title}`} aria-expanded={expanded} aria-controls={childrenId} title={`${count} ${count === 1 ? "child" : "children"}`}
    onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onToggle(); }}>
    <span className="text-[9px] tabular-nums" aria-hidden="true">{count}</span>
    <span className={expanded ? "rotate-90" : ""}><TinyIcon name="chevron" /></span>
  </button>;
}

type ReorderConversation = (threadId: string, targetThreadId: string, position: "before" | "after") => void;

interface CompletionControls { completed: ReadonlySet<string>; onChange: (thread: PluginSidebarThread, completed: boolean) => void }

function ThreadRow({ thread, siblings, childrenByParent, activePath, navigate, activeThreadId, onNavigate, onReorder, onNewInWorktree, onFork, onNest, reorderDrag, completion }: {
  completion: CompletionControls;
  thread: PluginSidebarThread; siblings: PluginSidebarThread[]; childrenByParent: Map<string, PluginSidebarThread[]>; activePath: Set<string>; navigate: BbNavigate; activeThreadId: string | null; onNavigate: () => void; onReorder: ReorderConversation; onNewInWorktree: (thread: PluginSidebarThread) => void; onFork: (thread: PluginSidebarThread) => void; onNest: (threadId: string, parentThreadId: string) => void; reorderDrag: ReturnType<typeof useConversationReorder>;
}) {
  const split = experimental_useSidebarThreadSplit(thread.id);
  const shortcut = useSidebarThreadShortcut(thread.id);
  const children = childrenByParent.get(thread.id) ?? [];
  const workflows = useWorkflowRuns().byOwner.get(thread.id) ?? [];
  const childCount = children.length + workflows.length;
  const branch = useConversationBranch(thread.id, activeThreadId, activePath);
  useRevealLiveWorkflows(workflows, branch.reveal);
  const title = thread.displayTitle;
  const completed = completion.completed.has(thread.id);
  const busy = isBusy(thread);
  const [dropPosition, setDropPosition] = useState<"before" | "after" | "inside" | null>(null);
  const position = (event: DragEvent) => {
    const bounds = event.currentTarget.querySelector(".thread-row")!.getBoundingClientRect();
    return event.clientY > bounds.top + bounds.height / 2 ? "after" : "before";
  };
  useEffect(() => {
    const clear = () => setDropPosition(null);
    window.addEventListener("dragend", clear); window.addEventListener("drop", clear); window.addEventListener("blur", clear);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") clear(); };
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("dragend", clear); window.removeEventListener("drop", clear); window.removeEventListener("blur", clear); window.removeEventListener("keydown", escape); };
  }, []);
  return <li data-thread-drop-target={thread.id} data-drop-position={reorderDrag.target?.id === thread.id ? reorderDrag.target.position : dropPosition} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropPosition(null); }} onDragOver={(event) => {
    if (!event.dataTransfer.types.includes("application/x-bb-thread-id")) return;
    event.preventDefault(); event.stopPropagation(); setDropPosition(event.shiftKey ? "inside" : position(event));
  }} onDrop={(event) => {
    if (!event.dataTransfer.types.includes("application/x-bb-thread-id")) return;
    event.preventDefault(); event.stopPropagation(); setDropPosition(null);
    const source = event.dataTransfer.getData("application/x-bb-thread-id");
    if (source && source !== thread.id) {
      if (event.shiftKey) onNest(source, thread.id);
      else onReorder(source, thread.id, position(event));
    }
  }}><ConversationContextMenu thread={thread} dragging={reorderDrag.drag?.threadId === thread.id} items={[
    { label: "New conversation in worktree…", action: () => onNewInWorktree(thread) },
    { label: "Fork in same environment…", action: () => onFork(thread) },
    { label: "Move to top", action: () => onReorder(thread.id, siblings[0]!.id, "before"), disabled: siblings[0]?.id === thread.id },
    { label: completed ? "Mark incomplete" : "Mark complete", action: () => completion.onChange(thread, !completed), disabled: !completed && busy },
  ]}>
    <div draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("application/x-bb-thread-id", thread.id); }} className="thread-row flex min-h-7 items-center rounded-md text-xs text-muted-foreground hover:bg-state-hover hover:text-foreground" aria-current={activeThreadId === thread.id ? "page" : undefined} data-active-descendant={!branch.expanded && branch.containsActive} data-completed={completed || undefined}>
      <a href={thread.href} {...split.splitProps} onPointerDown={(event) => { split.splitProps.onPointerDown?.(event); reorderDrag.begin(thread, event); }} ref={branch.rowRef} role="link" tabIndex={0} aria-current={activeThreadId === thread.id ? "page" : undefined} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); navigate.toThread(thread.id, { split: event.metaKey || event.ctrlKey }); onNavigate(); } }} data-sidebar-thread-shortcut-target="" data-sidebar-thread-id={thread.id} aria-keyshortcuts={shortcut?.ariaKeyshortcuts} className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 pr-1" onClick={(event) => { event.preventDefault(); navigate.toThread(thread.id, { split: event.metaKey || event.ctrlKey }); onNavigate(); }}>
        <SidebarConversationStatus thread={thread} /><span className="min-w-0 flex-1 truncate"><ThreadTitle threadId={thread.id} /></span>{shortcut ? <kbd className="shrink-0 rounded bg-muted px-1 text-[9px]">{shortcut.label}</kbd> : null}
      </a>
      <ConversationRowActions thread={thread} completed={completed} disabled={!completed && busy} onChange={(value) => completion.onChange(thread, value)} />
      <BranchToggle title={title} count={childCount} expanded={branch.expanded} childrenId={branch.childrenId} onToggle={branch.toggle} />
    </div>
  </ConversationContextMenu>{childCount ? <ul id={branch.childrenId} className="conversation-children" hidden={!branch.expanded}>{branch.expanded ? <>
    {children.map((child) => <ThreadRow key={child.id} thread={child} siblings={children} childrenByParent={childrenByParent} activePath={activePath} navigate={navigate} activeThreadId={activeThreadId} onNavigate={onNavigate} onReorder={onReorder} onNewInWorktree={onNewInWorktree} onFork={onFork} onNest={onNest} reorderDrag={reorderDrag} completion={completion} />)}
    {workflows.map((run) => <WorkflowRunRow key={run.key} run={run} activeThreadId={activeThreadId} navigate={navigate} onNavigate={onNavigate} />)}
  </> : null}</ul> : null}</li>;
}

function BotGroup({
  metadata,
  ownedProjectNames,
  threads,
  selected,
  activeThreadId,
  navigate,
  topicsVisible,
  onToggleTopics,
  onEdit,
  onVisibilityChange,
  onDelete,
  hidden,
  onOpenBot,
  onNavigate,
  onReorder,
  onNewInWorktree,
  onFork,
  onNest,
  onNewConversation,
  onNewInProject,
  hasWorkProjects,
  onDragStart,
  onDragEnd,
  dragging,
  conversationDropTarget,
  completions,
  onCompletedChange,
}: {
  completions: ReadonlyMap<string, number>;
  onCompletedChange: (thread: PluginSidebarThread, completed: boolean) => void;
  metadata: BotMetadata;
  ownedProjectNames: string[];
  threads: PluginSidebarThread[];
  selected: boolean;
  activeThreadId: string | null;
  navigate: BbNavigate;
  topicsVisible: boolean;
  onToggleTopics: () => void;
  onEdit: (section?: EditorSection) => void;
  onVisibilityChange: (hidden: boolean) => void;
  onDelete: () => void;
  hidden: boolean;
  onOpenBot: () => void;
  onNavigate: () => void;
  onReorder: ReorderConversation;
  onNewInWorktree: (thread?: PluginSidebarThread) => void;
  onFork: (thread: PluginSidebarThread) => void;
  onNest: (threadId: string, parentThreadId: string) => void;
  onNewConversation: () => void;
  onNewInProject: () => void;
  hasWorkProjects: boolean;
  onDragStart: (event: DragEvent) => void;
  onDragEnd: () => void;
  dragging: boolean;
  conversationDropTarget: "first" | "last" | null;
}) {
  const [showCompleted, setShowCompleted] = useState(false);
  const treeActiveId = useWorkflowRuns().ownerOf(activeThreadId) ?? activeThreadId;
  const split = useMemo(() => splitCompletedConversations(threads, completions, treeActiveId), [threads, completions, treeActiveId]);
  const treeThreads = showCompleted ? threads : split.shown;
  const { childrenByParent, activePath, roots } = useMemo(() => orderedBotConversationTree(treeThreads, metadata.threadOrder, treeActiveId), [treeThreads, metadata.threadOrder, treeActiveId]);
  // The click target, badge and protected main are the first conversation that is not completed.
  const shownRoots = useMemo(() => showCompleted ? orderedBotConversationTree(split.shown, metadata.threadOrder).roots : roots, [showCompleted, split.shown, metadata.threadOrder, roots]);
  const completion: CompletionControls = useMemo(() => ({ completed: split.completed, onChange: onCompletedChange }), [split.completed, onCompletedChange]);
  useEffect(() => { if (split.hiddenCount === 0) setShowCompleted(false); }, [split.hiddenCount]);
  const conversationsId = useId();
  const reorderDrag = useConversationReorder(threads, onReorder, onNest, metadata.id, roots[0]?.id);
  const dropToTop = conversationDropTarget === "first" || Boolean(reorderDrag.target?.botRow);
  const dropHint = conversationDropTarget === "first" ? "Make first" : conversationDropTarget === "last" ? "Add to end" : dropToTop ? "Drop to make top conversation" : null;
  const portalScope = usePortalScopeProps();
  const renderThread = (thread: PluginSidebarThread) => <ThreadRow key={thread.id} thread={thread} siblings={roots} childrenByParent={childrenByParent} activePath={activePath} navigate={navigate} activeThreadId={activeThreadId} onNavigate={onNavigate} onReorder={onReorder} onNewInWorktree={onNewInWorktree} onFork={onFork} onNest={onNest} reorderDrag={reorderDrag} completion={completion} />;
  const botSelected = selected || threads.some((thread) => thread.id === treeActiveId);
  const latest = shownRoots[0];
  const subtitle = [metadata.role, ownedProjectNames.join(", ")].filter(Boolean).join(" · ");
  const subtitleTitle = [metadata.role, ownedProjectNames.length ? `Owned projects: ${ownedProjectNames.join(", ")}` : ""].filter(Boolean).join(" · ");
  const { unreadDone, unreadError } = botUnreadNotifications(threads);
  return (
    <section className="project-group">
      <RowContextMenu items={[
        { label: "New conversation…", action: onNewConversation },
        { label: "New conversation in project…", action: onNewInProject, disabled: !hasWorkProjects },
        { label: "New conversation in worktree…", action: () => onNewInWorktree(), disabled: !hasWorkProjects },
        { label: topicsVisible ? "Collapse conversations" : "Expand conversations", action: onToggleTopics },
        { label: "Edit bot…", action: () => onEdit() },
        { label: "Add / manage projects…", action: () => onEdit("projects") },
        { label: hidden ? "Show in sidebar" : "Hide until activity", action: () => onVisibilityChange(!hidden) },
        { label: "Delete bot…", action: onDelete },
      ]}>
      <div className="project-row relative flex cursor-grab items-center rounded-lg px-1.5 aria-current:bg-state-active data-[hidden=true]:opacity-55 data-[dragging=true]:opacity-35 active:cursor-grabbing" aria-current={botSelected ? "page" : undefined} data-hidden={hidden} data-dragging={dragging} data-bot-drop-target={metadata.id} data-conversation-drop={Boolean(dropHint)} draggable onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={(event) => { if (event.detail < 2) onOpenBot(); }} onDoubleClick={(event) => { event.preventDefault(); onToggleTopics(); }}>
          <BotNotificationPulse unreadDone={unreadDone} unreadError={unreadError} dropActive={conversationDropTarget === "first"}>
            <SidebarBotIcon avatar={metadata.avatar} threads={threads} selected={botSelected} />
            <BotActivityBadge threads={threads} mainThreadId={latest?.id ?? null} />
          </BotNotificationPulse>
          <span data-bot-drop-append data-drop-active={conversationDropTarget === "last"} className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">{metadata.name}</span>
            </span>
            <span className="bot-subtitle block truncate text-[10px] leading-4 text-muted-foreground" title={dropHint ?? subtitleTitle}>{dropHint ?? subtitle}</span>
          </span>
        </button>
        <BotNewConversationButton name={metadata.name} onClick={onNewConversation} />
        <button type="button" className="conversation-disclosure" aria-label={`${topicsVisible ? "Collapse" : "Expand"} conversations for ${metadata.name}`} aria-expanded={topicsVisible} aria-controls={conversationsId} onClick={onToggleTopics}>
          <span className="text-[9px] tabular-nums" aria-hidden="true">{shownRoots.length || ""}</span>
          <span className={topicsVisible ? "rotate-90" : ""}><TinyIcon name="chevron" /></span>
        </button>
      </div>
      </RowContextMenu>
      <div id={conversationsId} role="group" aria-label={`Conversations for ${metadata.name}`} className="bot-topics" hidden={!topicsVisible}>
        {topicsVisible ? <ul>{roots.map(renderThread)}</ul> : null}
        {topicsVisible && split.hiddenCount ? <button type="button" className="completed-toggle" aria-pressed={showCompleted} onClick={() => setShowCompleted((current) => !current)}>
          {showCompleted ? `Hide ${split.hiddenCount} completed` : `${split.hiddenCount} completed`}
        </button> : null}
      </div>
      {reorderDrag.drag ? createPortal(<div {...portalScope} ref={reorderDrag.ghostRef} className="conversation-drag-ghost rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md" aria-hidden="true"><div className="truncate">{reorderDrag.drag.title}</div><div className="text-[10px] text-muted-foreground">{reorderDrag.target ? reorderDrag.target.botRow ? "Make top conversation" : reorderDrag.target.position === "inside" ? "Nest conversation" : "Reorder conversation" : "Drag above/below a sibling · Shift to nest"}</div></div>, document.body) : null}
    </section>
  );
}

function RecentRow({
  thread,
  childrenByParent,
  activePath,
  navigate,
  activeThreadId,
  onNavigate,
  onAssign,
  onConversationDrag,
  draggingThreadId,
}: {
  thread: PluginSidebarThread;
  childrenByParent: Map<string, PluginSidebarThread[]>;
  activePath: Set<string>;
  navigate: BbNavigate;
  activeThreadId: string | null;
  onNavigate: () => void;
  onAssign: (thread: PluginSidebarThread) => void;
  onConversationDrag: (thread: PluginSidebarThread, event: ReactPointerEvent<HTMLElement>) => void;
  draggingThreadId: string | null;
}) {
  const split = experimental_useSidebarThreadSplit(thread.id);
  const shortcut = useSidebarThreadShortcut(thread.id);
  const children = childrenByParent.get(thread.id) ?? [];
  const workflows = useWorkflowRuns().byOwner.get(thread.id) ?? [];
  const childCount = children.length + workflows.length;
  const branch = useConversationBranch(thread.id, activeThreadId, activePath);
  useRevealLiveWorkflows(workflows, branch.reveal);
  const title = thread.displayTitle;
  const detail = thread.environment?.branchName ?? thread.host?.name ?? "Personal conversation";
  return (
    <li>
      <ConversationContextMenu thread={thread} dragging={draggingThreadId === thread.id} items={[{ label: "Assign to bot…", action: () => onAssign(thread) }]}>
      <div className="recent-row flex min-h-6 items-center rounded-md px-1 hover:bg-state-hover" data-conversation-dragging={draggingThreadId === thread.id} aria-current={activeThreadId === thread.id ? "page" : undefined} data-active-descendant={!branch.expanded && branch.containsActive}>
      <a
        href={thread.href}
        {...split.splitProps}
        onPointerDown={(event) => { split.splitProps.onPointerDown?.(event); onConversationDrag(thread, event); }}
        ref={branch.rowRef}
        role="link"
        tabIndex={0}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); navigate.toThread(thread.id, { split: event.metaKey || event.ctrlKey }); onNavigate(); } }}
        data-sidebar-thread-shortcut-target=""
        data-sidebar-thread-id={thread.id} aria-keyshortcuts={shortcut?.ariaKeyshortcuts}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-0.5"
        aria-current={activeThreadId === thread.id ? "page" : undefined}
        onClick={(event) => {
          event.preventDefault();
          navigate.toThread(thread.id, { split: event.metaKey || event.ctrlKey });
          onNavigate();
        }}
      >
        <span className="flex size-5 shrink-0 items-center justify-center">
          <SidebarConversationStatus thread={thread} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[10px] font-medium leading-3 text-foreground"><ThreadTitle threadId={thread.id} /></span>{shortcut ? <kbd className="shrink-0 rounded bg-muted px-1 text-[9px]">{shortcut.label}</kbd> : null}
          </span>
          <span className="block truncate text-[8px] leading-[10px] text-muted-foreground">{detail}</span>
        </span>
      </a>
      <ConversationArchiveButton thread={thread} />
      <BranchToggle title={title} count={childCount} expanded={branch.expanded} childrenId={branch.childrenId} onToggle={branch.toggle} />
      </div>
      </ConversationContextMenu>
      {childCount ? <ul id={branch.childrenId} className="conversation-children" hidden={!branch.expanded}>{branch.expanded ? <>
        {children.map((child) => <RecentRow key={child.id} thread={child} childrenByParent={childrenByParent} activePath={activePath} navigate={navigate} activeThreadId={activeThreadId} onNavigate={onNavigate} onAssign={onAssign} onConversationDrag={onConversationDrag} draggingThreadId={draggingThreadId} />)}
        {workflows.map((run) => <WorkflowRunRow key={run.key} run={run} activeThreadId={activeThreadId} navigate={navigate} onNavigate={onNavigate} />)}
      </> : null}</ul> : null}
    </li>
  );
}

// Client preference: the Bots tab shows only bots unless the user opts back
// into the unassigned Chats pane (needed to drag existing threads onto bots).
const SHOW_CHATS_KEY = "bots:show-chats";
function storedShowChats() {
  try { return localStorage.getItem(SHOW_CHATS_KEY) === "true"; } catch { return false; }
}

/** Set when the list is embedded as the collapsible panel above BB's thread list. */
type BotsPanelControl = { open: boolean; onToggle: () => void; compact?: boolean };
function BotsSidebar({ activeThreadId, onNavigate, panel, isCompactViewport }: Pick<PluginThreadListProps, "activeThreadId" | "onNavigate"> & Partial<Pick<PluginThreadListProps, "isCompactViewport">> & { panel?: BotsPanelControl }) {
  // Phone widths and coarse pointers (BBP-88). Desktop renders exactly as before.
  const mediaCompact = useCompactLayout();
  const compact = panel ? Boolean(panel.compact) : mediaCompact || isCompactViewport === true;
  // Touch screens, hybrid laptops included, get 40px targets in either layout.
  const touch = useTouchTargets() || compact;
  const sidebar = experimental_useSidebarThreads();
  const navigate = useBbNavigate();
  const portalScope = usePortalScopeProps();
  const [conversation, setConversation] = useState<ConversationTarget | null>(null);
  const { rpc, bots, hosts, sections, projects, threadBindings, warnings, personalProjectId, projectOwners, completions, detachedThreadIds, loaded, error, refresh } = useBotData();
  const workflowRuns = useWorkflowRunsData();
  // A workflow agent thread is hidden; its starting conversation stands in for it in the tree.
  const treeActiveId = workflowRuns.ownerOf(activeThreadId) ?? activeThreadId;
  const [actionError, setActionError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<PluginSidebarThread | null>(null);
  const [showOtherChats, setShowOtherChats] = useState(false);
  const [showChats, setShowChats] = useState(storedShowChats);
  const toggleChats = (next: boolean) => {
    setShowChats(next);
    try { localStorage.setItem(SHOW_CHATS_KEY, String(next)); } catch { /* preference is best-effort */ }
  };
  const chatsOtherId = useId();
  const [showHidden, setShowHidden] = useState(false);
  const [addingSection, setAddingSection] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const projectActions: ProjectCreationActions = {
    onCreateProject: async (input) => { const project = await rpc.call("project_create", input); void refresh(); return project; },
    onBrowseProjects: (input) => rpc.call("project_browse", input),
  };
  const [sectionName, setSectionName] = useState("");
  const [sectionPending, setSectionPending] = useState(false);
  const [editingSection, setEditingSection] = useState<BotSection | null>(null);
  const [deletingBot, setDeletingBot] = useState<BotMetadata | null>(null);
  const [shownTopicBots, setShownTopicBots] = useState<Set<string>>(() => new Set());
  const sidebarElement = useRef<HTMLDivElement>(null);
  const [droppedConversation, setDroppedConversation] = useState<{ botId: string; threadId: string } | null>(null);
  useEffect(() => {
    if (!droppedConversation || !shownTopicBots.has(droppedConversation.botId)) return;
    const botRow = Array.from(sidebarElement.current?.querySelectorAll<HTMLElement>("[data-bot-drop-target]") ?? [])
      .find(row => row.dataset.botDropTarget === droppedConversation.botId);
    const threadRow = Array.from(botRow?.closest(".project-group")?.querySelectorAll<HTMLElement>("[data-sidebar-thread-id]") ?? [])
      .find(row => row.dataset.sidebarThreadId === droppedConversation.threadId);
    if (!threadRow) return;
    threadRow.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "instant" });
    setDroppedConversation(null);
  }, [droppedConversation, shownTopicBots, threadBindings, sidebar.threads]);
  const [draggedBotId, setDraggedBotId] = useState<string | null>(null);
  const preparing = useRef(false);
  const projectCatalog = JSON.stringify(sidebar.projects.map(({ id, name, isPersonal }) => [id, name, isPersonal]));
  const lastProjectCatalog = useRef(projectCatalog);
  useEffect(() => {
    if (lastProjectCatalog.current === projectCatalog) return;
    lastProjectCatalog.current = projectCatalog;
    void refresh();
  }, [projectCatalog, refresh]);
  const wakeups = useRef(new Set<string>());
  const owners = useMemo(() => conversationOwners(sidebar.threads, threadBindings, detachedThreadIds), [sidebar.threads, threadBindings, detachedThreadIds]);
  const assignmentRequests = useRef(new Set<string>());
  const conversationDrop = useConversationDrop((thread, value) => {
    const { botId, placeFirst } = JSON.parse(value) as { botId: string; placeFirst: boolean };
    run(async () => {
      await assignConversation(thread, botId, placeFirst);
      toast.success(`Conversation assigned to ${bots.find(bot => bot.id === botId)?.name ?? "bot"}`, {
        action: { label: "View", onClick: () => { navigate.toThread(thread.id); onNavigate(); } },
      });
    });
  }, (botId) => bots.some(bot => bot.id === botId), (_thread, element, _x, _y, shiftKey) => {
    const row = element.closest<HTMLElement>("[data-bot-drop-target]");
    const botId = row?.dataset.botDropTarget;
    if (!botId || !bots.some(bot => bot.id === botId)) return null;
    return JSON.stringify({ botId, placeFirst: shiftKey || Boolean(element.closest("[data-bot-drop-first]")) });
  });
  const outsideDropTarget = conversationDrop.drag?.botId
    ? JSON.parse(conversationDrop.drag.botId) as { botId: string; placeFirst: boolean } : null;
  const selectedBotId = treeActiveId ? owners.get(treeActiveId) : undefined;
  const threadsByBot = useMemo(() => {
    const result = new Map<string, PluginSidebarThread[]>();
    for (const thread of sidebar.threads) {
      const botId = owners.get(thread.id);
      if (!botId) continue;
      const group = result.get(botId) ?? []; group.push(thread); result.set(botId, group);
    }
    return result;
  }, [sidebar.threads, owners]);
  // Viewing a bot's conversation or new work in any of them unfolds the bot.
  // Only transitions expand it, so the user can still fold it afterwards.
  const activeOwner = treeActiveId ? owners.get(treeActiveId) : undefined;
  useEffect(() => {
    if (activeOwner) setShownTopicBots((current) => current.has(activeOwner) ? current : new Set([...current, activeOwner]));
  }, [activeThreadId, activeOwner]);
  const busyBotsKey = useMemo(() => [...threadsByBot].filter(([, threads]) => threads.some((thread) => !thread.isArchived && isBusy(thread))).map(([id]) => id).sort().join(" "), [threadsByBot]);
  const busyBots = useRef(new Set<string>());
  useEffect(() => {
    const next = new Set(busyBotsKey ? busyBotsKey.split(" ") : []);
    const started = [...next].filter((id) => !busyBots.current.has(id));
    busyBots.current = next;
    if (started.length) setShownTopicBots((current) => started.every((id) => current.has(id)) ? current : new Set([...current, ...started]));
  }, [busyBotsKey]);
  const lastActivityByBot = useMemo(() => new Map([...threadsByBot].map(([id, threads]) => [id, threads.reduce((latest, thread) => Math.max(latest, thread.updatedAt, thread.latestAttentionAt), 0)])), [threadsByBot]);
  const hiddenBots = bots.filter((bot) => bot.hiddenUntilActivity && (lastActivityByBot.get(bot.id) ?? 0) <= (bot.hiddenAt ?? Number.MAX_SAFE_INTEGER));
  const hiddenIds = new Set(hiddenBots.map((bot) => bot.id));
  // A bot needs neither a linked project nor a main conversation to be visible.
  const shownBots = bots.filter((bot) => showHidden || !hiddenIds.has(bot.id));
  const sectionGroups = [{ id: null as string | null, name: "Main" }, ...sections.map((section) => ({ id: section.id as string | null, name: section.name }))]
    .map((section) => ({ ...section, bots: shownBots.filter((bot) => (sections.some((entry) => entry.id === bot.sectionId) ? bot.sectionId : null) === section.id) }))
    .filter((section) => section.id !== null || section.bots.length > 0 || draggedBotId !== null);

  function reportError(cause: unknown) { setActionError(cause instanceof Error ? cause.message : String(cause)); }
  function run(action: () => Promise<unknown>) { setActionError(null); void action().catch(reportError); }
  function nestConversation(threadId: string, parentThreadId: string) {
    run(async () => { await rpc.call("conversation_nest", { threadId, parentThreadId }); await refresh(); });
  }

  function firstConversation(bot: BotMetadata) {
    const threads = (threadsByBot.get(bot.id) ?? []).filter((thread) => !thread.isArchived);
    return orderedBotConversationTree(splitCompletedConversations(threads, completions, null).shown, bot.threadOrder).roots[0];
  }
  const setCompleted = useCallback((thread: PluginSidebarThread, completed: boolean) => {
    setActionError(null);
    void rpc.call("conversation_complete", { threadId: thread.id, completed }).then(async () => {
      await refresh();
      if (completed) toast.success("Conversation completed", { action: { label: "Undo", onClick: () => { void rpc.call("conversation_complete", { threadId: thread.id, completed: false }).then(refresh, reportError); } } });
    }, reportError);
  }, [rpc, refresh]);

  async function assignConversation(thread: PluginSidebarThread, botId: string, placeFirst?: boolean) {
    if (owners.has(thread.id)) throw new Error("This conversation has already been assigned. Refresh and try again.");
    if (assignmentRequests.current.has(thread.id)) throw new Error("This conversation is already being assigned.");
    assignmentRequests.current.add(thread.id);
    try {
      await rpc.call("conversation_assign", { botId, threadId: thread.id, ...(placeFirst !== undefined ? { placeFirst } : {}) });
      if (placeFirst !== undefined) {
        // Reveal as soon as assignment succeeds, even if refreshing the list is slow.
        setShownTopicBots(current => new Set([...current, botId]));
        setDroppedConversation({ botId, threadId: thread.id });
      }
      await refresh();
    }
    finally { assignmentRequests.current.delete(thread.id); }
  }

  async function moveBot(botId: string, sectionId: string | null, beforeBotId: string | null) {
    const moved = bots.find((bot) => bot.id === botId); if (!moved) return;
    const groups = new Map<string | null, BotMetadata[]>();
    for (const bot of bots) {
      if (bot.id === botId) continue;
      const group = groups.get(bot.sectionId) ?? []; group.push(bot); groups.set(bot.sectionId, group);
    }
    const target = groups.get(sectionId) ?? [];
    const targetIndex = beforeBotId ? target.findIndex((bot) => bot.id === beforeBotId) : -1;
    target.splice(targetIndex < 0 ? target.length : targetIndex, 0, { ...moved, sectionId });
    groups.set(sectionId, target);
    const sectionOrder: Array<string | null> = [null, ...sections.map((section) => section.id)];
    for (const key of groups.keys()) if (!sectionOrder.includes(key)) sectionOrder.push(key);
    const placements = sectionOrder.flatMap((key) => groups.get(key) ?? []).map((bot) => ({ botId: bot.id, sectionId: bot.sectionId }));
    await rpc.call("bots_reorder", { bots: placements }); refresh();
  }
  async function addSection() {
    const value = sectionName.trim(); if (!value || sectionPending) return; setSectionPending(true);
    try { await rpc.call("section_create", { name: value }); setSectionName(""); setAddingSection(false); refresh(); } finally { setSectionPending(false); }
  }



  useEffect(() => {
    for (const metadata of bots) {
      if (!metadata.hiddenUntilActivity) { wakeups.current.delete(metadata.id); continue; }
      if (metadata.hiddenAt === null || wakeups.current.has(metadata.id)) continue;
      if ((lastActivityByBot.get(metadata.id) ?? 0) <= metadata.hiddenAt) continue;
      wakeups.current.add(metadata.id);
      rpc.call("visibility_set", { botId: metadata.id, hiddenUntilActivity: false }).then(
        refresh,
        (cause) => { wakeups.current.delete(metadata.id); reportError(cause); },
      );
    }
  }, [bots, lastActivityByBot, refresh, rpc]);

  async function openBotConversation(bot: BotMetadata) {
    if (preparing.current) return;
    preparing.current = true;
    try {
      let prepared = await rpc.call("bot_prepare", { botId: bot.id });
      let personalId = personalProjectId;
      let ownedProjectId: string | null = null;
      {
        // Refresh ownership at the action boundary, then keep the composer seed
        // stable. Later realtime updates must not reset the user's choices.
        const snapshot = await refresh();
        if (!snapshot) throw new Error("Could not read current project roles. Try again.");
        const current = snapshot.bots.find(entry => entry.id === bot.id);
        if (!current) throw new Error("Bot no longer exists.");
        if (current.updatedAt >= prepared.updatedAt) prepared = current;
        personalId = snapshot.personalProjectId;
        ownedProjectId = ownedConversationProjectId({ bot: prepared, projects: snapshot.projects, owners: snapshot.projectOwners ?? [], personalProjectId: personalId, main: firstConversation(prepared) });
      }
      if (!prepared.stateReady) throw new Error("The bot’s private state could not be prepared. Try again.");
      if (ownedProjectId) {
        const worktree = prepared.launchPreset?.workspace === "worktree";
        setConversation({ bot: prepared, kind: worktree ? "worktree" : "project", projectId: ownedProjectId, environment: worktree ? worktreeLaunchEnvironment(prepared.hostId) : projectLaunchEnvironment(prepared.hostId), makeMain: false });
        return;
      }
      if (!personalId) throw new Error("BB’s personal project is not available. Refresh and try again.");
      setConversation({ bot: prepared, kind: "bot", projectId: personalId, environment: { type: "host", hostId: prepared.hostId, workspace: { type: "personal" } }, makeMain: false });
    } finally { preparing.current = false; }
  }

  // Bots are created and edited on their own page (components/bots-page.tsx).
  function editBot(bot: BotMetadata, section?: EditorSection) {
    navigate.toPluginPanel(BOTS_PANEL_PATH, { subPath: botSubPath(bot.id, section) });
    onNavigate();
  }
  function createBot() {
    setAddingSection(false);
    navigate.toPluginPanel(BOTS_PANEL_PATH, { subPath: NEW_BOT_SUBPATH });
    onNavigate();
  }

  function openLinked(bot: BotMetadata, kind: "project" | "worktree", thread?: PluginSidebarThread) {
    const workProjects = availableWorkProjects(projects, bot, personalProjectId);
    const main = firstConversation(bot);
    const preferredMain = main && bot.linkedProjectIds.includes(main.projectId) ? main : undefined;
    const projectId = conversationLaunchProjectId(workProjects, thread, preferredMain);
    if (!projectId) {
      toast.message("Choose a work project for this conversation.", { description: "Link one under Projects, then start the conversation." });
      editBot(bot, "projects"); return;
    }
    const hostId = worktreeLaunchHostId(bot, thread, main);
    const environment = kind === "project" ? projectLaunchEnvironment(hostId) : worktreeLaunchEnvironment(hostId);
    setConversation({ bot, kind, projectId, environment, makeMain: false });
  }

  function openFork(bot: BotMetadata, source: PluginSidebarThread) {
    const environmentId = source.environment?.id;
    if (!environmentId) { setActionError("This conversation has no reusable environment."); return; }
    setConversation({ bot, kind: "fork", projectId: source.projectId, environment: { type: "reuse", environmentId }, makeMain: false, sourceThreadId: source.id });
  }

  async function openBot(bot: BotMetadata) {
    const first = firstConversation(bot);
    if (first) { navigate.toThread(first.id); onNavigate(); }
    else await openBotConversation(bot);
  }

  const chatsTree = useMemo(() => conversationTree(
    sidebar.threads.filter((thread) => !owners.has(thread.id)),
    null, treeActiveId, 8,
  ), [sidebar.threads, owners, treeActiveId]);
  const renderChat = (thread: PluginSidebarThread) => <RecentRow key={thread.id} thread={thread} childrenByParent={chatsTree.childrenByParent} activePath={chatsTree.activePath} navigate={navigate} activeThreadId={activeThreadId} onNavigate={onNavigate} onAssign={setAssigning} onConversationDrag={(row, event) => { if (!owners.has(row.id) && !assignmentRequests.current.has(row.id)) conversationDrop.begin(row, event); }} draggingThreadId={conversationDrop.drag?.threadId ?? null} />;
  return (
    <WorkflowRunsContext.Provider value={workflowRuns}>
    <TouchTargetsContext.Provider value={touch}>
    <TooltipProvider>
    <div ref={sidebarElement} className={panel ? compact
      // Compact: no 45vh cap and no second scroll area. Collapsed, it is one bar;
      // open, it takes the drawer's height and its list is the only scroller.
      ? "bots-sidebar bots-sidebar-panel flex min-h-0 flex-1 flex-col overflow-hidden px-1.5 pb-1"
      : "bots-sidebar bots-sidebar-panel flex max-h-[45vh] min-h-0 flex-col overflow-hidden px-1.5 pb-1"
      : "bots-sidebar flex h-full min-h-0 flex-col overflow-hidden px-1.5 pb-1.5"} data-conversation-dragging={Boolean(conversationDrop.drag)} data-compact={compact ? "true" : undefined} data-touch-targets={touch ? "true" : undefined}>
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {sidebar.status === "loading" || !loaded ? <p className="px-2 py-4 text-sm text-muted-foreground">Loading bots…</p> : null}
        {sidebar.status === "error" || error || actionError ? <p role="alert" className="px-2 py-3 text-xs text-destructive">{actionError ?? error ?? "Could not load the sidebar."}</p> : null}
        {warnings.map((warning, index) => <p key={`${index}:${warning}`} role="status" className="px-2 py-1 text-xs text-muted-foreground">{warning}</p>)}
        <div className={compact ? "bots-panel-header flex items-center justify-between gap-1 px-1.5 pb-1" : "flex items-center justify-between px-1.5 pb-1"}>
          {panel && compact ? (
            // One full-width bar: the bot count and, while folded, who needs you.
            <button type="button" className="bots-panel-toggle flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-muted-foreground hover:bg-state-hover hover:text-foreground" aria-expanded={panel.open} onClick={panel.onToggle}>
              <span className={`transition-transform ${panel.open ? "rotate-90" : ""}`}><TinyIcon name="chevron" /></span>
              <span className="bots-panel-label">Bots</span>
              {loaded ? <span className="bots-panel-count tabular-nums">{bots.length}</span> : null}
              {panel.open ? null : <BotsActivitySummary threadsByBot={threadsByBot} />}
            </button>
          ) : panel ? (
            <button type="button" className="bots-panel-toggle -ml-1 flex h-5 items-center gap-1 rounded px-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground hover:bg-state-hover hover:text-foreground" aria-expanded={panel.open} onClick={panel.onToggle}>
              <span className={`transition-transform ${panel.open ? "rotate-90" : ""}`}><TinyIcon name="chevron" /></span>Bots
            </button>
          ) : <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Bots</span>}
          <DropdownMenu.Root><DropdownMenu.Trigger asChild><button type="button" className={compact ? "bots-create flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-state-hover" : "flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-state-hover"} aria-label="Create…" title="Create…"><TinyIcon name="plus" /></button></DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content {...portalScope} {...(touch ? { "data-touch-targets": "true" } : {})} align="end" sideOffset={4} aria-label="Create" className="z-50 min-w-36 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
            <DropdownMenu.Item className={MENU_ITEM_CLASS} onSelect={createBot}>Bot</DropdownMenu.Item>
            <DropdownMenu.Item className={MENU_ITEM_CLASS} onSelect={() => setAddingSection(true)}>Section</DropdownMenu.Item>
            <DropdownMenu.Item className={MENU_ITEM_CLASS} onSelect={() => { setAddingSection(false); setCreatingProject(true); }}>Project</DropdownMenu.Item>
            {panel ? null : <>
              <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
              <DropdownMenu.CheckboxItem className={MENU_ITEM_CLASS} checked={showChats} onCheckedChange={toggleChats}>Show unassigned chats</DropdownMenu.CheckboxItem>
            </>}
          </DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>
        </div>
        {panel && !panel.open ? null : <>
        {addingSection ? <form className="mb-2 flex gap-1 px-1.5" onSubmit={(event) => event.preventDefault()}><Input autoFocus className="h-7 min-w-0 text-xs" aria-label="Section name" value={sectionName} maxLength={80} onChange={(event) => setSectionName(event.target.value)} placeholder="Section name" /><Button type="button" size="sm" className="h-7 px-2" disabled={!sectionName.trim() || sectionPending} onClick={() => run(addSection)}>Add</Button><button type="button" className="px-1 text-xs text-muted-foreground" aria-label="Cancel section creation" disabled={sectionPending} onClick={() => setAddingSection(false)}>Cancel</button></form> : null}
        <div className="space-y-2">
          {sectionGroups.map((section) => <section key={section.id ?? "unassigned"} className="bot-section rounded-md" data-section-id={section.id ?? "unassigned"} onDragOver={(event) => { if (draggedBotId) event.preventDefault(); }} onDrop={(event) => { event.preventDefault(); if (draggedBotId) run(() => moveBot(draggedBotId, section.id, null)); setDraggedBotId(null); }}>
            {section.id !== null ? <RowContextMenu items={[
              { label: "New section…", action: () => setAddingSection(true) },
              ...(section.id ? [
                { label: "Rename section…", action: () => setEditingSection(sections.find((entry) => entry.id === section.id) ?? null) },
                { label: "Delete section", action: () => { if (window.confirm(`Delete “${section.name}”? Its bots will move to Main.`)) void rpc.call("section_delete", { sectionId: section.id! }).then(refresh); } },
              ] : []),
            ]}><div className="px-1.5 pb-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground" tabIndex={0}>{section.name}</div></RowContextMenu> : null}
            {section.id === null && section.bots.length === 0 && draggedBotId ? <div className="rounded border border-dashed border-border px-2 py-2 text-[10px] text-muted-foreground">Move to Main</div> : null}
            <div className="space-y-px">{section.bots.map((metadata, index) => {
              const botId = metadata.id;
              const botThreads = (threadsByBot.get(botId) ?? []).filter((thread) => !thread.isArchived);
              return <div key={botId} onDragOver={(event) => { if (draggedBotId && draggedBotId !== botId) event.preventDefault(); }} onDrop={(event) => {
                event.preventDefault(); event.stopPropagation();
                const bounds = event.currentTarget.querySelector(".project-row")?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
                const beforeBotId = event.clientY > bounds.top + bounds.height / 2 ? section.bots[index + 1]?.id ?? null : botId;
                if (draggedBotId && draggedBotId !== botId) run(() => moveBot(draggedBotId, section.id, beforeBotId));
                setDraggedBotId(null);
              }}><BotGroup metadata={metadata} threads={botThreads} selected={botId === selectedBotId} activeThreadId={activeThreadId} navigate={navigate} topicsVisible={shownTopicBots.has(botId)}
                ownedProjectNames={projectOwners.filter(owner => owner.botId === botId).map(owner => projects.find(project => project.id === owner.projectId)?.name ?? "Unavailable project")}
                onToggleTopics={() => setShownTopicBots((current) => { const next = new Set(current); if (next.has(botId)) next.delete(botId); else next.add(botId); return next; })}
                onEdit={(section) => editBot(metadata, section)} hidden={hiddenIds.has(botId)}
                onVisibilityChange={(hiddenUntilActivity) => run(() => rpc.call("visibility_set", { botId, hiddenUntilActivity }).then(refresh))}
                onDelete={() => setDeletingBot(metadata)}
                onOpenBot={() => run(() => openBot(metadata))}
                onReorder={(threadId, targetThreadId, position) => run(async () => { await rpc.call("conversation_reorder", { botId, threadId, targetThreadId, position }); await refresh(); })}
                onNewConversation={() => run(() => openBotConversation(metadata))}
                onNewInProject={() => openLinked(metadata, "project")}
                hasWorkProjects={availableWorkProjects(projects, metadata, personalProjectId).length > 0}
                onNewInWorktree={(thread) => openLinked(metadata, "worktree", thread)}
                onFork={(thread) => openFork(metadata, thread)} onNest={nestConversation}
                onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", botId); setDraggedBotId(botId); }}
                onDragEnd={() => setDraggedBotId(null)} dragging={draggedBotId === botId} conversationDropTarget={outsideDropTarget?.botId === botId ? outsideDropTarget.placeFirst ? "first" : "last" : null} onNavigate={onNavigate}
                completions={completions} onCompletedChange={setCompleted} /></div>;
            })}</div>
          </section>)}
        </div>
        {loaded && bots.length === 0 ? (
          <button type="button" className="mt-2 flex w-full flex-col items-center rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground hover:bg-state-hover hover:text-foreground" onClick={createBot}>
            <span className="mb-2 flex size-9 items-center justify-center rounded-lg bg-muted"><TinyIcon name="folder" /></span>
            Create your first bot
          </button>
        ) : null}
        {hiddenBots.length ? <div className="bots-list-footer px-1.5 pt-2">
          <button type="button" className="bots-hidden-toggle h-5 rounded px-1.5 text-[9px] text-muted-foreground hover:bg-state-hover" aria-pressed={showHidden} onClick={() => setShowHidden((current) => !current)}>{hiddenBots.length} hidden</button>
        </div> : null}
        </>}
      </div>
      {showChats && !panel ? <ResizableChats activeChatId={treeActiveId && !owners.has(treeActiveId) ? treeActiveId : null} onNewChat={() => {
        navigate.toCompose({ ...(personalProjectId ? { projectId: personalProjectId } : {}), focusPrompt: true });
        onNavigate();
      }}>
        <ul>
          {chatsTree.recent.map(renderChat)}
          {chatsTree.other.length ? <li><button type="button" className="flex min-h-7 w-full items-center gap-1 rounded-md px-1 text-left text-[10px] text-muted-foreground hover:bg-state-hover" aria-expanded={showOtherChats} aria-controls={chatsOtherId} onClick={() => setShowOtherChats((current) => !current)}><span className={showOtherChats ? "rotate-90" : ""}><TinyIcon name="chevron" /></span>{chatsTree.other.length} Other</button><ul id={chatsOtherId} hidden={!showOtherChats}>{showOtherChats ? chatsTree.other.map(renderChat) : null}</ul></li> : null}
        </ul>
      </ResizableChats> : null}
      {deletingBot ? <BotDeleteDialog bot={deletingBot} onClose={() => setDeletingBot(null)} onDeleted={refresh}
        check={(dryRun) => rpc.call("bot_delete", { botId: deletingBot.id, expectedUpdatedAt: deletingBot.updatedAt, ...(dryRun ? { dryRun } : {}) })} /> : null}
      {editingSection ? <RenameConversationDialog title={editingSection.name} heading="Rename section" description="Choose the section name shown in the sidebar." onClose={() => setEditingSection(null)} onSave={async (name) => {
        await rpc.call("section_update", { sectionId: editingSection.id, name }); refresh();
      }} /> : null}
      {assigning ? <AssignConversationDialog bots={bots} title={assigning.title ?? assigning.titleFallback ?? "Untitled conversation"} onClose={() => setAssigning(null)} onAssign={async (botId) => {
        await assignConversation(assigning, botId);
      }} /> : null}
      {conversation ? <ConversationDialog target={conversation} onClose={() => setConversation(null)} onCreate={async (request) => {
        const bot = bots.find((bot) => bot.id === conversation.bot.id);
        if (!bot) throw new Error("This bot is no longer available.");
        if (!allowsConversationProject(request.projectId, bot, personalProjectId, projects)) {
          throw new Error("Choose no project or an available work project.");
        }
        const { threadId } = conversation.kind === "fork"
          ? await rpc.call("conversation_fork", { botId: bot.id, sourceThreadId: conversation.sourceThreadId!, request })
          : await rpc.call("conversation_create", { botId: bot.id, request, makeMain: conversation.makeMain });
        setConversation(null); refresh();
        navigate.toThread(threadId);
        onNavigate();
      }} /> : null}
      {creatingProject ? <ProjectCreateDialog hosts={hosts} {...projectActions} onClose={() => setCreatingProject(false)} onCreated={(project) => { setCreatingProject(false); navigate.toProject(project.id); onNavigate(); }} /> : null}
    </div>
    {conversationDrop.drag ? createPortal(<div {...portalScope} ref={conversationDrop.ghostRef} className="conversation-drag-ghost rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md" aria-hidden="true"><div className="truncate">{conversationDrop.drag.title}</div><div className="text-[10px] text-muted-foreground">{outsideDropTarget?.placeFirst ? "Drop to make top conversation" : "Drop to add at end · Face or Shift for top"}</div></div>, document.body) : null}
    </TooltipProvider>
    </TouchTargetsContext.Provider>
    </WorkflowRunsContext.Provider>
  );
}

const PANEL_OPEN_KEY = "bots:panel-open";
function storedPanelOpen() {
  try { return localStorage.getItem(PANEL_OPEN_KEY) !== "false"; } catch { return true; }
}
// Phones start folded to one bar so threads keep the drawer; the choice is kept apart from desktop's.
const COMPACT_PANEL_OPEN_KEY = "bots:panel-open-compact";
function storedCompactPanelOpen() {
  try { return localStorage.getItem(COMPACT_PANEL_OPEN_KEY) === "true"; } catch { return false; }
}
const PANEL_FILL_ATTRIBUTE = "data-bots-panel-fill";

/**
 * Bots as a collapsible panel above BB's own thread list, replacing the former
 * Threads / Bots tabs. The old Bots tab pinned BB's list to this plugin, so on
 * mount the panel moves that preference back to the remembered Threads list.
 */
function SidebarBotsPanel() {
  const rpc = useRpc<typeof rpcContract>();
  const { threadId } = useBbContext();
  const portalScope = usePortalScopeProps();
  const { host } = useSidebarTabsHost(() => {});
  const compact = useCompactLayout();
  const [desktopOpen, setDesktopOpen] = useState(storedPanelOpen);
  const [compactOpen, setCompactOpen] = useState(storedCompactPanelOpen);
  const open = compact ? compactOpen : desktopOpen;
  const onToggle = useCallback(() => (compact ? setCompactOpen : setDesktopOpen)((current) => {
    const next = !current;
    try { localStorage.setItem(compact ? COMPACT_PANEL_OPEN_KEY : PANEL_OPEN_KEY, String(next)); } catch { /* preference is best-effort */ }
    return next;
  }), [compact]);
  // Someone picked the full Bots list in Settings → Appearance: it already shows
  // bots, so the panel steps aside. useSidebarTabsHost re-renders on that swap.
  const fullList = Boolean(host?.nextElementSibling?.querySelector(".bots-sidebar:not(.bots-sidebar-panel)"));
  // An open compact panel takes the drawer; style.css hides BB's thread list
  // below it, so the drawer keeps a single scroll container. Only while the
  // panel is actually rendered: otherwise nothing would be left on screen.
  const fill = Boolean(host) && !fullList && compact && open;
  useEffect(() => {
    if (!host || !fill) return;
    host.setAttribute(PANEL_FILL_ATTRIBUTE, "true");
    return () => host.removeAttribute(PANEL_FILL_ATTRIBUTE);
  }, [host, fill]);
  useEffect(() => {
    rpc.call("sidebar_mode_get", null)
      .then(({ provider }) => modeForProvider(provider) === "bots" ? rpc.call("sidebar_mode_set", { mode: "threads" }) : null)
      .catch(() => {});
  }, [rpc]);
  if (!host || fullList) return null;
  return createPortal(
    <div {...portalScope} className="bots-sidebar-panel-host border-b border-border/60 pb-1 mb-1">
      <BotsSidebar activeThreadId={threadId} onNavigate={() => {}} panel={{ open, onToggle, compact }} />
    </div>,
    host,
  );
}

export default definePluginApp((app) => {
  // These register whichever thread list is active, so any thread can be assigned.
  app.slots.experimental_threadHeaderRow({ id: "thread-bot", order: -10, component: ThreadBotHeaderRow });
  app.slots.experimental_threadInfoRow({ id: "thread-bot", group: experimental_THREAD_INFO_ROW_GROUPS.thread, component: ThreadBotInfoRow });
  // "0_bot" sorts before bb's own sections, so it sits right below the details rows.
  app.slots.experimental_threadInfoSection({ id: "thread-bot-prompt", group: "0_bot", component: ThreadBotPromptSection });
  // Still offered in Settings → Appearance as a full-height list; the panel is the default.
  app.slots.experimental_threadList({
    id: "bot-projects",
    title: "Bots Sidebar",
    description: "Independent bots with their conversation trees.",
    component: BotsSidebar,
  });
  app.slots.experimental_appOverlay({ id: "sidebar-bots-panel", component: SidebarBotsPanel });
  app.slots.pendingInteraction({ id: BOT_CHANGE_APPROVAL_RENDERER, component: BotChangeApprovalForm });
  // Bots are created and edited on a full page. It stays out of the navigation
  // rail: Settings and the sidebar open it.
  app.slots.navPanel({
    id: "bots", title: "Bots", icon: "Bot", path: BOTS_PANEL_PATH, component: BotsPage,
    experimental_sidebar: BotsPageSidebar, experimental_usePageTitle: useBotsPageTitle,
    experimental_hideFromNavigation: true,
  });
  app.slots.settingsSection({ id: "bots", title: "Bots", description: "Create and edit bots on their own page.", component: BotsSettingsSection });
});
