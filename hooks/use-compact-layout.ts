import { useEffect, useState } from "react";

/**
 * Phone-width viewports and coarse pointers: the same definition bb uses for
 * `isCompactViewport` (its `md` breakpoint is 768px). The Bots panel switches
 * to its compact layout here; everything else keeps the desktop layout.
 */
export const COMPACT_LAYOUT_QUERY = "(max-width: 767.98px), (pointer: coarse)";

function matches(): boolean {
  try { return typeof window !== "undefined" && window.matchMedia?.(COMPACT_LAYOUT_QUERY)?.matches === true; } catch { return false; }
}

export function useCompactLayout(): boolean {
  const [compact, setCompact] = useState(matches);
  useEffect(() => {
    let query: MediaQueryList | undefined;
    try { query = window.matchMedia?.(COMPACT_LAYOUT_QUERY); } catch { return; }
    if (!query) return;
    const update = () => setCompact(query!.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query!.removeEventListener?.("change", update);
  }, []);
  return compact;
}
