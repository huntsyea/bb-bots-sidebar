import { useEffect, useRef, useState } from "react";

// BB renders the active thread list provider inside this element. The Bots
// panel (app.tsx, SidebarBotsPanel) sits directly above it, whichever list is active.
const SIDEBAR_BODY = '[data-testid="app-sidebar-body"]';
const SIDEBAR_CONTENT = ':scope > [data-sidebar="content"]';
const HOST_ATTRIBUTE = "data-bots-sidebar-mode-tabs";

/**
 * Keeps one host element mounted just above the sidebar's thread-list area.
 * `listKey` changes, and `onListChange` fires, whenever BB swaps the list
 * inside it (a provider change, including one made in Settings → Appearance).
 */
export function useSidebarTabsHost(onListChange: () => void) {
  const [state, setState] = useState<{ host: HTMLElement | null; listKey: number }>({ host: null, listKey: 0 });
  const listChanged = useRef(onListChange);
  listChanged.current = onListChange;
  useEffect(() => {
    const element = document.createElement("div");
    element.setAttribute(HOST_ATTRIBUTE, "");
    let frame = 0;
    let content: HTMLElement | null = null;
    let list: Element | null | undefined;
    const place = () => {
      frame = 0;
      content = document.querySelector(SIDEBAR_BODY)?.querySelector<HTMLElement>(SIDEBAR_CONTENT) ?? null;
      if (!content) {
        element.remove();
        setState((current) => current.host ? { ...current, host: null } : current);
        return;
      }
      if (element.nextElementSibling !== content) content.before(element);
      const current = content.firstElementChild;
      const swapped = list !== undefined && current !== list;
      list = current;
      setState((previous) => previous.host === element && !swapped ? previous : { host: element, listKey: previous.listKey + (swapped ? 1 : 0) });
      if (swapped) listChanged.current();
    };
    // The observer sees every app mutation (streaming messages included), so
    // skip the frame and DOM query unless the anchor or the list itself moved.
    const unchanged = () => content !== null && content.isConnected && element.nextElementSibling === content && content.firstElementChild === list;
    const observer = new MutationObserver(() => { if (!frame && !unchanged()) frame = requestAnimationFrame(place); });
    place();
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); element.remove(); };
  }, []);
  return state;
}
