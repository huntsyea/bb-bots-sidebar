import { useEffect, useRef, useState } from "react";

export type NotificationPulse = { key: number; tone: "done" | "error" };

/**
 * Pulse once when a bot transitions into an unread finished or error state.
 * A page that loads with notifications already unread must stay still.
 */
export function useNotificationPulse(unreadDone: boolean, unreadError: boolean): [NotificationPulse | null, () => void] {
  const seen = useRef({ unreadDone, unreadError });
  const sequence = useRef(0);
  const [pulse, setPulse] = useState<NotificationPulse | null>(null);

  useEffect(() => {
    const previous = seen.current;
    seen.current = { unreadDone, unreadError };
    if ((unreadDone && !previous.unreadDone) || (unreadError && !previous.unreadError)) {
      sequence.current += 1;
      setPulse({ key: sequence.current, tone: unreadError ? "error" : "done" });
    }
  }, [unreadDone, unreadError]);

  return [pulse, () => setPulse(null)];
}
