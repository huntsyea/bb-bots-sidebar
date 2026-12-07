// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, renderHook, waitFor, within } from "@testing-library/react";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";
import { renderSlot } from "./sidebar-host";
import { rpcContract, type BotMetadata } from "../contract";
import { saveStoredDraft, draftFromBot } from "../lib/bot-draft";
import { publishBotName } from "../lib/bots-page";
import { bot, personalProjectId } from "./fixtures";

const app = await loadPluginApp(() => import("../app"));
afterEach(async () => { cleanup(); await new Promise(resolve => setTimeout(resolve, 0)); });

function host(bots: BotMetadata[] = [
  { ...bot, id: "one", name: "Warden", role: "Keeper", sectionId: "ops", linkedProjectIds: ["project", "second"] },
  { ...bot, id: "two", name: "Scout", role: "", sectionId: null, linkedProjectIds: [], hiddenUntilActivity: true, mainThreadId: null },
]) {
  return {
    rpc: {
      bots_list: () => ({ bots: [...bots], hosts: [{ id: "host", name: "MacBook", connected: true }], sections: [{ id: "ops", name: "Operations", order: 0 }], projects: [{ id: "project", name: "Project" }], threadBindings: [], warnings: [], personalProjectId, projectOwners: [] }),
      bot_prepare: (raw: unknown) => bots.find((entry) => entry.id === rpcContract.bot_prepare.input.parse(raw).botId)!,
      bot_delete: (raw: unknown) => {
        const input = rpcContract.bot_delete.input.parse(raw);
        if (!input.dryRun) bots.splice(bots.findIndex((entry) => entry.id === input.botId), 1);
        return { summary: { kind: "delete", botId: input.botId, botName: "Warden", removes: [], keeps: [] } as never, blockers: [], exportPath: input.dryRun ? null : "/private/export.json" };
      },
    },
  };
}

it("registers one page with its own sidebar, hidden from navigation, and a Bots section in Settings", () => {
  expect(app.navPanels).toHaveLength(1);
  expect(app.navPanels[0]).toMatchObject({ title: "Bots", path: "bots", experimental_hideFromNavigation: true });
  expect(app.navPanels[0]!.experimental_sidebar).toBeTypeOf("function");
  expect(app.settingsSections.map((section) => ({ id: section.id, title: section.title }))).toEqual([{ id: "bots", title: "Bots" }]);
});

it("lists bots by section with their facts and opens one, or a new one", async () => {
  saveStoredDraft("two", null, draftFromBot(bot, []));
  const slot = renderSlot(app.navPanels[0]!, { subPath: "" }, host());
  const operations = await slot.findByRole("list", { name: "Operations" });
  expect(within(operations).getByText("Keeper · MacBook · 2 projects")).toBeTruthy();
  const main = slot.getByRole("list", { name: "Main" });
  expect(within(main).getByText("Hidden")).toBeTruthy(); expect(within(main).getByText("Unsaved")).toBeTruthy();
  expect(within(main).getByText("MacBook")).toBeTruthy();
  fireEvent.click(within(operations).getByRole("button", { name: /Warden/ }));
  fireEvent.click(slot.getByRole("button", { name: "New bot" }));
  expect(slot.inspection.navigateCalls).toEqual([
    { method: "toPluginPanel", path: "bots", options: { subPath: "one" } },
    { method: "toPluginPanel", path: "bots", options: { subPath: "new" } },
  ]);
});

it("offers to create the first bot when there are none", async () => {
  const slot = renderSlot(app.navPanels[0]!, { subPath: "" }, host([]));
  await slot.findByText(/No bots yet/);
  expect(slot.getAllByRole("button", { name: "New bot" })).toHaveLength(2);
});

it("lists the same bots in Settings and links to the page", async () => {
  const slot = renderSlot(app.settingsSections[0]!, {}, host());
  fireEvent.click(await slot.findByRole("button", { name: /Scout/ }));
  fireEvent.click(slot.getByRole("button", { name: "New bot" }));
  fireEvent.click(slot.getByRole("button", { name: "Open Bots page" }));
  expect(slot.inspection.navigateCalls).toEqual([
    { method: "toPluginPanel", path: "bots", options: { subPath: "two" } },
    { method: "toPluginPanel", path: "bots", options: { subPath: "new" } },
    { method: "toPluginPanel", path: "bots" },
  ]);
});

it("marks the open bot in the page sidebar and switches between bots", async () => {
  const slot = renderSlot({ component: app.navPanels[0]!.experimental_sidebar! }, { subPath: "one/memory" }, host());
  const current = await slot.findByRole("button", { name: "Warden" });
  expect(current.getAttribute("aria-current")).toBe("page");
  expect(slot.getByRole("button", { name: "Scout" }).getAttribute("aria-current")).toBeNull();
  fireEvent.click(slot.getByRole("button", { name: "Scout" }));
  fireEvent.click(slot.getByRole("button", { name: "All bots" }));
  expect(slot.inspection.navigateCalls).toEqual([
    { method: "toPluginPanel", path: "bots", options: { subPath: "two" } },
    { method: "toPluginPanel", path: "bots" },
  ]);
});

it("titles the page with a breadcrumb to the bot", () => {
  const title = app.navPanels[0]!.experimental_usePageTitle!;
  const slot = renderSlot({ component: () => null }, {}, host());
  slot.unmount();
  publishBotName("one", "Warden");
  // The hook needs the plugin runtime the slot renderer installs.
  const wrapper = renderSlot({ component: function Titles() {
    const list = title({ subPath: "" }); const one = title({ subPath: "one" }); const created = title({ subPath: "new" });
    return <output>{JSON.stringify([list, one, created])}</output>;
  } }, {}, host());
  const [list, one, created] = JSON.parse(wrapper.container.querySelector("output")!.textContent!);
  expect(list).toBeNull();
  expect(one.breadcrumbs.map((crumb: { label: string }) => crumb.label)).toEqual(["All bots", "Warden"]);
  expect(one.breadcrumbs[0].to).toMatch(/^\/plugins\/[^/]+\/bots$/);
  expect(created.breadcrumbs[1].label).toBe("New bot");
  void renderHook;
});

it("says so when the bot is gone and offers the list", async () => {
  const slot = renderSlot(app.navPanels[0]!, { subPath: "missing" }, { rpc: { ...host().rpc, bot_prepare: () => { throw new Error("Bot not found"); } } });
  await slot.findByText("This bot no longer exists.");
  fireEvent.click(slot.getByRole("button", { name: "All bots" }));
  expect(slot.inspection.navigateCalls).toEqual([{ method: "toPluginPanel", path: "bots" }]);
});

it("opens the bot's main conversation and deletes the bot from its page", async () => {
  const slot = renderSlot(app.navPanels[0]!, { subPath: "one" }, host());
  const form = await slot.findByRole("form", { name: "Edit bot" });
  fireEvent.click(within(form).getByRole("button", { name: "Open chat" }));
  expect(slot.inspection.navigateCalls).toContainEqual(expect.objectContaining({ method: "toThread", threadId: "main" }));
  fireEvent.click(within(form).getByRole("button", { name: "Delete bot…" }));
  const dialog = await slot.findByRole("dialog");
  const confirm = await within(dialog).findByRole("button", { name: /^Delete/ });
  await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(confirm);
  await waitFor(() => expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_delete", input: { botId: "one", expectedUpdatedAt: bot.updatedAt } }));
});
