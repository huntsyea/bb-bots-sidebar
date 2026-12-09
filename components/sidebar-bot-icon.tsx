import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { BotAvatar } from "../lib/appearance";
import { isWorking } from "../lib/conversations";
import { BotIcon } from "./bot-icon";

export function SidebarBotIcon({ avatar, threads, selected }: {
  avatar: BotAvatar; threads: readonly PluginSidebarThread[]; selected: boolean;
}) {
  const working = threads.some((thread) => !thread.isArchived && isWorking(thread));
  return <BotIcon avatar={avatar} size={30} working={working} selected={selected} />;
}
