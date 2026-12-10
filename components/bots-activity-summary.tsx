import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { conversationStatus } from "./conversation-status-icon";

type SummaryState = "waiting" | "working" | "unread";

/** How many bots need attention, for the folded compact Bots bar (BBP-88). */
export function botsActivityCounts(threadsByBot: ReadonlyMap<string, readonly PluginSidebarThread[]>): Record<SummaryState, number> {
  const counts = { waiting: 0, working: 0, unread: 0 };
  for (const threads of threadsByBot.values()) {
    const states = threads.filter((thread) => !thread.isArchived).map((thread) => ({ state: conversationStatus(thread).state, unread: thread.isUnread }));
    // Each bot counts once, under the state that needs the user most.
    if (states.some(({ state }) => state === "waiting")) counts.waiting++;
    else if (states.some(({ state }) => state === "working")) counts.working++;
    else if (states.some(({ state, unread }) => unread && (state === "done" || state === "error"))) counts.unread++;
  }
  return counts;
}

/** Folded compact bar only: "1 waiting · 2 working". Nothing when every bot is idle. */
export function BotsActivitySummary({ threadsByBot }: { threadsByBot: ReadonlyMap<string, readonly PluginSidebarThread[]> }) {
  const counts = botsActivityCounts(threadsByBot);
  const parts = (["waiting", "working", "unread"] as const).filter((state) => counts[state] > 0);
  if (!parts.length) return null;
  return <span className="bots-activity-summary">
    {parts.map((state, index) => <span key={state} className="bots-activity-part" data-state={state}>
      {index ? <span className="bots-activity-separator" aria-hidden="true">·</span> : null}
      <span className="bots-activity-dot" aria-hidden="true" />
      <span className="tabular-nums">{counts[state]}</span> {state}
    </span>)}
  </span>;
}
