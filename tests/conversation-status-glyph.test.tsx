// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";
import type { PluginSidebarThread, PluginSidebarThreadRowStatus } from "@get-bb/plugin-sdk/app";
import { SidebarConversationStatus } from "../components/sidebar-conversation-status";
import { renderSlot } from "./sidebar-host";
import { thread } from "./fixtures";

afterEach(cleanup);

const scheduled: PluginSidebarThreadRowStatus = { icon: "Clock", label: "Scheduled task", tone: "default" };

/**
 * Every state `SidebarConversationStatus` decides between, with the glyph or the
 * approved completion dot that `main` draws for it. The expectations come from
 * main's precedence: pending input, then work, then an unread error, then a
 * draft, else the host's own indicator; BB's glyph when a draft, another
 * plugin's row status or a queued message is involved, our dot otherwise.
 */
const cases: Array<{
  name: string;
  /** A row the host could report: `indicator`, `status`, `runtimeStatus` and `queuedWork` agree. */
  row: Partial<PluginSidebarThread>;
  draft?: boolean;
  rowStatus?: PluginSidebarThreadRowStatus;
  glyph?: { indicator: string; rowStatus?: string };
  dot?: string;
}> = [
  { name: "pending interaction", row: { hasPendingInteraction: true }, dot: "waiting" },
  { name: "pending interaction with an unsent draft", row: { hasPendingInteraction: true }, draft: true, glyph: { indicator: "waiting-for-input" } },
  { name: "pending interaction while working", row: { hasPendingInteraction: true, indicator: "runtime", status: "active", runtimeStatus: "active" }, dot: "waiting" },
  { name: "pending interaction on an unread failed thread", row: { hasPendingInteraction: true, indicator: "unread-error", status: "error", isUnread: true }, dot: "waiting" },
  { name: "pending interaction on an unread failed thread with a draft", row: { hasPendingInteraction: true, indicator: "unread-error", status: "error", isUnread: true }, draft: true, glyph: { indicator: "waiting-for-input" } },
  { name: "working", row: { indicator: "runtime", status: "active", runtimeStatus: "active" }, dot: "working" },
  { name: "plan mode still draws the working dot", row: { indicator: "plan-mode", status: "active", runtimeStatus: "active" }, dot: "working" },
  { name: "a host working-draft indicator without a local draft", row: { indicator: "working-draft", status: "active", runtimeStatus: "active" }, dot: "working" },
  { name: "background work with no indicator", row: { activity: { workflows: 0, backgroundAgents: 1, backgroundCommands: 0, planMode: 0 } }, dot: "working" },
  { name: "working with an unsent draft", row: { indicator: "runtime", status: "active", runtimeStatus: "active" }, draft: true, glyph: { indicator: "working-draft" } },
  { name: "background work with an unsent draft", row: { activity: { workflows: 1, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 } }, draft: true, glyph: { indicator: "working-draft" } },
  { name: "an unread failed thread at rest", row: { indicator: "unread-error", status: "error", isUnread: true }, dot: "error" },
  { name: "an unread failed thread with an unsent draft", row: { indicator: "unread-error", status: "error", isUnread: true }, draft: true, glyph: { indicator: "unread-error" } },
  { name: "an unread failed thread with background work", row: { indicator: "unread-error", status: "error", isUnread: true, activity: { workflows: 0, backgroundAgents: 1, backgroundCommands: 0, planMode: 0 } }, dot: "working" },
  { name: "an unread failed thread with background work and a draft", row: { indicator: "unread-error", status: "error", isUnread: true, activity: { workflows: 0, backgroundAgents: 1, backgroundCommands: 0, planMode: 0 } }, draft: true, glyph: { indicator: "working-draft" } },
  { name: "an unread success at rest", row: { indicator: "unread-success", isUnread: true }, dot: "done" },
  { name: "an unread success with an unsent draft", row: { indicator: "unread-success", isUnread: true }, draft: true, glyph: { indicator: "draft" } },
  { name: "an unread success with background work", row: { indicator: "unread-success", isUnread: true, activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 1, planMode: 0 } }, dot: "working" },
  { name: "a read, idle conversation", row: {}, dot: "done" },
  { name: "a draft on an idle conversation", row: {}, draft: true, glyph: { indicator: "draft" } },
  { name: "a host draft indicator without a local draft", row: { indicator: "draft" }, dot: "draft" },
  { name: "a queued message waiting", row: { indicator: "queued-waiting", queuedWork: "waiting" }, glyph: { indicator: "queued-waiting" } },
  { name: "a failed queued message", row: { indicator: "queued-failed", queuedWork: "failed" }, glyph: { indicator: "queued-failed" } },
  { name: "a queued message behind running work", row: { indicator: "queued-waiting", queuedWork: "waiting", status: "active", runtimeStatus: "active", activity: { workflows: 1, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 } }, dot: "working" },
  { name: "a thread waiting for its machine", row: { status: "pending", runtimeStatus: "waiting-for-host" }, dot: "waiting" },
  { name: "another plugin's row status on an idle row", row: {}, rowStatus: scheduled, glyph: { indicator: "none", rowStatus: "Scheduled task" } },
  { name: "another plugin's row status while working", row: { indicator: "runtime", status: "active", runtimeStatus: "active" }, rowStatus: scheduled, glyph: { indicator: "runtime", rowStatus: "Scheduled task" } },
  { name: "another plugin's row status with a draft", row: {}, draft: true, rowStatus: scheduled, glyph: { indicator: "draft", rowStatus: "Scheduled task" } },
  { name: "another plugin's row status while waiting for input", row: { hasPendingInteraction: true }, rowStatus: scheduled, glyph: { indicator: "waiting-for-input", rowStatus: "Scheduled task" } },
  { name: "a host working-draft indicator with another plugin's row status", row: { indicator: "working-draft", status: "active", runtimeStatus: "active" }, rowStatus: scheduled, glyph: { indicator: "runtime", rowStatus: "Scheduled task" } },
  { name: "a paused conversation", row: { indicator: "waiting-for-input" }, dot: "waiting" },
  { name: "an indicator this build does not know", row: { indicator: "future-state" as PluginSidebarThread["indicator"] }, dot: "unknown" },
];

