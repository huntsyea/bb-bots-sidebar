import { useCallback, useEffect, useRef, useState } from "react";

export type NotificationPulse = { key: number; tone: "done" | "error" };

/** Matches the 1.4s `bot-notify-pulse` animation; animationend may never fire. */
export const PULSE_DURATION_MS = 1400;

/**
 * Pulse once when a bot transitions into an unread finished or error state.
 * A page that loads with notifications already unread must stay still.
 */
export function useNotificationPulse(unreadDone: boolean, unreadError: boolean): [NotificationPulse | null, () => void] {
  const seen = useRef({ unreadDone, unreadError });
  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pulse, setPulse] = useState<NotificationPulse | null>(null);

  const stop = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);
  const dismiss = useCallback(() => {
    stop();
    setPulse(null);
  }, [stop]);

  useEffect(() => {
    const previous = seen.current;
    seen.current = { unreadDone, unreadError };
    if (!((unreadDone && !previous.unreadDone) || (unreadError && !previous.unreadError))) {
      // Reading the conversation removes a pulse that is still in flight.
      if (!unreadDone && !unreadError) dismiss();
      return;
    }
    stop();
    sequence.current += 1;
    setPulse({ key: sequence.current, tone: unreadError ? "error" : "done" });
    // Reduced motion disables the animation, so a pulse must also expire on its own.
    timer.current = setTimeout(() => { timer.current = null; setPulse(null); }, PULSE_DURATION_MS);
  }, [unreadDone, unreadError, dismiss, stop]);

  useEffect(() => stop, [stop]);

  return [pulse, dismiss];
}
