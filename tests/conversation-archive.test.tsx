import { expandBot } from "./select-helper";
// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, within } from "@testing-library/react";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";
import { renderSlot } from "./sidebar-host";
import { bot, personalProjectId, thread } from "./fixtures";

const app = await loadPluginApp(() => import("../app"));
afterEach(cleanup);
async function mount(personal: boolean, offerArchive = true) {
  const rows = [thread("main", 200), thread("root", 150), thread("child", 140, { parentThreadId: "root" }),
    thread("main-child", 1, { parentThreadId: "main" }), thread("old-leaf", 1, { title: null, titleFallback: "Older conversation" }),
    thread("archived", 500, { isArchived: true }), ...Array.from({ length: 9 }, (_, i) => thread(`recent-${i}`, 100 - i)),
  ].map(row => ({ ...row, projectId: personal ? personalProjectId : "project" }));
  const onNavigate = vi.fn();
  const slot = renderSlot(app.threadLists[0]!, { activeThreadId: "root", activeProjectId: rows[0]!.projectId, isCompactViewport: false, onNavigate, experimental_scrollElement: document.body }, {
    ...(offerArchive ? {} : { threadActions: () => [] }),
    sidebarThreads: { projects: [{ id: rows[0]!.projectId, name: "Project", isPersonal: personal, href: "/projects/project", settingsHref: "/projects/project/settings" }], threads: rows },
    rpc: { bots_list: () => ({ bots: personal ? [] : [bot], personalProjectId, hosts: [], sections: [], projects: [], warnings: [], threadBindings: personal ? [] : rows.filter(row => !row.parentThreadId).map(row => ({ threadId: row.id, botId: bot.id })) }) },
  });
  if (!personal) await expandBot(slot, "Test bot");
  await slot.findByText("Conversation root");
  return { slot, onNavigate };
}

it.each([false, true])("requests native archive without prematurely hiding rows before confirmation (Chats=%s)", async (personal) => {
  const { slot, onNavigate } = await mount(personal);
  const link = slot.container.querySelector('[data-sidebar-thread-id="root"]')!;
  const row = link.parentElement!;
  const archive = within(row).getByRole("button", { name: "Archive Conversation root" });
  expect(archive.closest("a")).toBeNull();
  // The count and disclosure stay at the right end of the row. Chats rows put the
  // inline archive before it; bot rows put complete, then archive, before it.
  const disclosure = within(row).getByRole("button", { name: "Expand children of Conversation root" });
  expect(row.firstElementChild).toBe(link); expect(row.lastElementChild).toBe(disclosure);
  if (personal) { expect(archive.previousElementSibling).toBe(link); expect(disclosure.previousElementSibling).toBe(archive); }
  else {
    const actions = disclosure.previousElementSibling!;
    expect(actions.classList.contains("conversation-actions")).toBe(true); expect(actions.previousElementSibling).toBe(link);
    expect(actions.firstElementChild?.getAttribute("data-complete-thread-id")).toBe("root");
    expect(actions.lastElementChild).toBe(archive);
  }
  fireEvent.click(archive, { ctrlKey: true });
  expect(slot.nativeActionCalls).toEqual([{ key: "bb--core/archive", threadId: "root" }]);
  expect(slot.container.querySelector('[data-sidebar-thread-id="root"]')).not.toBeNull();
  expect(onNavigate).not.toHaveBeenCalled(); expect(slot.inspection.navigateCalls).toEqual([]);
  expect(slot.inspection.rpcCalls.map(call => call.method).filter(method => method !== "workflow_runs")).toEqual(["bots_list"]);
});

it.each([false, true])("gives each expanded child its own archive action (Chats=%s)", async (personal) => {
  const { slot } = await mount(personal);
  fireEvent.click(slot.getByRole("button", { name: "Expand children of Conversation root" }));
  fireEvent.click(slot.getByRole("button", { name: "Archive Conversation child" }));
  expect(slot.nativeActionCalls).toEqual([{ key: "bb--core/archive", threadId: "child" }]);
  expect(slot.queryByText("Conversation child")).not.toBeNull();
  expect(slot.queryByRole("button", { name: /children of Conversation root/ })).not.toBeNull();
});

it.each([false, true])("supports archiving overflow rows without opening a conversation (Chats=%s)", async (personal) => {
  const { slot, onNavigate } = await mount(personal);
  if (personal) expect(slot.queryByRole("button", { name: "Archive Older conversation" })).toBeNull();
  if (personal) fireEvent.click(slot.getByRole("button", { name: /^\d+ Other$/ }));
  const archive = slot.getByRole("button", { name: "Archive Older conversation" });
  expect(archive.getAttribute("data-archive-thread-id")).toBe("old-leaf");
  fireEvent.keyDown(archive, { key: "Enter" }); fireEvent.click(archive, { detail: 0 });
  expect(slot.nativeActionCalls).toEqual([{ key: "bb--core/archive", threadId: "old-leaf" }]);
  expect(onNavigate).not.toHaveBeenCalled();
});

it("archives a main child, never the bot identity or main pointer", async () => {
  const { slot } = await mount(false);
  expect(slot.container.querySelector(".project-row .conversation-archive")).toBeNull();
  expect(slot.queryByRole("button", { name: "Archive Conversation archived" })).toBeNull();
  fireEvent.click(slot.getByRole("button", { name: "Expand children of Conversation main" }));
  fireEvent.click(slot.getByRole("button", { name: "Archive Conversation main-child" }));
  expect(slot.nativeActionCalls).toEqual([{ key: "bb--core/archive", threadId: "main-child" }]);
  expect(slot.inspection.rpcCalls.map(call => call.method).filter(method => method !== "workflow_runs")).toEqual(["bots_list"]);
});

it("disables archive while BB offers no archive action for the conversation", async () => {
  const { slot } = await mount(false, false);
  const archive = slot.getByRole("button", { name: "Archive Conversation root" });
  expect(archive.hasAttribute("disabled")).toBe(true);
  fireEvent.click(archive);
  fireEvent.contextMenu(slot.getByText("Conversation root"));
  expect(slot.queryByRole("menuitem", { name: "Archive conversation" })).toBeNull();
  expect(slot.nativeActionCalls).toEqual([]);
  expect(slot.getByText("Conversation root")).toBeTruthy();
});
