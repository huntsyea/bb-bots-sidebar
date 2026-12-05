import type { BotAvatar, BotMetadata, ProjectOwner } from "../contract";
import { emptyLaunchPreset, launchPresetSchema, type LaunchPreset } from "./launch-preset";
import { MEMORY_MAX_CHARS } from "./memory-limit";

export const SOUL_MAX_CHARS = 4096;
export const SETTINGS_MAX_CHARS = 16384;

/** Everything the bot editor page can change, as the user is typing it. */
export type BotDraft = {
  name: string;
  role: string;
  avatar: BotAvatar;
  sectionId: string | null;
  hostId: string;
  soul: string;
  memory: string;
  /** settings.json as text, so an invalid draft is kept while it is edited. */
  settingsText: string;
  launchPreset: LaunchPreset;
  linkedProjectIds: string[];
  ownedProjectIds: string[];
};
export type BotDraftField = keyof BotDraft;

/** The page section a field lives in; a validation error scrolls there. */
export type EditorSection = "identity" | "instructions" | "memory" | "projects" | "defaults" | "advanced";
export const EDITOR_SECTIONS: readonly EditorSection[] = ["identity", "instructions", "memory", "projects", "defaults", "advanced"];

export const FIELD_LABELS: Record<BotDraftField, string> = {
  name: "Name", role: "Role", avatar: "Appearance", sectionId: "Section", hostId: "Machine",
  soul: "Instructions", memory: "Memory", settingsText: "Settings", launchPreset: "New conversation defaults",
  linkedProjectIds: "Projects", ownedProjectIds: "Project ownership",
};
const FIELDS = Object.keys(FIELD_LABELS) as BotDraftField[];
const SET_FIELDS = new Set<BotDraftField>(["linkedProjectIds", "ownedProjectIds"]);

export function settingsToText(settings: BotMetadata["settings"]): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}

export function ownedProjectIdsFor(botId: string, owners: ProjectOwner[]): string[] {
  return owners.filter((owner) => owner.botId === botId).map((owner) => owner.projectId);
}

export function draftFromBot(bot: BotMetadata, owners: ProjectOwner[]): BotDraft {
  const owned = ownedProjectIdsFor(bot.id, owners);
  return {
    name: bot.name, role: bot.role, avatar: bot.avatar, sectionId: bot.sectionId, hostId: bot.hostId,
    soul: bot.soul, memory: bot.memory, settingsText: settingsToText(bot.settings),
    launchPreset: bot.launchPreset ?? emptyLaunchPreset(),
    // Owning implies membership, so an owned project always shows as linked.
    linkedProjectIds: [...new Set([...bot.linkedProjectIds, ...owned])],
    ownedProjectIds: owned,
  };
}

export function newBotDraft(avatar: BotAvatar, hostId: string): BotDraft {
  return {
    name: "", role: "Assistant", avatar, sectionId: null, hostId, soul: "", memory: "", settingsText: settingsToText({}),
    launchPreset: emptyLaunchPreset(), linkedProjectIds: [], ownedProjectIds: [],
  };
}

function sameField(field: BotDraftField, left: BotDraft, right: BotDraft): boolean {
  if (SET_FIELDS.has(field)) {
    const a = left[field] as string[], b = right[field] as string[];
    return a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");
  }
  const a = left[field], b = right[field];
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** The fields where the draft differs from the saved bot. */
export function changedFields(draft: BotDraft, base: BotDraft): BotDraftField[] {
  return FIELDS.filter((field) => !sameField(field, draft, base));
}

/**
 * Carry a draft onto a newer saved bot (a bot edits its own memory while the
 * page is open). Fields the user did not touch take the new saved value;
 * touched fields keep the draft. A field changed on both sides is a conflict:
 * the draft is kept and the field is reported, so saving is a visible choice.
 */
export function rebaseDraft(draft: BotDraft, oldBase: BotDraft, newBase: BotDraft): { draft: BotDraft; conflicts: BotDraftField[] } {
  const next = { ...draft };
  const conflicts: BotDraftField[] = [];
  for (const field of FIELDS) {
    if (sameField(field, draft, oldBase)) { (next[field] as BotDraft[typeof field]) = newBase[field]; continue; }
    if (sameField(field, newBase, oldBase) || sameField(field, draft, newBase)) continue;
    conflicts.push(field);
  }
  return { draft: next, conflicts };
}

export type BotSaveFields = {
  hostId: string; name: string; role: string; avatar: BotAvatar; sectionId: string | null; soul: string; memory?: string;
  settings: BotMetadata["settings"]; linkedProjectIds: string[]; ownedProjectIds: string[]; launchPreset: LaunchPreset | null;
};
export type DraftCheck =
  | { ok: true; fields: BotSaveFields }
  | { ok: false; section: EditorSection; message: string };

/** Parse settings.json text; the message is shown under the field while typing. */
export function parseSettingsText(text: string): { ok: true; value: BotMetadata["settings"] } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text, (_key, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Settings numbers must be finite");
      return value;
    });
  } catch { return { ok: false, message: "settings.json must contain valid JSON. Your draft is kept." }; }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") return { ok: false, message: "settings.json must contain a JSON object. Your draft is kept." };
  if (settingsToText(parsed as BotMetadata["settings"]).length > SETTINGS_MAX_CHARS) return { ok: false, message: `settings.json is too large (maximum ${SETTINGS_MAX_CHARS} characters). Your draft is kept.` };
  return { ok: true, value: parsed as BotMetadata["settings"] };
}