function drawn(row: PluginSidebarThread, options: { draft?: boolean; rowStatus?: PluginSidebarThreadRowStatus }) {
  const slot = renderSlot({ component: SidebarConversationStatus }, { thread: row }, {
    sidebarDraftThreadIds: options.draft ? [row.id] : [],
    sidebarRowStatuses: options.rowStatus ? { [row.id]: options.rowStatus } : {},
  });
  const glyph = slot.container.querySelector<HTMLElement>("[data-thread-status-glyph]");
  const dot = slot.container.querySelector<SVGElement>(".conversation-status");
  return {
    glyph: glyph?.getAttribute("data-thread-status-glyph") ?? null,
    rowStatus: glyph?.getAttribute("data-row-status") ?? null,
    dot: dot ? (Array.from(dot.classList).find((name) => name.startsWith("conversation-status-"))?.slice("conversation-status-".length) ?? null) : null,
    label: dot?.getAttribute("aria-label") ?? null,
  };
}

it.each(cases)("draws what main draws: $name", (row) => {
  const rendered = drawn(thread("status", 1, row.row), { draft: row.draft, rowStatus: row.rowStatus });
  if (row.glyph) {
    expect({ glyph: rendered.glyph, rowStatus: rendered.rowStatus, dot: rendered.dot }).toEqual({
      glyph: row.glyph.indicator, rowStatus: row.glyph.rowStatus ?? null, dot: null,
    });
    return;
  }
  // Our own icon, not BB's glyph, and the state it draws for this row.
  expect({ glyph: rendered.glyph, dot: rendered.dot }).toEqual({ glyph: null, dot: row.dot });
  const labels = { done: "Done", error: "Finished with an error", working: "Working", waiting: "Waiting for input", draft: "Draft", unknown: "Conversation status unavailable" } as const;
  const expectedLabel = labels[row.dot! as keyof typeof labels];
  expect(rendered.label).toEqual(expect.stringContaining(expectedLabel));
});
