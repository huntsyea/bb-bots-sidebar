// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";
import { renderSlot } from "./sidebar-host";
import { BotActivityBadge } from "../components/bot-activity-badge";
import { BotNotificationPulse } from "../components/bot-notification-pulse";
import { bot, personalProjectId, thread } from "./fixtures";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const running = (id: string) => thread(id, 100, { indicator: "runtime" });

it("shows a dedicated main spinner even with no other active conversations", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[running("main")]} />);
  expect(view.getByRole("img", { name: "First conversation: Working" })).toBeTruthy();
  expect(view.container.querySelector(".bot-main-activity .conversation-status-working")).not.toBeNull();
  expect(view.container.querySelectorAll(".bot-other-working-dot")).toHaveLength(0);
});

it("places three other-conversation dots before the main spinner", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[running("main"), running("a"), running("b"), running("c")]} />);
  const badge = view.getByRole("img", { name: "First conversation: Working; 3 other conversations working" });
  expect(badge.getAttribute("data-other-working-count")).toBe("3");
  expect(badge.querySelectorAll(".bot-other-working-dot")).toHaveLength(3);
  expect(badge.lastElementChild?.className).toBe("bot-main-activity");
});

it("does not imply the main is working when only other threads are active", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[thread("main", 1), running("other")]} />);
  expect(view.getByRole("img", { name: "First conversation: Done; 1 other conversation working" })).toBeTruthy();
  expect(view.container.querySelector(".bot-main-activity .conversation-status-working")).toBeNull();
  expect(view.container.querySelector(".bot-main-activity .conversation-status-done")).not.toBeNull();
});

it.each([null, "missing"])("keeps other activity separate from an unavailable main (%s)", (mainThreadId) => {
  const view = render(<BotActivityBadge mainThreadId={mainThreadId} threads={[running("other")]} />);
  expect(view.getByRole("img", { name: "First conversation unavailable; 1 other conversation working" })).toBeTruthy();
  expect(view.container.querySelector(".bot-main-activity")).toBeNull();
  expect(view.container.querySelector(".bot-main-activity-placeholder")).not.toBeNull();
});

it("bounds activity to three slots and exposes the exact overflow count", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[running("main"), ...Array.from({ length: 20 }, (_, i) => running(`other-${i}`))]} />);
  const badge = view.getByRole("img", { name: /20 other conversations working/ });
  expect(badge.getAttribute("title")).toContain("20 other conversations working");
  expect(badge.querySelectorAll(".bot-other-working-dot")).toHaveLength(2);
  expect(badge.querySelector(".bot-other-working-overflow")?.textContent).toBe("+");
});

it("counts each background-working conversation once, ignoring archived and waiting threads", () => {
  const background = thread("background", 10, { indicator: "unread-success", isUnread: true, activity: { workflows: 2, backgroundAgents: 5, backgroundCommands: 3, planMode: 0 } });
  const view = render(<BotActivityBadge mainThreadId="main" threads={[
    running("main"), background, { ...running("archived"), isArchived: true },
    { ...running("waiting"), hasPendingInteraction: true }, thread("waiting-indicator", 1, { indicator: "waiting-for-input" }),
  ]} />);
  expect(view.getByRole("img", { name: /1 other conversation working/ })).toBeTruthy();
  expect(view.container.querySelectorAll(".bot-other-working-dot")).toHaveLength(1);
  expect(view.container.querySelector(".bot-done-badge")).toBeNull();
});

it("keeps main waiting status distinct from working", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[{ ...running("main"), hasPendingInteraction: true }]} />);
  expect(view.getByRole("img", { name: "First conversation: Waiting for input" })).toBeTruthy();
  expect(view.container.querySelector(".conversation-status-waiting")).not.toBeNull();
  expect(view.container.querySelector(".conversation-status-working")).toBeNull();
});

it("does not let unread completion hide ongoing activity, but retains unread errors", () => {
  const done = thread("done", 1, { indicator: "unread-success", isUnread: true });
  const view = render(<BotActivityBadge mainThreadId="main" threads={[running("main"), done]} />);
  expect(view.container.querySelector(".conversation-status-working")).not.toBeNull();
  expect(view.container.querySelector(".bot-done-badge")).toBeNull();
  view.rerender(<BotActivityBadge mainThreadId="main" threads={[running("main"), { ...done, indicator: "unread-error" }]} />);
  expect(view.getByRole("img", { name: "Finished conversation has an unread error" }).getAttribute("data-with-activity")).toBe("true");
  expect(view.container.querySelector(".conversation-status-working")).not.toBeNull();
});

it("removes activity when work finishes and keeps unread completion as a dot, not a check", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[running("main"), running("other")]} />);
  view.rerender(<BotActivityBadge mainThreadId="main" threads={[thread("main", 1, { indicator: "unread-success", isUnread: true })]} />);
  expect(view.container.querySelector(".bot-activity-badge")).toBeNull();
  const done = view.getByRole("img", { name: "Finished conversation is unread" });
  expect(done.querySelector("svg")).toBeNull();
  view.rerender(<BotActivityBadge mainThreadId="main" threads={[thread("main", 1)]} />);
  expect(view.container.childElementCount).toBe(0);
});

