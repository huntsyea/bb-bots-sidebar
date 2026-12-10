// @vitest-environment jsdom
// BBP-88: the Bots panel on phone-width viewports and coarse pointers.
// Desktop must render exactly as before; compact mode collapses the panel to a
// summary bar, gives the panel the drawer as its only scroll container while
// open, and makes every target at least 40px.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { bot, personalProjectId, sidebarProject, thread } from "./fixtures";
import { COMPACT_LAYOUT_QUERY } from "../hooks/use-compact-layout";

const app = await loadPluginApp(() => import("../app"));
const css = readFileSync(resolve(__dirname, "../style.css"), "utf8");

let body: HTMLElement;
let style: HTMLStyleElement;
let compact = false;
const queries: string[] = [];
/** Node 26's own global localStorage shadows jsdom's without --no-experimental-webstorage; bring a private one. */
class MemoryStorage implements Storage {
  #items = new Map<string, string>();
  get length() { return this.#items.size; }
  clear() { this.#items.clear(); }
  getItem(key: string) { return this.#items.get(key) ?? null; }
  key(index: number) { return [...this.#items.keys()][index] ?? null; }
  removeItem(key: string) { this.#items.delete(key); }
  setItem(key: string, value: string) { this.#items.set(key, String(value)); }
}
beforeEach(() => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  compact = false;
  queries.length = 0;
  vi.stubGlobal("matchMedia", (query: string) => {
    queries.push(query);
    return { matches: compact, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false };
  });
  style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  body = document.createElement("div");
  body.dataset.testid = "app-sidebar-body";
  body.innerHTML = `<div data-sidebar="content">Thread list</div>`;
  document.body.append(body);
});
afterEach(() => { cleanup(); body.remove(); style.remove(); vi.unstubAllGlobals(); });

const second = { ...bot, id: "second", name: "Second bot", role: "Researcher", mainThreadId: "other", order: 1, linkedProjectIds: ["project"] };
const threads = [
  thread("main", 1000),
  thread("child", 900, { parentThreadId: "main" }),
  thread("busy", 800, { activity: { workflows: 0, backgroundAgents: 1, backgroundCommands: 0, planMode: 0 } }),
  thread("done", 700),
  thread("other", 600, { hasPendingInteraction: true }),
];
function mountPanel() {
  return renderSlot(app.appOverlays[0]!, {}, {
    sidebarThreads: { projects: [sidebarProject("project", "Project"), sidebarProject("personal", "Personal", true)], threads },
    rpc: {
      sidebar_mode_get: () => ({ provider: "thread-list/thread-list" }), sidebar_mode_set: () => ({ provider: "thread-list/thread-list" }),
      bots_list: () => ({
        personalProjectId, bots: [bot, second], hosts: [{ id: "host", name: "Local", connected: true }], sections: [],
        projects: [{ id: "project", name: "Project" }], warnings: [],
        threadBindings: [{ threadId: "main", botId: bot.id }, { threadId: "busy", botId: bot.id }, { threadId: "done", botId: bot.id }, { threadId: "other", botId: second.id }],
        projectOwners: [{ projectId: "project", botId: bot.id }],
        completions: [{ threadId: "done", completedAt: 2000 }],
      }),
    },
  });
}
const host = () => body.querySelector<HTMLElement>("[data-bots-sidebar-mode-tabs]")!;
const panel = () => body.querySelector<HTMLElement>(".bots-sidebar-panel")!;
const toggle = () => within(body).getByRole("button", { name: /^Bots/ });
/** Busy bots unfold on their own; unfold the rest. */
function unfold(name: string) {
  const expand = within(body).queryByRole("button", { name: `Expand conversations for ${name}` });
  if (expand) fireEvent.click(expand);
}
const px = (value: string) => Number.parseFloat(value) || 0;
/** The tap area CSS guarantees: the larger of the declared size and its minimum. */
function target(element: Element) {
  const computed = getComputedStyle(element);
  return { width: Math.max(px(computed.width), px(computed.minWidth)), height: Math.max(px(computed.height), px(computed.minHeight)) };
}
function scrollContainers(root: Element) {
  return [root, ...Array.from(root.querySelectorAll("*"))].filter((element) => ["auto", "scroll"].includes(getComputedStyle(element).overflowY)
    || /\boverflow-(y-)?auto\b/.test(element.getAttribute("class") ?? ""));
}

it("asks for phone-width viewports and coarse pointers, as bb's own compact viewport does", async () => {
  mountPanel();
  await within(body).findByText("Test bot");
  expect(COMPACT_LAYOUT_QUERY).toBe("(max-width: 767.98px), (pointer: coarse)");
  expect(queries).toContain(COMPACT_LAYOUT_QUERY);
});

it("desktop: renders the panel exactly as before", async () => {
  mountPanel();
  await within(body).findByText("Test bot");
  await within(body).findByText("Second bot");
  expect(panel().className).toContain("max-h-[45vh]");
  expect(panel().hasAttribute("data-compact")).toBe(false);
  expect(host().hasAttribute("data-bots-panel-fill")).toBe(false);
  expect(within(body).getByRole("button", { name: "Create…" }).className).toContain("size-5");
  expect(host().innerHTML).toMatchSnapshot();
});

it("desktop: the open panel keeps the thread list beside it and remembers the shared preference", async () => {
  mountPanel();
  await within(body).findByText("Test bot");
  expect(getComputedStyle(body.querySelector("[data-sidebar=content]")!).display).not.toBe("none");
  fireEvent.click(toggle());
  expect(localStorage.getItem("bots:panel-open")).toBe("false");
  expect(localStorage.getItem("bots:panel-open-compact")).toBeNull();
});

it("compact: starts as a one-row summary bar so the thread list keeps the drawer", async () => {
  compact = true;
  mountPanel();
  await waitFor(() => expect(toggle().getAttribute("aria-expanded")).toBe("false"));
  expect(within(body).queryByText("Test bot")).toBeNull();
  expect(panel().getAttribute("data-compact")).toBe("true");
  expect(panel().className).not.toContain("max-h-[45vh]");
  expect(host().hasAttribute("data-bots-panel-fill")).toBe(false);
  expect(getComputedStyle(body.querySelector("[data-sidebar=content]")!).display).not.toBe("none");
  // The summary still tells you which bots need you without opening it.
  await waitFor(() => expect(toggle().textContent).toContain("2"));
  expect(toggle().textContent).toMatch(/1 waiting.*1 working/);
  // The desktop preference does not decide the phone default.
  expect(localStorage.getItem("bots:panel-open")).toBeNull();
});

it("compact: opening fills the drawer with one scroll container and hides the thread list until closed", async () => {
  compact = true;
  mountPanel();
  await waitFor(() => expect(toggle().getAttribute("aria-expanded")).toBe("false"));
  fireEvent.click(toggle());
  await within(body).findByText("Test bot");
  expect(localStorage.getItem("bots:panel-open-compact")).toBe("true");
  expect(localStorage.getItem("bots:panel-open")).toBeNull();
  expect(host().getAttribute("data-bots-panel-fill")).toBe("true");
  expect(getComputedStyle(body.querySelector("[data-sidebar=content]")!).display).toBe("none");
  expect(scrollContainers(host())).toHaveLength(1);
  fireEvent.click(toggle());
  await waitFor(() => expect(host().hasAttribute("data-bots-panel-fill")).toBe(false));
  expect(getComputedStyle(body.querySelector("[data-sidebar=content]")!).display).not.toBe("none");
  expect(localStorage.getItem("bots:panel-open-compact")).toBe("false");
});

it("compact: remembers an open panel separately from desktop", async () => {
  compact = true;
  localStorage.setItem("bots:panel-open", "false");
  localStorage.setItem("bots:panel-open-compact", "true");
  mountPanel();
  await within(body).findByText("Test bot");
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
});

it("compact: every control in the panel is at least 40px", async () => {
  compact = true;
  localStorage.setItem("bots:panel-open-compact", "true");
  mountPanel();
  await within(body).findByText("Test bot");
  // Unfold a bot, its children and its completed conversations, so every kind of control renders.
  unfold("Test bot");
  fireEvent.click(await within(body).findByRole("button", { name: /Expand children of/ }));
  fireEvent.click(await within(body).findByRole("button", { name: "1 completed" }));
  await within(body).findByText("Conversation done");
  const controls = [
    toggle(),
    within(body).getByRole("button", { name: "Create…" }),
    within(body).getByRole("button", { name: "New conversation with Test bot" }),
    within(body).getByRole("button", { name: "Collapse conversations for Test bot" }),
    within(body).getByRole("button", { name: /Collapse children of/ }),
    within(body).getByRole("button", { name: "Hide 1 completed" }),
    within(body).getByRole("checkbox", { name: /Mark incomplete/ }),
  ];
  for (const control of controls) {
    const size = target(control);
    expect(size.width, control.getAttribute("aria-label") ?? control.textContent ?? "").toBeGreaterThanOrEqual(40);
    expect(size.height, control.getAttribute("aria-label") ?? control.textContent ?? "").toBeGreaterThanOrEqual(40);
  }
  for (const row of Array.from(body.querySelectorAll(".project-row, .thread-row"))) expect(target(row).height).toBeGreaterThanOrEqual(40);
  // The navigation link fills its row, so the whole 40px row opens the conversation.
  for (const link of Array.from(body.querySelectorAll(".thread-row > a"))) expect(target(link).height).toBeGreaterThanOrEqual(40);
});

it("compact: conversation rows drop the inline complete/archive pair, which stays in the long-press menu", async () => {
  compact = true;
  localStorage.setItem("bots:panel-open-compact", "true");
  mountPanel();
  await within(body).findByText("Test bot");
  unfold("Test bot");
  const row = (await within(body).findByText("Conversation main")).closest(".thread-row")!;
  expect(getComputedStyle(row.querySelector(".conversation-actions")!).display).toBe("none");
  // A completed row keeps its box so completion can be undone with one tap.
  fireEvent.click(await within(body).findByRole("button", { name: "1 completed" }));
  const done = (await within(body).findByText("Conversation done")).closest(".thread-row")!;
  expect(getComputedStyle(done.querySelector(".conversation-actions")!).display).not.toBe("none");
  expect(getComputedStyle(done.querySelector(".conversation-archive")!).display).toBe("none");
});

it("compact: the bot subtitle wraps instead of truncating owned projects", async () => {
  compact = true;
  localStorage.setItem("bots:panel-open-compact", "true");
  mountPanel();
  await within(body).findByText("Test bot");
  const subtitle = body.querySelector(".project-row .bot-subtitle")!;
  expect(subtitle.textContent).toBe("Assistant · Project");
  expect(getComputedStyle(subtitle).whiteSpace).toBe("normal");
});
