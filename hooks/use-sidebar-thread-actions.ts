import { useMemo } from "react";
import { useBbNavigate, useSdk } from "@get-bb/plugin-sdk/app";

/** bb's own archive: archives the thread and its children, closing panes that show them. */
export const ARCHIVE_THREAD_ACTION = "bb--core/archive";

/** The sidebar thread actions SDK 0.4 provided, rebuilt from SDK 0.6 navigation and API calls. */
export interface SidebarThreadActions {
  /** `split: true` applies bb's split placement rules and falls back to plain navigation. */
  open(threadId: string, options?: { split?: boolean }): void;
  /** `projectId` also becomes the composer's project selection. */
  openNewThread(options?: { projectId?: string; focusPrompt?: boolean }): void;
  setRead(threadId: string, read: boolean): Promise<void>;
  /** Silent rename, for the plugin's own rename dialog. */
  rename(threadId: string, title: string): Promise<void>;
}

export function useSidebarThreadActions(): SidebarThreadActions {
  const navigate = useBbNavigate();
  const sdk = useSdk();
  return useMemo(() => ({
    open: (threadId, options) => navigate.toThread(threadId, options),
    openNewThread: (options) => navigate.toCompose(options),
    setRead: async (threadId, read) => { await (read ? sdk.threads.markRead({ threadId }) : sdk.threads.markUnread({ threadId })); },
    rename: async (threadId, title) => { await sdk.threads.update({ threadId, title }); },
  }), [navigate, sdk]);
}
