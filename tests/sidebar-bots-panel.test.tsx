// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { bot, personalProjectId, sidebarProject, thread } from "./fixtures";

const app = await loadPluginApp(() => import("../app"));
let body: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  // Stand-in for BB's sidebar shell: the body holds the thread-list content.
  body = document.createElement("div");
  body.dataset.testid = "app-sidebar-body";
  body.innerHTML = `<div data-sidebar="content">Thread list</div>`;
  document.body.append(body);
});
afterEach(() => { cleanup(); body.remove(); });

const botsList = () => ({ personalProjectId, bots: [bot], hosts: [{ id: "host", name: "Local", connected: true }], sections: [], projects: [{ id: "project", name: "Project" }], threadBindings: [{ threadId: "main", botId: bot.id }], warnings: [] });
function mountPanel(initial: string) {
  let provider = initial;
  const set = vi.fn((input: unknown) => {
    provider = (input as { mode: string }).mode === "bots" ? "bots-sidebar/bot-projects" : "thread-list/thread-list";
    return { provider };
  });
  const slot = renderSlot(app.appOverlays[0]!, {}, {
    sidebarThreads: { projects: [sidebarProject("project", "Project"), sidebarProject("personal", "Personal", true)], threads: [thread("main", 1000)] },
    rpc: { sidebar_mode_get: () => ({ provider }), sidebar_mode_set: set, bots_list: botsList },
  });
  return { slot, set };
}
const toggle = () => within(body).getByRole("button", { name: "Bots" });

it("registers the Bots panel as an app overlay and keeps the full list as an optional thread list", () => {
  expect(app.appOverlays.map((overlay) => overlay.id)).toEqual(["sidebar-bots-panel"]);
  expect(app.threadLists.map((list) => list.id)).toEqual(["bot-projects"]);
});

it("renders the bots directly above the sidebar's thread list without tabs", async () => {
  mountPanel("thread-list/thread-list");
  await within(body).findByText("Test bot");
  const host = body.querySelector("[data-bots-sidebar-mode-tabs]")!;
  expect(host.nextElementSibling?.getAttribute("data-sidebar")).toBe("content");
  expect(within(body).queryByRole("tablist")).toBeNull();
  expect(body.textContent).toContain("Thread list");
});

it("collapses and expands, remembering the choice", async () => {
  mountPanel("thread-list/thread-list");
  await within(body).findByText("Test bot");
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(toggle());
  await waitFor(() => expect(within(body).queryByText("Test bot")).toBeNull());
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  expect(localStorage.getItem("bots:panel-open")).toBe("false");
  fireEvent.click(toggle());
  await within(body).findByText("Test bot");
  expect(localStorage.getItem("bots:panel-open")).toBe("true");
});

it("starts collapsed when it was left collapsed", async () => {
  localStorage.setItem("bots:panel-open", "false");
  mountPanel("thread-list/thread-list");
  await waitFor(() => expect(toggle().getAttribute("aria-expanded")).toBe("false"));
  expect(within(body).queryByText("Test bot")).toBeNull();
});

it("moves a list pinned by the old Bots tab back to the Threads list", async () => {
  const { set } = mountPanel("bots-sidebar/bot-projects");
  await waitFor(() => expect(set).toHaveBeenCalledWith({ mode: "threads" }));
});

it("leaves the Threads list choice alone", async () => {
  const { set } = mountPanel("thread-list/thread-list");
  await within(body).findByText("Test bot");
  expect(set).not.toHaveBeenCalled();
});

it("hides itself while the full Bots list is the sidebar's list", async () => {
  body.innerHTML = `<div data-sidebar="content"><div class="bots-sidebar">Full bots list</div></div>`;
  mountPanel("__automatic__");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(within(body).queryByRole("button", { name: "Bots" })).toBeNull();
});

it("re-anchors when the sidebar re-renders its content", async () => {
  mountPanel("thread-list/thread-list");
  await within(body).findByText("Test bot");
  body.innerHTML = `<div data-sidebar="content">Replaced list</div>`;
  await waitFor(() => expect(body.querySelector("[data-bots-sidebar-mode-tabs]")?.nextElementSibling?.textContent).toBe("Replaced list"));
});

it("shows only bots by default and opts into unassigned chats from the + menu", async () => {
  const slot = renderSlot(app.threadLists[0]!, {
    activeThreadId: null, activeProjectId: null, isCompactViewport: false, onNavigate: vi.fn(), experimental_scrollElement: document.body,
  }, {
    sidebarThreads: {
      projects: [sidebarProject("project", "Project"), sidebarProject("personal", "Personal", true)],
      threads: [thread("main", 1000), thread("chat", 200, { projectId: "personal", environment: null })],
    },
    rpc: { bots_list: () => ({ personalProjectId, bots: [bot], hosts: [{ id: "host", name: "Local", connected: true }], sections: [], projects: [{ id: "project", name: "Project" }], threadBindings: [{ threadId: "main", botId: bot.id }], warnings: [] }) },
  });
  await slot.findByText("Test bot");
  expect(slot.queryByText("Conversation chat")).toBeNull();
  fireEvent.keyDown(slot.getByRole("button", { name: "Create…" }), { key: "ArrowDown" });
  fireEvent.click(await slot.findByRole("menuitemcheckbox", { name: "Show unassigned chats" }));
  expect(await slot.findByText("Conversation chat")).toBeTruthy();
  expect(localStorage.getItem("bots:show-chats")).toBe("true");
});