it("keeps a solid green or red dot, without a glyph, until the conversation is read", () => {
  const view = render(<BotActivityBadge mainThreadId="main" threads={[thread("main", 1, { indicator: "unread-success", isUnread: true })]} />);
  const done = view.getByRole("img", { name: "Finished conversation is unread" });
  expect(done.className).toContain("bot-done-badge");
  expect(done.querySelector("svg")).toBeNull();
  view.rerender(<BotActivityBadge mainThreadId="main" threads={[thread("main", 1, { indicator: "unread-error", isUnread: true })]} />);
  const error = view.getByRole("img", { name: "Finished conversation has an unread error" });
  expect(error.className).toContain("bot-done-badge-error");
  expect(error.querySelector("svg")).toBeNull();
  view.rerender(<BotActivityBadge mainThreadId="main" threads={[thread("main", 1, { indicator: "unread-success" })]} />);
  expect(view.container.childElementCount).toBe(0);
});

it("pulses once when a finished or failed conversation becomes unread", () => {
  const view = render(<BotNotificationPulse unreadDone={false} unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  const shell = () => view.container.querySelector<HTMLElement>(".bot-icon-shell")!;
  expect(shell().hasAttribute("data-pulse")).toBe(false);
  view.rerender(<BotNotificationPulse unreadDone unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  expect(shell().getAttribute("data-pulse")).toBe("done");
  view.rerender(<BotNotificationPulse unreadDone unreadError dropActive={false}>avatar</BotNotificationPulse>);
  expect(shell().getAttribute("data-pulse")).toBe("error");
});

it("does not pulse on a mount that is already unread, and stops after the animation", () => {
  const view = render(<BotNotificationPulse unreadDone unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  const shell = () => view.container.querySelector<HTMLElement>(".bot-icon-shell")!;
  expect(shell().hasAttribute("data-pulse")).toBe(false);
  // Activity changes alone (the wrapper turning into a drop zone) never flash it.
  view.rerender(<BotNotificationPulse unreadDone unreadError={false} dropActive>avatar</BotNotificationPulse>);
  expect(shell().hasAttribute("data-pulse")).toBe(false);
  // Reading the conversation and finishing another one does pulse once…
  view.rerender(<BotNotificationPulse unreadDone={false} unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  view.rerender(<BotNotificationPulse unreadDone unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  expect(shell().getAttribute("data-pulse")).toBe("done");
  // …and the wrapper clears itself when that one-shot animation ends.
  // jsdom has no AnimationEvent, so React 19 subscribes to the prefixed name.
  act(() => {
    shell().dispatchEvent(new Event("animationend", { bubbles: true }));
    shell().dispatchEvent(new Event("webkitAnimationEnd", { bubbles: true }));
  });
  expect(shell().hasAttribute("data-pulse")).toBe(false);
});

it("expires a pulse without animationend, so reduced motion never leaves it set", () => {
  vi.useFakeTimers();
  const view = render(<BotNotificationPulse unreadDone={false} unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  const shell = () => view.container.querySelector<HTMLElement>(".bot-icon-shell")!;
  view.rerender(<BotNotificationPulse unreadDone unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  expect(shell().getAttribute("data-pulse")).toBe("done");
  act(() => { vi.advanceTimersByTime(1400); });
  expect(shell().hasAttribute("data-pulse")).toBe(false);
});

it("clears an in-flight pulse as soon as the conversation is read", () => {
  const view = render(<BotNotificationPulse unreadDone={false} unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  const shell = () => view.container.querySelector<HTMLElement>(".bot-icon-shell")!;
  view.rerender(<BotNotificationPulse unreadDone unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  expect(shell().getAttribute("data-pulse")).toBe("done");
  view.rerender(<BotNotificationPulse unreadDone={false} unreadError={false} dropActive={false}>avatar</BotNotificationPulse>);
  expect(shell().hasAttribute("data-pulse")).toBe(false);
});

const app = await loadPluginApp(() => import("../app"));
it("shows activity at the avatar, unfolds working bots, and leaves child disclosure alone", async () => {
  const onNavigate = vi.fn();
  const rows = [running("main"), { ...running("child"), parentThreadId: "main" }, running("topic"), running("second-topic"), running("another-bot"), running("unassigned")];
  const slot = renderSlot(app.threadLists[0]!, { activeThreadId: null, activeProjectId: "project", isCompactViewport: false, onNavigate, experimental_scrollElement: document.body }, {
    sidebarThreads: { projects: [{ id: "project", name: "Shared project", isPersonal: false, href: "/projects/project", settingsHref: "/projects/project/settings" }], threads: rows },
    rpc: { bots_list: () => ({ bots: [bot, { ...bot, id: "other-bot", name: "Other bot", mainThreadId: "another-bot" }], hosts: [], sections: [], projects: [], personalProjectId, warnings: [], threadBindings: rows.filter(row => row.id !== "unassigned").map(row => ({ threadId: row.id, botId: row.id === "another-bot" ? "other-bot" : bot.id })) }) },
  });
  await slot.findByText(bot.name);
  const row = slot.getByText(bot.name).closest<HTMLElement>(".project-row")!;
  expect(within(row).getByRole("img", { name: "First conversation: Working; 3 other conversations working" }).closest(".bot-icon-shell")).not.toBeNull();
  expect(slot.queryByText("Conversation child")).toBeNull();
  // Working conversations unfold their bot; children keep their own disclosure.
  const disclosure = within(row).getByRole("button", { name: "Collapse conversations for Test bot" });
  expect(disclosure.getAttribute("aria-expanded")).toBe("true");
  expect(disclosure.textContent).toBe("3");
  expect(slot.queryByText("Conversation child")).toBeNull();
  fireEvent.click(slot.getByRole("button", { name: "Expand children of Conversation main" }));
  expect(slot.getByText("Conversation child")).toBeTruthy();
  expect(slot.inspection.navigateCalls).toEqual([]);
  expect(onNavigate).not.toHaveBeenCalled();
});
