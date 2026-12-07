import {
  experimental_ThreadStatusGlyph as ThreadStatusGlyph,
  experimental_resolveThreadStatus,
  useSidebarThreadDraft,
  useSidebarThreadRowStatus,
} from "@get-bb/plugin-sdk/app";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { ConversationStatusIcon } from "./conversation-status-icon";

export function SidebarConversationStatus({ thread }: { thread: PluginSidebarThread }) {
  const { hasUnsubmittedDraft } = useSidebarThreadDraft(thread.id);
  const rowStatus = useSidebarThreadRowStatus(thread.id);
  // BB's own precedence for work/errors/input, other plugins' row statuses and
  // this client's unsent draft, so our rows agree with BB's lists.
  const { indicator, rowStatus: shownRowStatus } = experimental_resolveThreadStatus({
    thread, hiddenThreads: [], hasUnsubmittedDraft, rowStatus,
  });
  if (shownRowStatus || hasUnsubmittedDraft || indicator === "queued-waiting" || indicator === "queued-failed") {
    return <ThreadStatusGlyph indicator={indicator} rowStatus={shownRowStatus} size="compact" />;
  }
  // Preserve the approved green-unread / gray-read completion dots.
  return <ConversationStatusIcon thread={thread} />;
}
