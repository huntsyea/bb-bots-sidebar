// @vitest-environment jsdom
import { expect, it } from "vitest";
import {
  changedFields, checkDraft, clearStoredDraft, draftFromBot, loadStoredDraft, newBotDraft, rebaseDraft, saveStoredDraft,
  storedDraftKeys, withProjectRole, type BotDraft,
} from "../lib/bot-draft";
import { parseBotsRoute, botSubPath } from "../lib/bots-page";
import { bot } from "./fixtures";

const base = (patch: Partial<BotDraft> = {}): BotDraft => ({ ...draftFromBot({ ...bot, soul: "Soul", memory: "Memory" }, [{ projectId: "owned", botId: bot.id }]), ...patch });

it("builds a draft where an owned project is always linked", () => {
  const draft = base();
  expect(draft.linkedProjectIds).toEqual(["project", "owned"]);
  expect(draft.ownedProjectIds).toEqual(["owned"]);
  expect(draft.settingsText).toBe("{}\n");
  expect(draft.launchPreset).toEqual({ execution: null, workspace: "checkout", initialPrompt: "" });
});

it("reports only the fields that differ, ignoring project order", () => {
  const saved = base();
  expect(changedFields(saved, base())).toEqual([]);
  expect(changedFields({ ...saved, linkedProjectIds: ["owned", "project"] }, saved)).toEqual([]);
  expect(changedFields({ ...saved, name: "Other", memory: "New", avatar: { ...saved.avatar, shape: "square" as never } }, saved)).toEqual(["name", "avatar", "memory"]);
});

it("carries a draft onto a newer bot: untouched fields update, touched fields stay, both-changed conflicts", () => {
  const old = base();
  const draft = { ...old, soul: "My soul", memory: "My memory", role: "Same new role" };
  const latest = { ...old, memory: "Bot wrote this", name: "Renamed elsewhere", role: "Same new role" };
  const carried = rebaseDraft(draft, old, latest);
  expect(carried.draft).toMatchObject({ soul: "My soul", memory: "My memory", name: "Renamed elsewhere", role: "Same new role" });
  expect(carried.conflicts).toEqual(["memory"]);
  expect(rebaseDraft(old, old, latest)).toEqual({ draft: latest, conflicts: [] });
});

it("checks a draft section by section and sends memory only when it changed", () => {
  const saved = base({ memory: "L".repeat(8000) });
  expect(checkDraft({ ...saved, name: "  " }, saved)).toMatchObject({ ok: false, section: "identity" });
  expect(checkDraft({ ...saved, settingsText: "[]" }, saved)).toMatchObject({ ok: false, section: "advanced" });
  expect(checkDraft({ ...saved, soul: "s".repeat(4097) }, saved)).toMatchObject({ ok: false, section: "instructions" });
  expect(checkDraft({ ...saved, memory: "M".repeat(3001) }, saved)).toMatchObject({ ok: false, section: "memory" });
  expect(checkDraft({ ...saved, launchPreset: { execution: { providerId: "", model: "", reasoningLevel: "medium", permissionMode: null }, workspace: "checkout", initialPrompt: "" } }, saved)).toMatchObject({ ok: false, section: "defaults" });
  const renamed = checkDraft({ ...saved, name: " Renamed ", settingsText: '{"a":1}' }, saved);
  expect(renamed).toMatchObject({ ok: true, fields: { name: "Renamed", settings: { a: 1 }, launchPreset: null } });
  expect(renamed.ok && "memory" in renamed.fields).toBe(false);
  const created = checkDraft({ ...newBotDraft(bot.avatar, "host"), name: "New" }, null);
  expect(created).toMatchObject({ ok: true, fields: { memory: "", hostId: "host" } });
  expect(checkDraft({ ...newBotDraft(bot.avatar, ""), name: "New" }, null)).toMatchObject({ ok: false, section: "identity" });
});

it("applies project roles: owning links, unlinking releases", () => {
  const start = base({ linkedProjectIds: [], ownedProjectIds: [] });
  const owner = withProjectRole(start, "a", "owner");
  expect(owner).toMatchObject({ linkedProjectIds: ["a"], ownedProjectIds: ["a"] });
  expect(withProjectRole(owner, "a", "member")).toMatchObject({ linkedProjectIds: ["a"], ownedProjectIds: [] });
  expect(withProjectRole(owner, "a", "none")).toMatchObject({ linkedProjectIds: [], ownedProjectIds: [] });
});

it("keeps unsaved drafts per bot in the tab and ignores unreadable ones", () => {
  const saved = base(); const draft = { ...saved, soul: "Unsaved" };
  saveStoredDraft("bot", saved, draft); saveStoredDraft("new", null, draft);
  expect(loadStoredDraft("bot")).toEqual({ v: 1, base: saved, draft });
  expect(storedDraftKeys()).toEqual(new Set(["bot", "new"]));
  clearStoredDraft("bot");
  expect(loadStoredDraft("bot")).toBeNull();
  sessionStorage.setItem("bots:draft:broken", "{nope");
  expect(loadStoredDraft("broken")).toBeNull();
  expect(localStorage.getItem("bots:draft:new")).toBeNull();
});

it("reads the page route and builds deep links to a section", () => {
  expect(parseBotsRoute("")).toEqual({ kind: "list" });
  expect(parseBotsRoute("new")).toEqual({ kind: "new" });
  expect(parseBotsRoute("bot%201")).toEqual({ kind: "bot", botId: "bot 1", section: null });
  expect(parseBotsRoute("b/projects")).toEqual({ kind: "bot", botId: "b", section: "projects" });
  expect(parseBotsRoute("b/unknown")).toEqual({ kind: "bot", botId: "b", section: null });
  expect(botSubPath("b", "memory")).toBe("b/memory"); expect(botSubPath("b")).toBe("b");
});
