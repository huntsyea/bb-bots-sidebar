import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { ConversationArchiveButton } from "./conversation-archive-button";
import { ConversationCompleteCheckbox } from "./conversation-complete-checkbox";

/**
 * The right edge of a bot conversation row: complete, then the one inline
 * archive button, both revealed on hover or keyboard focus (and always on
 * touch). They sit left of the child count and disclosure, outside the link.
 */
export function ConversationRowActions({ thread, completed, disabled, onChange }: {
  thread: PluginSidebarThread; completed: boolean; disabled?: boolean; onChange: (completed: boolean) => void;
}) {
  return <div className="conversation-actions">
    <ConversationCompleteCheckbox thread={thread} completed={completed} disabled={disabled} onChange={onChange} />
    <ConversationArchiveButton thread={thread} />
  </div>;
}
