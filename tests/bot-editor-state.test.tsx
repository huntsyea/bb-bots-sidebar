// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";
import { renderSlot } from "./sidebar-host";
import type { z } from "zod";
import { rpcContract, type BotMetadata } from "../contract";
import { bot, personalProjectId } from "./fixtures";

const app = await loadPluginApp(() => import("../app"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const hash = "a".repeat(64);
const hashes = { "SOUL.md": hash, "AGENTS.md": hash, "MEMORY.md": hash, "settings.json": hash };
type Update = z.infer<typeof rpcContract.bot_update.input>;
async function mount({ update, prepareFailures = 0, expectFailure = false, patch = {} }: { update?: (input: Update) => BotMetadata | Promise<BotMetadata>; prepareFailures?: number; expectFailure?: boolean; patch?: Partial<BotMetadata> } = {}) {
  let current: BotMetadata = { ...bot, id: "remote-bot", name: "Remote bot", hostId: "remote", stateReady: false, soul: "Stale cached identity" };
  const options = {
    rpc: {
      bots_list: () => ({ bots: [{ ...current }], hosts: [], sections: [], projects: [], warnings: [], personalProjectId, threadBindings: [{ botId: current.id, threadId: "main" }] }),
      bot_prepare: () => {
        if (prepareFailures-- > 0) throw new Error("Private state unavailable");
        if (!current.stateReady) current = { ...current, stateReady: true, soul: "Fresh private identity", agents: "Private instructions", memory: "- A private fact.\n", settings: { style: "concise" }, updatedAt: 10, stateHashes: hashes, ...patch };
        return current;
      },
      bot_update: async (raw: unknown) => {
        const input = rpcContract.bot_update.input.parse(raw);
        if (update) return await update(input);
        current = { ...current, name: input.name, role: input.role, avatar: input.avatar, soul: input.soul, memory: input.memory ?? current.memory, settings: input.settings ?? current.settings, updatedAt: current.updatedAt + 1 };
        return current;
      },
    },
  };
  const slot = renderSlot(app.navPanels[0]!, { subPath: "remote-bot" }, options);
  const form = expectFailure ? null : await slot.findByRole("form", { name: "Edit bot" });
  const remount = async () => { slot.unmount(); const next = renderSlot(app.navPanels[0]!, { subPath: "remote-bot" }, options); return { slot: next, form: await next.findByRole("form", { name: "Edit bot" }) }; };
  return { slot, form: form!, remount, getCurrent: () => current, changeCurrent: (change: Partial<BotMetadata>) => { current = { ...current, ...change }; } };
}
function file(form: HTMLElement, name: "SOUL.md" | "MEMORY.md" | "settings.json") {
  return within(form).getByRole<HTMLTextAreaElement>("textbox", { name });
}
const updates = (slot: { inspection: { rpcCalls: Array<{ method: string; input?: unknown }> } }) => slot.inspection.rpcCalls.filter(call => call.method === "bot_update");
const saved = (slot: Parameters<typeof updates>[0] & { queryByRole: (role: string, options: { name: string }) => HTMLElement | null }) => waitFor(() => expect(slot.queryByRole("button", { name: "Save bot" })).toBeNull());

it("shows the three active logical files on one page with one Save and no separate state action", async () => {
  const { slot, form } = await mount();
  expect(file(form, "SOUL.md").value).toBe("Fresh private identity");
  expect(file(form, "MEMORY.md").value).toBe("- A private fact.\n");
  expect(JSON.parse(file(form, "settings.json").value)).toEqual({ style: "concise" });
  expect(within(form).queryByRole("tab")).toBeNull();
  expect(slot.queryByRole("button", { name: "Save file" })).toBeNull();
  // Nothing to save yet: the save bar appears with the first change.
  expect(slot.queryByRole("button", { name: "Save bot" })).toBeNull();
  expect(slot.inspection.rpcCalls.every(call => ["bots_list", "bot_prepare"].includes(call.method))).toBe(true);
  expect(slot.inspection.navigateCalls).toEqual([]);
  expect(form.textContent).not.toMatch(/\/home\/|Home folder|Unrelated checkout/);
});

it("atomically submits all files with the revision the draft was read at", async () => {
  const { slot, form } = await mount();
  fireEvent.change(file(form, "SOUL.md"), { target: { value: "New soul\nSecond line" } });
  const memory = file(form, "MEMORY.md"); expect(fireEvent.keyDown(memory, { key: "Enter" })).toBe(true);
  fireEvent.change(memory, { target: { value: "- New memory.\n" } });
  fireEvent.change(file(form, "settings.json"), { target: { value: '{"style":"detailed","nested":{"enabled":true}}' } });
  expect(slot.getByText("Unsaved changes: Instructions, Memory, Settings")).toBeTruthy();
  expect(updates(slot)).toHaveLength(0);
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await saved(slot);
  expect(updates(slot)).toEqual([{ method: "bot_update", input: expect.objectContaining({ botId: "remote-bot", soul: "New soul\nSecond line", memory: "- New memory.\n", settings: { style: "detailed", nested: { enabled: true } }, expectedUpdatedAt: 10, expectedStateHashes: hashes }) }]);
  expect(slot.inspection.rpcCalls.some(call => call.method === "state_update")).toBe(false);
  expect(file(form, "SOUL.md").value).toBe("New soul\nSecond line");
});

it("keeps a draft through a failed save and a change made elsewhere, and names the conflict", async () => {
  const { slot, form, changeCurrent } = await mount({ update: () => { throw new Error("MEMORY.md changed while editing"); } });
  fireEvent.change(file(form, "MEMORY.md"), { target: { value: "Keep my memory draft" } });
  fireEvent.change(file(form, "settings.json"), { target: { value: '{"keep":"settings draft"}' } });
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  expect((await slot.findByRole("alert")).textContent).toContain("MEMORY.md changed");
  changeCurrent({ memory: "Changed elsewhere", soul: "Soul changed elsewhere", updatedAt: 20 });
  await act(async () => { await slot.behavior.emitRealtime("project-bots-changed", {}); });
  // The touched fields keep the draft; the untouched one takes the new value.
  expect(file(form, "MEMORY.md").value).toBe("Keep my memory draft");
  expect(file(form, "settings.json").value).toBe('{"keep":"settings draft"}');
  await waitFor(() => expect(file(form, "SOUL.md").value).toBe("Soul changed elsewhere"));
  expect(slot.getByText(/Memory changed elsewhere while you were editing/)).toBeTruthy();
  expect(updates(slot)).toHaveLength(1);
  fireEvent.click(slot.getByRole("button", { name: "Use latest" }));
  expect(file(form, "MEMORY.md").value).toBe("Changed elsewhere");
  expect(file(form, "settings.json").value).toBe('{"keep":"settings draft"}');
});

it("saves against the newest revision after a change made elsewhere", async () => {
  const { slot, form, changeCurrent } = await mount();
  fireEvent.change(within(form).getByRole("textbox", { name: "Bot name" }), { target: { value: "Renamed" } });
  changeCurrent({ memory: "The bot learned this", updatedAt: 20, stateHashes: { ...hashes, "MEMORY.md": "b".repeat(64) } });
  await act(async () => { await slot.behavior.emitRealtime("project-bots-changed", {}); });
  await waitFor(() => expect(file(form, "MEMORY.md").value).toBe("The bot learned this"));
  expect(slot.queryByText(/changed elsewhere/)).toBeNull();
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await saved(slot);
  const input = updates(slot)[0]!.input;
  expect(input).toMatchObject({ name: "Renamed", expectedUpdatedAt: 20, expectedStateHashes: { "MEMORY.md": "b".repeat(64) } });
  expect(input).not.toHaveProperty("memory");
});

it("restores an unsaved draft after leaving the page, and Discard drops it", async () => {
  const { form, remount } = await mount();
  fireEvent.change(file(form, "SOUL.md"), { target: { value: "Half-written instructions" } });
  const back = await remount();
  expect(file(back.form, "SOUL.md").value).toBe("Half-written instructions");
  expect(back.slot.getByText("Your unsaved changes from earlier were restored.")).toBeTruthy();
  fireEvent.click(back.slot.getAllByRole("button", { name: "Discard" })[0]!);
  expect(file(back.form, "SOUL.md").value).toBe("Fresh private identity");
  expect(back.slot.queryByRole("button", { name: "Save bot" })).toBeNull();
  expect(sessionStorage.length).toBe(0);
});

it.each(["{", "[]", "null", "4", '{"limit":1e400}'])("retains invalid settings %s without partially saving other fields", async (invalid) => {
  const { slot, form } = await mount();
  fireEvent.change(file(form, "MEMORY.md"), { target: { value: "Unsaved memory" } });
  fireEvent.change(file(form, "settings.json"), { target: { value: invalid } });
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await slot.findByRole("alert");
  expect(file(form, "settings.json").value).toBe(invalid);
  expect(updates(slot)).toHaveLength(0);
  fireEvent.change(file(form, "settings.json"), { target: { value: '{"fixed":true}' } });
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await saved(slot);
  expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_update", input: expect.objectContaining({ memory: "Unsaved memory", settings: { fixed: true } }) });
});

it("rejects oversized canonical settings before any mutation", async () => {
  const { slot, form } = await mount(); const value = Object.fromEntries(Array.from({ length: 1500 }, (_, index) => [`k${index}`, 0]));
  expect(JSON.stringify(value).length).toBeLessThan(16384); expect(JSON.stringify(value, null, 2).length).toBeGreaterThan(16384);
  fireEvent.change(file(form, "settings.json"), { target: { value: JSON.stringify(value) } });
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  expect((await slot.findByRole("alert")).textContent).toContain("too large");
  expect(updates(slot)).toHaveLength(0);
});

it("does not expose stale cached state when preparation fails and allows reopening", async () => {
  const { slot, remount } = await mount({ prepareFailures: 1, expectFailure: true });
  expect((await slot.findByRole("alert")).textContent).toContain("Private state unavailable");
  expect(slot.queryByRole("form")).toBeNull(); expect(slot.queryByText("Stale cached identity")).toBeNull();
  const back = await remount();
  expect(file(back.form, "SOUL.md").value).toBe("Fresh private identity");
});

it("blocks duplicate writes and edits while a save is pending", async () => {
  let resolve!: (value: BotMetadata) => void; const response = new Promise<BotMetadata>(done => { resolve = done; });
  const { slot, form, getCurrent } = await mount({ update: () => response });
  fireEvent.change(file(form, "MEMORY.md"), { target: { value: "Save once" } });
  const save = slot.getByRole("button", { name: "Save bot" }); fireEvent.click(save); fireEvent.click(save);
  fireEvent.keyDown(file(form, "MEMORY.md"), { key: "s", metaKey: true });
  expect(updates(slot)).toHaveLength(1);
  expect(file(form, "settings.json").disabled).toBe(true);
  expect((slot.getByRole("button", { name: "Discard" }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => { resolve({ ...getCurrent(), memory: "Save once", updatedAt: 11 }); });
  await saved(slot);
  expect(file(form, "MEMORY.md").value).toBe("Save once");
});

it("saves with Cmd+S from a text field", async () => {
  const { slot, form } = await mount();
  fireEvent.change(file(form, "SOUL.md"), { target: { value: "Saved from the keyboard" } });
  fireEvent.keyDown(file(form, "SOUL.md"), { key: "s", metaKey: true });
  await saved(slot);
  expect(updates(slot)[0]!.input).toMatchObject({ soul: "Saved from the keyboard" });
});

it("has no bot AGENTS controls and retains an oversized memory draft without partial submission", async () => {
  const { slot, form } = await mount();
  expect(within(form).queryByText("AGENTS.md")).toBeNull();
  const memory = file(form, "MEMORY.md");
  fireEvent.change(memory, { target: { value: "x".repeat(3001) } });
  expect(memory.value).toHaveLength(3001);
  expect(within(form).getByText("3,001 / 3,000")).toBeTruthy();
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  expect((await slot.findByRole("alert")).textContent).toContain("3000 characters");
  expect(updates(slot)).toHaveLength(0);
  expect(file(form, "MEMORY.md").value).toHaveLength(3001);
  fireEvent.change(file(form, "MEMORY.md"), { target: { value: "x".repeat(3000) } });
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await saved(slot);
  expect(updates(slot)[0]!.input).toMatchObject({ memory: "x".repeat(3000) });
  expect(updates(slot)[0]!.input).not.toHaveProperty("agents");
});

it("reads legacy oversized memory and saves unrelated edits without rewriting it", async () => {
  const { slot, form } = await mount({ patch: { memory: "L".repeat(8000) } });
  expect(file(form, "MEMORY.md").value).toHaveLength(8000);
  fireEvent.change(within(form).getByRole("textbox", { name: "Bot name" }), { target: { value: "Renamed safely" } });
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await saved(slot);
  const input = updates(slot)[0]!.input;
  expect(input).toMatchObject({ name: "Renamed safely" });
  expect(input).not.toHaveProperty("memory");
});
