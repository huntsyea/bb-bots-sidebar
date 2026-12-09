import type { ReactNode } from "react";
import { useNotificationPulse } from "../hooks/use-notification-pulse";

/** Avatar wrapper: the first conversation drop zone and the one-shot notification pulse. */
export function BotNotificationPulse({ unreadDone, unreadError, dropActive, children }: {
  unreadDone: boolean; unreadError: boolean; dropActive: boolean; children: ReactNode;
}) {
  const [pulse, dismissPulse] = useNotificationPulse(unreadDone, unreadError);
  return (
    <span
      key={pulse ? `pulse-${pulse.key}` : "idle"}
      data-bot-drop-first
      data-drop-active={dropActive}
      data-pulse={pulse?.tone}
      className="bot-icon-shell relative flex size-8 shrink-0 items-center justify-center"
      onAnimationEnd={dismissPulse}
    >
      {children}
    </span>
  );
}