/**
 * Check a draft before saving and build the fields to send. Memory is sent
 * only when it changed, so an untouched legacy memory over the limit still
 * saves alongside other edits.
 */
export function checkDraft(draft: BotDraft, base: BotDraft | null): DraftCheck {
  if (!draft.name.trim()) return { ok: false, section: "identity", message: "Give the bot a name." };
  if (!base && !draft.hostId) return { ok: false, section: "identity", message: "Choose a machine for the bot." };
  const preset = launchPresetSchema.safeParse(draft.launchPreset);
  if (!preset.success) return { ok: false, section: "defaults", message: preset.error.issues[0]?.message ?? "Check the new conversation defaults." };
  if (draft.soul.length > SOUL_MAX_CHARS) return { ok: false, section: "instructions", message: `Instructions must be at most ${SOUL_MAX_CHARS} characters.` };
  const settings = parseSettingsText(draft.settingsText);
  if (!settings.ok) return { ok: false, section: "advanced", message: settings.message };
  const memoryChanged = !base || draft.memory !== base.memory;
  if (memoryChanged && draft.memory.length > MEMORY_MAX_CHARS) return { ok: false, section: "memory", message: `MEMORY.md must be at most ${MEMORY_MAX_CHARS} characters. Shorten your draft before saving; it has been kept.` };
  const launch = preset.data;
  return {
    ok: true,
    fields: {
      hostId: draft.hostId, name: draft.name.trim(), role: draft.role.trim(), avatar: draft.avatar, sectionId: draft.sectionId,
      soul: draft.soul, ...(memoryChanged ? { memory: draft.memory } : {}), settings: settings.value,
      linkedProjectIds: draft.linkedProjectIds, ownedProjectIds: draft.ownedProjectIds,
      launchPreset: launch.execution || launch.initialPrompt || launch.workspace !== "checkout" ? launch : null,
    },
  };
}

/** Apply a project role choice to the draft's linked and owned lists. */
export function withProjectRole(draft: BotDraft, projectId: string, role: "none" | "member" | "owner"): BotDraft {
  const linked = role === "none" ? draft.linkedProjectIds.filter((id) => id !== projectId)
    : draft.linkedProjectIds.includes(projectId) ? draft.linkedProjectIds : [...draft.linkedProjectIds, projectId];
  const owned = role === "owner" ? (draft.ownedProjectIds.includes(projectId) ? draft.ownedProjectIds : [...draft.ownedProjectIds, projectId])
    : draft.ownedProjectIds.filter((id) => id !== projectId);
  return { ...draft, linkedProjectIds: linked, ownedProjectIds: owned };
}

// Unsaved drafts survive leaving the page (another bot, a thread, a reload of
// the tab) in sessionStorage. They are private bot state: never localStorage.
const STORE_PREFIX = "bots:draft:";
export const NEW_BOT_KEY = "new";
type StoredDraft = { v: 1; base: BotDraft | null; draft: BotDraft };

function storage(): Storage | null {
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
}
export function loadStoredDraft(key: string): StoredDraft | null {
  try {
    const raw = storage()?.getItem(STORE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (parsed?.v !== 1 || !parsed.draft || typeof parsed.draft.name !== "string") return null;
    return parsed;
  } catch { return null; }
}
export function saveStoredDraft(key: string, base: BotDraft | null, draft: BotDraft): void {
  try { storage()?.setItem(STORE_PREFIX + key, JSON.stringify({ v: 1, base, draft } satisfies StoredDraft)); } catch { /* drafts are best-effort */ }
}
export function clearStoredDraft(key: string): void {
  try { storage()?.removeItem(STORE_PREFIX + key); } catch { /* drafts are best-effort */ }
}
/** The bots (or "new") that have an unsaved draft in this tab. */
export function storedDraftKeys(): Set<string> {
  const keys = new Set<string>();
  const store = storage();
  try {
    for (let index = 0; store && index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(STORE_PREFIX)) keys.add(key.slice(STORE_PREFIX.length));
    }
  } catch { /* drafts are best-effort */ }
  return keys;
}
