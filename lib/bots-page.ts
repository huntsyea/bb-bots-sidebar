import { useSyncExternalStore } from "react";
import { EDITOR_SECTIONS, type EditorSection } from "./bot-draft";

/** The nav panel path of the bots page: `/plugins/<pluginId>/bots/*`. */
export const BOTS_PANEL_PATH = "bots";
export const NEW_BOT_SUBPATH = "new";

export type BotsRoute =
  | { kind: "list" }
  | { kind: "new" }
  | { kind: "bot"; botId: string; section: EditorSection | null };

function decode(segment: string): string {
  try { return decodeURIComponent(segment); } catch { return segment; }
}

/** Read the page's sub-path: "" lists bots, "new" creates one, "<id>[/<section>]" edits one. */
export function parseBotsRoute(subPath: string): BotsRoute {
  const [first, second] = subPath.split("/").filter(Boolean).map(decode);
  if (!first) return { kind: "list" };
  if (first === NEW_BOT_SUBPATH) return { kind: "new" };
  return { kind: "bot", botId: first, section: EDITOR_SECTIONS.includes(second as EditorSection) ? second as EditorSection : null };
}

export function botSubPath(botId: string, section?: EditorSection | null): string {
  return section ? `${botId}/${section}` : botId;
}

// The title bar's breadcrumb is a hook the host calls outside the page's React
// tree, so the page publishes the bot's name here.
const names = new Map<string, string>();
const listeners = new Set<() => void>();
export function publishBotName(botId: string, name: string): void {
  if (names.get(botId) === name) return;
  names.set(botId, name);
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function usePublishedBotName(botId: string | null): string | null {
  return useSyncExternalStore(subscribe, () => (botId ? names.get(botId) ?? null : null), () => null);
}
