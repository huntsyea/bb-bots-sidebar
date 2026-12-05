import { beforeEach } from "vitest";

// Sidebar UI tests exercise the full Bots list, including the opt-in
// unassigned Chats pane. sidebar-mode-tabs.test.tsx covers the default.
beforeEach(() => {
  // Unsaved bot drafts are kept per tab; no test may inherit another's.
  if (typeof sessionStorage !== "undefined") sessionStorage.clear();
  if (typeof localStorage !== "undefined") localStorage.setItem("bots:show-chats", "true");
});
