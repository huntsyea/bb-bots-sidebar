import { createContext, useContext, useEffect, useState } from "react";

/**
 * Phone-width viewports and coarse pointers: the same definition bb uses for
 * `isCompactViewport` (its `md` breakpoint is 768px). The Bots panel switches
 * to its compact layout here; everything else keeps the desktop layout.
 */
export const COMPACT_LAYOUT_QUERY = "(max-width: 767.98px), (pointer: coarse)";

/**
 * Where controls need 40px touch targets: the compact layout plus any device
 * with a touch screen, including hybrid laptops whose primary pointer is a fine
 * trackpad (`pointer: fine`) but which also report `any-pointer: coarse`. Those
 * keep the desktop layout with larger targets; mouse-only desktops match neither.
 */
export const TOUCH_TARGET_QUERY = "(max-width: 767.98px), (any-pointer: coarse)";

function matches(query: string): boolean {
  try { return typeof window !== "undefined" && window.matchMedia?.(query)?.matches === true; } catch { return false; }
}

/** Follows a media query, including later resizes, rotations and pointer changes. */
export function useMediaQuery(query: string): boolean {
  const [matched, setMatched] = useState(() => matches(query));
  useEffect(() => {
    let list: MediaQueryList | undefined;
    try { list = window.matchMedia?.(query); } catch { return; }
    if (!list) return;
    const update = () => setMatched(list!.matches);
    update();
    list.addEventListener?.("change", update);
    return () => list!.removeEventListener?.("change", update);
  }, [query]);
  return matched;
}

export function useCompactLayout(): boolean { return useMediaQuery(COMPACT_LAYOUT_QUERY); }
export function useTouchTargets(): boolean { return useMediaQuery(TOUCH_TARGET_QUERY); }

/**
 * Menus portal outside `.bots-sidebar`, so they cannot inherit its
 * `data-touch-targets`; the sidebar provides it here for their Content.
 */
export const TouchTargetsContext = createContext(false);
export function useTouchTargetsAttribute(): { "data-touch-targets"?: "true" } {
  return useContext(TouchTargetsContext) ? { "data-touch-targets": "true" } : {};
}
