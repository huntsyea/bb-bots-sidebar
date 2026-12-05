import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useBbNavigate, experimental_usePluginId as usePluginId } from "@get-bb/plugin-sdk/app";
import type { ExperimentalPageTitle, PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import type { BotMetadata, BotSection, ProjectOwner } from "../contract";
import { useBotData, type HostOption } from "../hooks/use-bot-data";
import {
  changedFields, checkDraft, clearStoredDraft, draftFromBot, FIELD_LABELS, loadStoredDraft, NEW_BOT_KEY, newBotDraft,
  parseSettingsText, rebaseDraft, saveStoredDraft, SETTINGS_MAX_CHARS, SOUL_MAX_CHARS, storedDraftKeys, withProjectRole,
  type BotDraft, type BotDraftField, type EditorSection,
} from "../lib/bot-draft";
import { BOTS_PANEL_PATH, botSubPath, NEW_BOT_SUBPATH, parseBotsRoute, publishBotName, usePublishedBotName } from "../lib/bots-page";
import { MEMORY_MAX_CHARS } from "../lib/memory-limit";
import { randomAvatar } from "../lib/appearance";
import { cn } from "../lib/utils";
import { AvatarAppearance } from "./avatar-appearance";
import { BotDeleteDialog } from "./bot-delete-dialog";
import { BotIcon } from "./bot-icon";
import { BotProjectsPanel } from "./bot-projects-panel";
import { LaunchPresetEditor, NATIVE_SELECT_CLASS, TEXT_AREA_CLASS } from "./launch-preset-editor";
import { MachineSelect } from "./machine-select";
import type { ProjectCreationActions } from "./project-create-form";
import { Button } from "./ui/button";
import { Icon } from "./ui/icon";
import { Input } from "./ui/input";
import { SETTINGS_CARD_CLASS, SettingsBadge, SettingsRowList, SettingsSection, SettingsWithControl } from "./ui/settings-section";
import { TooltipProvider } from "./ui/tooltip";

const PAGE_CLASS = "mx-auto w-full max-w-3xl";
const INPUT_CLASS = "w-full @min-[36rem]/settings:w-64";
const CREATE_SECTION = "__create_section__";

type BotData = ReturnType<typeof useBotData>;
type Base = { bot: BotMetadata; owners: ProjectOwner[]; draft: BotDraft };

function message(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }

function sectionGroups(bots: BotMetadata[], sections: BotSection[]) {
  return [{ id: null as string | null, name: "Main" }, ...sections.map((section) => ({ id: section.id as string | null, name: section.name }))]
    .map((section) => ({ ...section, bots: bots.filter((bot) => (sections.some((entry) => entry.id === bot.sectionId) ? bot.sectionId : null) === section.id) }))
    .filter((section) => section.bots.length > 0);
}

function botFacts(bot: BotMetadata, hosts: HostOption[]): string {
  const projects = bot.linkedProjectIds.length;
  return [bot.role, hosts.find((host) => host.id === bot.hostId)?.name, projects ? `${projects} project${projects === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
}

/** One bot as a full-width row that opens its page. */
function BotRow({ bot, hosts, unsaved, onOpen }: { bot: BotMetadata; hosts: HostOption[]; unsaved: boolean; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="bots-page-row -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-state-hover focus-visible:ring-1 focus-visible:ring-ring">
    <BotIcon avatar={bot.avatar} size={32} label="" />
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-medium text-foreground">{bot.name}</span>
        {unsaved ? <SettingsBadge>Unsaved</SettingsBadge> : null}
        {bot.hiddenUntilActivity ? <SettingsBadge>Hidden</SettingsBadge> : null}
      </span>
      <span className="block truncate text-xs text-subtle-foreground">{botFacts(bot, hosts) || "Bot"}</span>
    </span>
    <Icon name="ChevronRight" className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
  </button>;
}

function useOpenBot() {
  const navigate = useBbNavigate();
  return useMemo(() => ({
    list: () => navigate.toPluginPanel(BOTS_PANEL_PATH),
    create: () => navigate.toPluginPanel(BOTS_PANEL_PATH, { subPath: NEW_BOT_SUBPATH }),
    bot: (botId: string, options?: { replace?: boolean }) => navigate.toPluginPanel(BOTS_PANEL_PATH, { subPath: botSubPath(botId), ...options }),
  }), [navigate]);
}

/** The bots, grouped by section, as cards of rows. Shared by the page and the Settings section. */
function BotList({ data, emptyAction }: { data: BotData; emptyAction: ReactNode }) {
  const open = useOpenBot();
  const [unsaved] = useState(storedDraftKeys);
  if (!data.loaded) return <p role="status" className="text-sm text-subtle-foreground">Loading bots…</p>;
  if (data.error) return <p role="alert" className="text-sm text-destructive">{data.error}</p>;
  if (!data.bots.length) return <div className={cn(SETTINGS_CARD_CLASS, "flex flex-col items-center gap-3 py-8 text-center")}>
    <p className="text-sm text-subtle-foreground">No bots yet. A bot keeps its own instructions, memory and projects across conversations.</p>
    {emptyAction}
  </div>;
  const groups = sectionGroups(data.bots, data.sections);
  const titled = data.sections.length > 0;
  return <div className="space-y-4">
    {groups.map((group) => <div key={group.id ?? "main"} className="space-y-2">
      {titled ? <h3 className="text-xs font-medium text-subtle-foreground">{group.name}</h3> : null}
      <div className={cn(SETTINGS_CARD_CLASS, "py-2")} role="list" aria-label={titled ? group.name : "Bots"}>
        {group.bots.map((bot) => <div key={bot.id} role="listitem"><BotRow bot={bot} hosts={data.hosts} unsaved={unsaved.has(bot.id)} onOpen={() => open.bot(bot.id)} /></div>)}
      </div>
    </div>)}
  </div>;
}

function NewBotButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const open = useOpenBot();
  return <Button type="button" size="sm" variant={variant} onClick={open.create}><Icon name="Plus" aria-hidden />New bot</Button>;
}

function BotsOverview({ data }: { data: BotData }) {
  return <div className="h-full min-h-0 overflow-y-auto">
    <div className={cn(PAGE_CLASS, "space-y-4 p-4 md:p-5")}>
      <div className="flex items-start justify-between gap-4">
        <p className="min-w-0 text-xs leading-snug text-subtle-foreground/75">Each bot keeps its own identity, instructions, memory and projects. Open one to edit it.</p>
        <NewBotButton />
      </div>
      {data.warnings.map((warning, index) => <p key={`${index}:${warning}`} role="status" className="text-xs text-subtle-foreground">{warning}</p>)}
      <BotList data={data} emptyAction={<NewBotButton />} />
    </div>
  </div>;
}

/** Settings → Bots Sidebar: the bots, each opening its own page. */
export function BotsSettingsSection() {
  const data = useBotData();
  const open = useOpenBot();
  return <div className="space-y-3">
    <BotList data={data} emptyAction={<NewBotButton />} />
    {data.loaded && data.bots.length ? <div className="flex flex-wrap gap-2">
      <NewBotButton variant="outline" />
      <Button type="button" size="sm" variant="ghost" onClick={open.list}>Open Bots page</Button>
    </div> : null}
  </div>;
}

/** The list that replaces the thread list while the bots page is open. */
export function BotsPageSidebar({ subPath }: PluginNavPanelProps) {
  const data = useBotData();
  const open = useOpenBot();
  const route = parseBotsRoute(subPath);
  const activeId = route.kind === "bot" ? route.botId : null;
  const rowClass = "flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-state-hover focus-visible:ring-1 focus-visible:ring-ring aria-[current=page]:bg-state-active max-md:pointer-coarse:min-h-10";
  return <nav aria-label="Bots" className="bots-page-sidebar flex h-full min-h-0 flex-col gap-0.5 overflow-y-auto px-1.5 pb-2">
    <button type="button" className={rowClass} aria-current={route.kind === "list" ? "page" : undefined} onClick={open.list}><Icon name="Bot" className="size-4 shrink-0 text-subtle-foreground" aria-hidden /><span className="truncate">All bots</span></button>
    <button type="button" className={rowClass} aria-current={route.kind === "new" ? "page" : undefined} onClick={open.create}><Icon name="Plus" className="size-4 shrink-0 text-subtle-foreground" aria-hidden /><span className="truncate">New bot</span></button>
    {sectionGroups(data.bots, data.sections).map((group) => <div key={group.id ?? "main"} className="mt-2 space-y-0.5">
      <p className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{group.name}</p>
      {group.bots.map((bot) => <button key={bot.id} type="button" className={rowClass} aria-current={bot.id === activeId ? "page" : undefined} onClick={() => open.bot(bot.id)}>
        <BotIcon avatar={bot.avatar} size={20} label="" /><span className="min-w-0 flex-1 truncate">{bot.name}</span>
      </button>)}
    </div>)}
  </nav>;
}

/** The title bar: "Bots" at the list, "Bots › <name>" on a bot. */
export function useBotsPageTitle({ subPath }: PluginNavPanelProps): ExperimentalPageTitle | null {
  const pluginId = usePluginId();
  const route = parseBotsRoute(subPath);
  const name = usePublishedBotName(route.kind === "bot" ? route.botId : null);
  // The host already shows the panel's own title ("Bots") before these crumbs.
  if (route.kind === "list") return null;
  const label = route.kind === "new" ? "New bot" : name ?? "Bot";
  return { breadcrumbs: [{ label: "All bots", to: `/plugins/${pluginId}/${BOTS_PANEL_PATH}` }, { label }], windowTitle: label };
}

function Counter({ length, max }: { length: number; max: number }) {
  const over = length > max;
  return <span className={cn("shrink-0 text-xs tabular-nums", over ? "text-destructive" : length > max * 0.9 ? "text-foreground" : "text-subtle-foreground")} aria-live={over ? "polite" : undefined}>
    {length.toLocaleString()} / {max.toLocaleString()}
  </span>;
}

/** A private document of the bot as one large text field with its limit. */
function DocumentField({ name, value, max, onChange, disabled, placeholder, minHeight, spellCheck, error, hint }: {
  name: string; value: string; max: number; onChange: (value: string) => void; disabled: boolean; placeholder?: string;
  minHeight: string; spellCheck: boolean; error?: string | null; hint: string;
}) {
  // Grow with the text up to most of the window, then scroll inside the field.
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    if (element.scrollHeight > 0) element.style.height = `${Math.min(element.scrollHeight + 2, Math.round(window.innerHeight * 0.7))}px`;
  }, [value]);
  return <div className="space-y-2">
    <textarea ref={field} aria-label={name} className={cn(TEXT_AREA_CLASS, "bots-page-document resize-none font-mono leading-relaxed", minHeight)} value={value} disabled={disabled} spellCheck={spellCheck} placeholder={placeholder}
      aria-invalid={error ? true : undefined} onKeyDown={(event) => { if (!((event.metaKey || event.ctrlKey) && (event.key === "s" || event.key === "Enter"))) event.stopPropagation(); }} onKeyUp={(event) => event.stopPropagation()} onChange={(event) => onChange(event.target.value)} />
    <div className="flex items-start justify-between gap-3">
      {error ? <p role="status" className="min-w-0 text-xs leading-snug text-destructive">{error}</p> : <p className="min-w-0 text-xs leading-snug text-subtle-foreground/75">{hint}</p>}
      <Counter length={value.length} max={max} />
    </div>
  </div>;
}

function Notice({ tone = "muted", children, action }: { tone?: "muted" | "warning"; children: ReactNode; action?: ReactNode }) {
  return <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm">
    <p className={cn("flex min-w-0 flex-1 items-start gap-2 leading-snug", tone === "warning" ? "text-foreground" : "text-subtle-foreground")}>
      {tone === "warning" ? <Icon name="TriangleAlert" className="mt-0.5 size-4 shrink-0" aria-hidden /> : null}<span className="min-w-0">{children}</span>
    </p>{action}
  </div>;
}

function labels(fields: BotDraftField[]): string {
  return [...new Set(fields.map((field) => field === "ownedProjectIds" ? FIELD_LABELS.linkedProjectIds : FIELD_LABELS[field]))].join(", ");
}

function BotEditor({ botId, section, data }: { botId: string | null; section: EditorSection | null; data: BotData }) {
  const { rpc, refresh } = data;
  const open = useOpenBot();
  const navigate = useBbNavigate();
  const storeKey = botId ?? NEW_BOT_KEY;
  const [base, setBase] = useState<Base | null>(null);
  const [draft, setDraft] = useState<BotDraft | null>(null);
  const [initial] = useState(() => newBotDraft(randomAvatar(), ""));
  const [conflicts, setConflicts] = useState<BotDraftField[]>([]);
  const [restored, setRestored] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [projectPending, setProjectPending] = useState(false);
  const [projectDraft, setProjectDraft] = useState(false);
  const [sectionDraft, setSectionDraft] = useState<string | null>(null);
  const [createdSections, setCreatedSections] = useState<BotSection[]>([]);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const saving = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const baseDraft = botId ? base?.draft ?? null : initial;

  // Load: a fresh private state and revision first, then the roles from a fresh list.
  useEffect(() => {
    let cancelled = false;
    setBase(null); setDraft(null); setConflicts([]); setRestored(false); setLoadError(null); setMissing(false); setError(null);
    if (!botId) {
      const stored = loadStoredDraft(NEW_BOT_KEY);
      setDraft(stored?.draft ?? initial); setRestored(Boolean(stored));
      return;
    }
    void (async () => {
      const prepared = await rpc.call("bot_prepare", { botId });
      if (!prepared.stateReady) throw new Error("The bot’s private state could not be prepared. Try again.");
      const snapshot = await refresh();
      if (!snapshot) throw new Error("Could not read current project roles. Try again.");
      const current = snapshot.bots.find((entry) => entry.id === botId);
      if (!current) { if (!cancelled) setMissing(true); return; }
      const bot = current.updatedAt >= prepared.updatedAt ? current : prepared;
      const owners = snapshot.projectOwners ?? [];
      const fresh = draftFromBot(bot, owners);
      const stored = loadStoredDraft(botId);
      const carried = stored ? (stored.base ? rebaseDraft(stored.draft, stored.base, fresh) : { draft: stored.draft, conflicts: [] }) : null;
      const kept = carried && changedFields(carried.draft, fresh).length > 0 ? carried : null;
      if (stored && !kept) clearStoredDraft(botId);
      if (cancelled) return;
      setBase({ bot, owners, draft: fresh }); setDraft(kept?.draft ?? fresh); setConflicts(kept?.conflicts ?? []); setRestored(Boolean(kept));
    })().catch((cause) => {
      if (cancelled) return;
      if (/not found|no longer exists|unknown bot/i.test(message(cause))) setMissing(true);
      else setLoadError(message(cause));
    });
    return () => { cancelled = true; };
  }, [botId, initial, refresh, rpc, attempt]);

  // The bot changed elsewhere (it edits its own memory): carry the draft onto the new revision.
  useEffect(() => {
    if (!botId || !base || !draft || saving.current) return;
    const latest = data.bots.find((entry) => entry.id === botId);
    if (!latest) { if (data.loaded && !data.error) setMissing(true); return; }
    if (!latest.stateReady) return;
    const fresh = draftFromBot(latest.updatedAt >= base.bot.updatedAt ? latest : base.bot, data.projectOwners);
    if (latest.updatedAt <= base.bot.updatedAt && changedFields(fresh, base.draft).length === 0) return;
    const carried = rebaseDraft(draft, base.draft, fresh);
    setBase({ bot: latest.updatedAt >= base.bot.updatedAt ? latest : base.bot, owners: data.projectOwners, draft: fresh });
    setDraft(carried.draft);
    setConflicts((current) => [...new Set([...current.filter((field) => changedFields(carried.draft, fresh).includes(field)), ...carried.conflicts])]);
  }, [botId, base, draft, data.bots, data.projectOwners, data.loaded, data.error]);

  // A new bot starts on the first connected machine once machines are known.
  useEffect(() => {
    if (botId || !draft || draft.hostId || !data.hosts.length) return;
    const hostId = data.hosts.find((host) => host.connected)?.id ?? data.hosts[0]!.id;
    setDraft((current) => current && !current.hostId ? { ...current, hostId } : current);
  }, [botId, draft, data.hosts]);

  const changed = useMemo(() => draft && baseDraft ? changedFields(draft, baseDraft).filter((field) => botId || field !== "hostId") : [], [draft, baseDraft, botId]);
  const dirty = changed.length > 0;

  // Keep an unsaved draft across leaving the page; drop it once nothing differs.
  useEffect(() => {
    if (!draft || (botId && !base)) return;
    if (dirty) saveStoredDraft(storeKey, botId ? base!.draft : null, draft);
    else clearStoredDraft(storeKey);
  }, [draft, dirty, storeKey, botId, base]);

  const name = draft?.name.trim() ?? "";
  useEffect(() => { if (botId && base) publishBotName(botId, base.bot.name); }, [botId, base]);

  // A deep link such as <bot>/projects opens at that section.
  const scrollTo = useCallback((target: EditorSection) => {
    const element = root.current?.querySelector<HTMLElement>(`[data-editor-section="${target}"]`);
    element?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, []);
  const ready = Boolean(draft);
  useEffect(() => { if (ready && section) scrollTo(section); }, [ready, section, scrollTo]);

  const set = useCallback(<Field extends BotDraftField>(field: Field, value: BotDraft[Field]) => {
    setError(null);
    setDraft((current) => current ? { ...current, [field]: value } : current);
  }, []);

  if (missing) return <CenteredMessage title="This bot no longer exists." action={<Button type="button" size="sm" variant="outline" onClick={open.list}>All bots</Button>} />;
  if (loadError) return <CenteredMessage title="Could not open this bot." detail={loadError} action={<div className="flex gap-2">
    <Button type="button" size="sm" onClick={() => setAttempt((current) => current + 1)}>Try again</Button>
    <Button type="button" size="sm" variant="outline" onClick={open.list}>All bots</Button>
  </div>} />;
  if (!draft) return <CenteredMessage title="Loading bot…" />;

  const editing = Boolean(botId);
  const owners = base?.owners ?? data.projectOwners;
  const sectionOptions = [...data.sections, ...createdSections.filter((created) => !data.sections.some((entry) => entry.id === created.id))];
  const settingsCheck = parseSettingsText(draft.settingsText);
  const memoryOver = draft.memory.length > MEMORY_MAX_CHARS;
  const memoryChanged = !base || draft.memory !== base.draft.memory;
  const busy = pending || projectPending;
  const blocked = busy || projectDraft || sectionDraft !== null;
  const canSave = !blocked && Boolean(name) && (editing ? dirty : Boolean(draft.hostId));
  const projectActions: ProjectCreationActions = {
    onCreateProject: async (input) => { const project = await rpc.call("project_create", input); void refresh(); return project; },
    onBrowseProjects: (input) => rpc.call("project_browse", input),
  };

  async function createSection() {
    if (pending || !sectionDraft?.trim()) return;
    setPending(true); setError(null);
    try {
      const created = await rpc.call("section_create", { name: sectionDraft.trim() });
      void refresh();
      setCreatedSections((current) => [...current, created]);
      set("sectionId", created.id); setSectionDraft(null);
    } catch (cause) { setError(message(cause)); } finally { setPending(false); }
  }

  async function save() {
    if (saving.current || !draft || !canSave) return;
    const check = checkDraft(draft, base?.draft ?? null);
    if (!check.ok) { setError(check.message); scrollTo(check.section); return; }
    saving.current = true; setPending(true); setError(null);
    try {
      if (botId && base) {
        const updated = await rpc.call("bot_update", { ...check.fields, botId, expectedUpdatedAt: base.bot.updatedAt, expectedStateHashes: base.bot.stateHashes });
        const snapshot = await refresh();
        const current = snapshot?.bots.find((entry) => entry.id === botId);
        const bot = current && current.updatedAt >= updated.updatedAt ? current : updated;
        const nextOwners = snapshot?.projectOwners ?? base.owners;
        const fresh = draftFromBot(bot, nextOwners);
        clearStoredDraft(botId);
        setBase({ bot, owners: nextOwners, draft: fresh }); setDraft(fresh); setConflicts([]); setRestored(false);
        toast.success("Bot saved");
      } else {
        const created = await rpc.call("bot_create", check.fields);
        clearStoredDraft(NEW_BOT_KEY);
        void refresh();
        toast.success(`${created.name} created`);
        open.bot(created.id, { replace: true });
      }
    } catch (cause) {
      setError(message(cause));
      // A stale revision is the usual cause: reading the latest carries the draft onto it.
      void refresh();
    } finally { saving.current = false; setPending(false); }
  }

  function discard() {
    if (busy) return;
    clearStoredDraft(storeKey);
    setConflicts([]); setRestored(false); setError(null); setSectionDraft(null);
    if (!editing) { open.list(); return; }
    setDraft(base!.draft);
  }

  function setProjectRole(projectId: string, role: "none" | "member" | "owner") {
    if (role === "owner" && owners.some((owner) => owner.projectId === projectId && owner.botId !== botId)) return;
    setError(null);
    setDraft((current) => current ? withProjectRole(current, projectId, role) : current);
  }

  const status = error ? null
    : pending ? "Saving…"
    : !editing ? (name ? "Not created yet" : "Name the bot to create it")
    : dirty ? `Unsaved changes: ${labels(changed)}` : "All changes saved";

  return <div ref={root} className="bots-page-editor flex h-full min-h-0 flex-col overflow-y-auto" onKeyDown={(event) => {
    if ((event.metaKey || event.ctrlKey) && (event.key === "s" || event.key === "Enter")) { event.preventDefault(); event.stopPropagation(); void save(); }
  }}>
    <form className={cn(PAGE_CLASS, "flex-1 space-y-6 p-4 md:p-5")} aria-label={editing ? "Edit bot" : "Create bot"} onSubmit={(event) => event.preventDefault()}
      onKeyDown={(event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
      <header className="flex items-center gap-3">
        <BotIcon avatar={draft.avatar} size={48} label="Bot preview" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold text-foreground">{name || (editing ? "Unnamed bot" : "New bot")}</h1>
          <p className="truncate text-xs text-subtle-foreground">{draft.role.trim() || "Bot"}</p>
        </div>
        {editing && base?.bot.mainThreadId ? <Button type="button" size="sm" variant="outline" onClick={() => navigate.toThread(base.bot.mainThreadId!)}>Open chat</Button> : null}
      </header>

      {restored && dirty ? <Notice action={<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={discard}>Discard</Button>}>Your unsaved changes from earlier were restored.</Notice> : null}
      {conflicts.length ? <Notice tone="warning" action={<Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setDraft((current) => current && base ? conflicts.reduce((next, field) => ({ ...next, [field]: base.draft[field] }), current) : current); setConflicts([]); }}>Use latest</Button>}>
        {labels(conflicts)} changed elsewhere while you were editing. Saving keeps your version.
      </Notice> : null}

      <div data-editor-section="identity">
        <SettingsSection title="Identity" description="Who this bot is and where it runs.">
          <SettingsRowList>
            <div className="py-2.5 first:pt-0"><SettingsWithControl label="Name"><Input aria-label="Bot name" className={INPUT_CLASS} autoFocus={!editing} value={draft.name} maxLength={120} disabled={pending} onChange={(event) => set("name", event.target.value)} placeholder="Research bot" /></SettingsWithControl></div>
            <div className="py-2.5"><SettingsWithControl label="Role" description="A short label shown beside the name."><Input aria-label="Role" className={INPUT_CLASS} value={draft.role} maxLength={80} disabled={pending} onChange={(event) => set("role", event.target.value)} placeholder="Assistant" /></SettingsWithControl></div>
            <div className="space-y-3 py-2.5">
              <SettingsWithControl label="Appearance" controlPlacement="trailing">
                <div className="flex items-center gap-1.5">
                  <Button type="button" size="sm" variant="outline" disabled={pending} aria-label="Customize appearance" aria-expanded={appearanceOpen} onClick={() => setAppearanceOpen((current) => !current)}>{appearanceOpen ? "Done" : "Customize"}</Button>
                  <Button type="button" size="sm" variant="ghost" className="px-2" disabled={pending} aria-label="Randomize appearance" onClick={() => set("avatar", randomAvatar())}>
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="4" /><g fill="currentColor" stroke="none"><circle cx="8" cy="8" r="1.5" /><circle cx="16" cy="8" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="8" cy="16" r="1.5" /><circle cx="16" cy="16" r="1.5" /></g></svg>
                  </Button>
                </div>
              </SettingsWithControl>
              {appearanceOpen ? <fieldset disabled={pending} aria-label="Bot appearance" className="rounded-md border border-border p-3"><AvatarAppearance avatar={draft.avatar} onChange={(avatar) => set("avatar", avatar)} showRandomize={false} /></fieldset> : null}
            </div>
            <div className="space-y-2 py-2.5">
              <SettingsWithControl label="Section" description="Where the bot is listed in the sidebar.">
                <select aria-label="Section" className={NATIVE_SELECT_CLASS} disabled={pending} value={sectionDraft !== null ? CREATE_SECTION : draft.sectionId ?? ""} onChange={(event) => {
                  if (event.target.value === CREATE_SECTION) setSectionDraft("");
                  else { set("sectionId", event.target.value || null); setSectionDraft(null); }
                }}><option value="">Main</option>{sectionOptions.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}<option value={CREATE_SECTION}>Create New…</option></select>
              </SettingsWithControl>
              {sectionDraft !== null ? <div className="flex flex-wrap items-center gap-2">
                <Input autoFocus className="min-w-0 flex-1" aria-label="New section name" placeholder="Section name" value={sectionDraft} maxLength={80} onChange={(event) => setSectionDraft(event.target.value)} />
                <Button type="button" size="sm" disabled={pending || !sectionDraft.trim()} onClick={() => void createSection()}>Add section</Button>
                <Button type="button" size="sm" variant="ghost" aria-label="Cancel section creation" disabled={pending} onClick={() => setSectionDraft(null)}>Cancel</Button>
              </div> : null}
            </div>
            <div className="py-2.5 last:pb-0"><SettingsWithControl label="Machine" description="The default machine for new conversations. State is stored privately in BB.">
              <div className={INPUT_CLASS}><MachineSelect hosts={data.hosts} value={draft.hostId} onValueChange={(hostId) => set("hostId", hostId)} disabled={pending} labelHidden /></div>
            </SettingsWithControl></div>
          </SettingsRowList>
        </SettingsSection>
      </div>

      <div data-editor-section="instructions">
        <SettingsSection title="Instructions" description="SOUL.md: personality, perspective and how the bot communicates. Sent with every conversation.">
          <DocumentField name="SOUL.md" value={draft.soul} max={SOUL_MAX_CHARS} disabled={pending} spellCheck minHeight="min-h-64" placeholder="Personality, perspective, and communication style."
            onChange={(value) => set("soul", value)} error={draft.soul.length > SOUL_MAX_CHARS ? `Instructions exceed ${SOUL_MAX_CHARS.toLocaleString()} characters. Shorten them before saving.` : null} hint="Private to this bot. Don’t store credentials here." />
        </SettingsSection>
      </div>

      <div data-editor-section="memory">
        <SettingsSection title="Memory" description="MEMORY.md: durable facts the bot keeps between conversations. The bot also updates this itself.">
          <DocumentField name="MEMORY.md" value={draft.memory} max={MEMORY_MAX_CHARS} disabled={pending} spellCheck={false} minHeight="min-h-48" onChange={(value) => set("memory", value)}
            error={memoryOver ? (memoryChanged ? `Memory exceeds ${MEMORY_MAX_CHARS} characters. Shorten it before saving a memory change. Existing text is kept.` : `Memory is over ${MEMORY_MAX_CHARS} characters. It stays as it is until you change it; a changed memory must fit the limit.`) : null}
            hint="One fact per line works best. Private to this bot." />
        </SettingsSection>
      </div>

      <div data-editor-section="projects">
        <SettingsSection title="Projects" description="The work projects this bot belongs to.">
          <BotProjectsPanel projects={data.projects} owners={owners} botNames={new Map(data.bots.map((bot) => [bot.id, bot.name]))} botId={botId} botName={draft.name} hostId={draft.hostId} hosts={data.hosts}
            linkedProjectIds={draft.linkedProjectIds} ownedProjectIds={draft.ownedProjectIds} onRoleChange={setProjectRole} onBusyChange={setProjectPending} onDraftChange={setProjectDraft} {...projectActions} />
        </SettingsSection>
      </div>

      <div data-editor-section="defaults">
        <SettingsSection title="New conversations" description="What a new conversation with this bot starts with.">
          <LaunchPresetEditor value={draft.launchPreset} onChange={(next) => { setError(null); setDraft((current) => current ? { ...current, launchPreset: typeof next === "function" ? next(current.launchPreset) : next } : current); }} hostId={draft.hostId} disabled={pending} />
        </SettingsSection>
      </div>

      <div data-editor-section="advanced">
        <SettingsSection title="Advanced" description="settings.json: structured settings the bot can read and change.">
          <DocumentField name="settings.json" value={draft.settingsText} max={SETTINGS_MAX_CHARS} disabled={pending} spellCheck={false} minHeight="min-h-32" onChange={(value) => set("settingsText", value)}
            error={settingsCheck.ok ? null : settingsCheck.message} hint="A JSON object. Private to this bot." />
        </SettingsSection>
      </div>

      {editing && base ? <SettingsSection title="Delete bot" description="Its conversations stay as ordinary threads. The bot’s state is exported first.">
        <SettingsWithControl label={`Delete ${base.bot.name}`} description="Refused while the bot owns a project." controlPlacement="trailing">
          <Button type="button" size="sm" variant="outline" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => setDeleting(true)}>Delete bot…</Button>
        </SettingsWithControl>
      </SettingsSection> : null}
    </form>

    {!editing || dirty || pending || error ? <div className="bots-page-savebar sticky bottom-0 z-10 border-t border-border bg-background/95 backdrop-blur">
      <div className={cn(PAGE_CLASS, "flex flex-wrap items-center justify-end gap-x-3 gap-y-2 px-4 py-2.5 md:px-5")}>
        {error ? <p role="alert" className="max-h-20 min-w-0 flex-1 basis-full overflow-y-auto text-xs leading-snug text-destructive sm:basis-0">{error}</p>
          : <p role="status" className="min-w-0 flex-1 truncate text-xs text-subtle-foreground">{status}</p>}
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={discard}>{editing ? "Discard" : "Cancel"}</Button>
        <Button type="button" size="sm" disabled={!canSave} onClick={() => void save()}>{pending ? "Saving…" : editing ? "Save bot" : "Create bot"}</Button>
      </div>
    </div> : null}

    {deleting && base ? <BotDeleteDialog bot={base.bot} onClose={() => setDeleting(false)}
      onDeleted={() => { clearStoredDraft(base.bot.id); void refresh(); open.list(); }}
      check={(dryRun) => rpc.call("bot_delete", { botId: base.bot.id, expectedUpdatedAt: base.bot.updatedAt, ...(dryRun ? { dryRun } : {}) })} /> : null}
  </div>;
}

function CenteredMessage({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return <div className="flex h-full min-h-40 flex-col items-center justify-center gap-3 p-6 text-center">
    <p role={detail ? "alert" : "status"} className="text-sm text-subtle-foreground">{title}{detail ? <span className="mt-1 block text-xs text-destructive">{detail}</span> : null}</p>
    {action}
  </div>;
}

/** The bots page: the list at its root, one bot at `<id>`, a new bot at `new`. */
export function BotsPage({ subPath }: PluginNavPanelProps) {
  const data = useBotData();
  const route = parseBotsRoute(subPath);
  return <TooltipProvider>
    {route.kind === "list" ? <BotsOverview data={data} />
      : <BotEditor key={route.kind === "new" ? "new" : route.botId} botId={route.kind === "new" ? null : route.botId} section={route.kind === "bot" ? route.section : null} data={data} />}
  </TooltipProvider>;
}
