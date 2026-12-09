import { afterEach, expect, it } from "vitest";
import { makeThreadResponse } from "@get-bb/plugin-sdk/testing";
import { backend, PERSONAL_ID, request, disposeHosts } from "./backend-fixture";

const hosts: Awaited<ReturnType<typeof backend>>[] = [];
afterEach(async () => { await disposeHosts(hosts); });

async function setup() {
  const host = await backend(); hosts.push(host);
  const bot = await host.create("Atlas", []);
  const { threadId: main } = await host.harness.behavior.callRpc("conversation_create", { botId: bot.id, request: request(PERSONAL_ID) }) as { threadId: string };
  const getCalls = () => host.harness.inspection.sdk.callsTo("threads.get").map(([args]) => (args as { threadId: string }).threadId);
  return { host, bot, main, getCalls };
}

it("finds a bot's conversations without a threads.get per unbound thread when every ancestor is listed", async () => {
  const { host, bot, main, getCalls } = await setup();
  // Unrelated chats, some with children, and an unbound child that inherits the bot from its listed parent.
  for (let index = 0; index < 40; index++) {
    host.threads.set(`chat-${index}`, makeThreadResponse({ id: `chat-${index}`, projectId: PERSONAL_ID }));
    host.threads.set(`chat-${index}-child`, makeThreadResponse({ id: `chat-${index}-child`, projectId: PERSONAL_ID, parentThreadId: `chat-${index}` }));
  }
  host.threads.set("inherited", makeThreadResponse({ id: "inherited", projectId: PERSONAL_ID, parentThreadId: main }));
  host.harness.inspection.sdk.stub("threads.send", async () => ({ ok: true, delivery: "sent" }) as never);
  const before = getCalls().length;
  const result = await host.harness.behavior.runCli(["message", bot.id, "Status?", "--json"]);
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout!)).toMatchObject({ threadId: main });
  // The only lookup left is `bb bots message` checking its target conversation.
  expect(getCalls().slice(before)).toEqual([main]);
});

it("falls back to a lookup only for an ancestor missing from the listed rows", async () => {
  const { host, bot, main, getCalls } = await setup();
  // An archived, unbound parent is not listed; its child still inherits the bot through it.
  host.threads.set("archived-parent", makeThreadResponse({ id: "archived-parent", projectId: PERSONAL_ID, parentThreadId: main, archivedAt: 1 }));
  host.threads.set("orphan", makeThreadResponse({ id: "orphan", projectId: PERSONAL_ID, parentThreadId: "archived-parent" }));
  for (let index = 0; index < 20; index++) host.threads.set(`chat-${index}`, makeThreadResponse({ id: `chat-${index}`, projectId: PERSONAL_ID }));
  const before = getCalls().length;
  await host.harness.behavior.callRpc("conversation_reorder", { botId: bot.id, threadId: "orphan", targetThreadId: main, position: "before" });
  expect(host.store.require(bot.id).threadOrder).toEqual(["orphan", main]);
  expect(getCalls().slice(before)).toEqual(["archived-parent"]);
});

it("stops inheritance at a conversation set to No bot, so moving its parent leaves it alone", async () => {
  const { host, bot, main } = await setup();
  const other = await host.create("Other", []);
  host.threads.set("child", makeThreadResponse({ id: "child", projectId: PERSONAL_ID, parentThreadId: main }));
  // The user takes the child out of the bot from its header: no bot, no inheritance.
  await host.harness.behavior.callRpc("conversation_set_bot", { threadId: "child", botId: null });
  expect(host.store.owner("child")).toBeNull();
  expect(host.store.detached("child")).toBe(true);
  // Moving the parent to another bot must not rebind the detached child or clear it.
  await host.harness.behavior.callRpc("conversation_set_bot", { threadId: main, botId: other.id });
  expect(host.store.owner(main)).toBe(other.id);
  expect(host.store.owner("child")).toBeNull();
  expect(host.store.detached("child")).toBe(true);
});

it("leaves a No bot conversation out of the bot's CLI activity and default recipient", async () => {
  const { host, bot, main } = await setup();
  host.threads.set("child", makeThreadResponse({ id: "child", projectId: PERSONAL_ID, parentThreadId: main, status: "active", runtime: { displayStatus: "active", failure: null } }));
  await host.harness.behavior.callRpc("conversation_set_bot", { threadId: "child", botId: null });
  const listed = await host.harness.behavior.runCli(["list", "--json"]);
  const entry = (JSON.parse(listed.stdout!) as { bots: { id: string; status: string; mainThreadId: string | null }[] }).bots.find((row) => row.id === bot.id);
  expect(entry).toMatchObject({ status: "idle", mainThreadId: main });
});
