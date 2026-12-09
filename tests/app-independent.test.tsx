// @vitest-environment jsdom
import { createElement } from "react";
import type { NewThreadComposerProps } from "@get-bb/plugin-sdk/app";
import { rpcContract, type BotMetadata } from "../contract";
import { selectOption } from "./select-helper";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";
import { renderSlot } from "./sidebar-host";
import { bot, personalEnvironment, personalProjectId, request, thread } from "./fixtures";

const personalRequest = { ...request, projectId: personalProjectId, environment: personalEnvironment };

// Keep the SDK's host-composer test component. Capture its public boundary so
// tests can also submit the choices a real host composer lets the user change.
const composer = vi.hoisted(() => ({ props: null as NewThreadComposerProps | null }));
vi.mock("@get-bb/plugin-sdk/app", async (importOriginal) => {
  const sdk = await importOriginal<typeof import("@get-bb/plugin-sdk/app")>();
  return { ...sdk, experimental_NewThreadComposer: (props: NewThreadComposerProps) => {
    composer.props = props;
    return createElement(sdk.experimental_NewThreadComposer, props);
  } };
});
const app = await loadPluginApp(() => import("../app"));
afterEach(async () => {
  cleanup(); composer.props = null;
  await new Promise(resolve => setTimeout(resolve, 0));
});

type Binding = { botId: string; threadId: string };
type MountOptions = { bots?: BotMetadata[]; rows?: ReturnType<typeof thread>[]; bindings?: Binding[]; activeThreadId?: string | null; warnings?: string[]; prepareFailures?: number; preparedMainThreadId?: string; projectOwners?: Array<{ projectId: string; botId: string }>; beforeList?: () => Promise<void> };
function host({
  bots = [bot], rows = [thread("main", 100)], bindings = [{ botId: bot.id, threadId: "main" }], warnings = [], prepareFailures = 0, preparedMainThreadId, projectOwners = [], beforeList,
}: MountOptions) {
  return {
    sidebarThreads: { projects: [
      { id: "project", name: "Shared project", isPersonal: false, href: "/projects/project", settingsHref: "/projects/project/settings" },
      { id: "second", name: "Second project", isPersonal: false, href: "/projects/project", settingsHref: "/projects/project/settings" },
      { id: "unrelated", name: "Brand new unrelated project", isPersonal: false, href: "/projects/project", settingsHref: "/projects/project/settings" },
      { id: "legacy-project", name: "Legacy backing project", isPersonal: false, href: "/projects/project", settingsHref: "/projects/project/settings" },
    ], threads: rows },
    rpc: {
      bots_list: async () => { await beforeList?.(); return rpcContract.bots_list.output.parse({ bots: [...bots], hosts: [{ id: "host", name: "Local", connected: true }, { id: "remote", name: "Remote", connected: true }], sections: [], projects: [{ id: "project", name: "Shared project" }, { id: "second", name: "Second project" }, { id: "unrelated", name: "Brand new unrelated project" }], threadBindings: [...bindings], warnings, personalProjectId, projectOwners }); },
      bot_prepare: (raw: unknown) => {
        const { botId } = rpcContract.bot_prepare.input.parse(raw);
        if (prepareFailures-- > 0) throw new Error("Private state temporarily unavailable");
        const index = bots.findIndex((bot) => bot.id === botId);
        bots[index] = { ...bots[index]!, stateReady: true, ...(preparedMainThreadId ? { mainThreadId: preparedMainThreadId } : {}) };
        return rpcContract.bot_prepare.output.parse(bots[index]);
      },
      bot_update: (raw: unknown) => {
        const input = rpcContract.bot_update.input.parse(raw);
        const index = bots.findIndex((bot) => bot.id === input.botId);
        bots[index] = { ...bots[index]!, name: input.name!, linkedProjectIds: input.linkedProjectIds!, soul: input.soul!! };
        return bots[index];
      },
      bot_create: (raw: unknown) => {
        const input = rpcContract.bot_create.input.parse(raw);
        const created = rpcContract.bot_create.output.parse({ ...bot, name: input.name, role: input.role, avatar: input.avatar, sectionId: input.sectionId, linkedProjectIds: input.linkedProjectIds, soul: input.soul, hostId: input.hostId, id: "created", mainThreadId: null, stateReady: true, legacyHomeProjectId: null });
        bots.push(created); return created;
      },
      conversation_assign: (raw: unknown) => { bindings.push(rpcContract.conversation_assign.input.parse(raw)); return { ok: true }; },
      conversation_create: (raw: unknown) => {
        const input = rpcContract.conversation_create.input.parse(raw);
        if (input.makeMain) {
          const index = bots.findIndex((bot) => bot.id === input.botId);
          bots[index] = { ...bots[index]!, mainThreadId: "created-conversation" };
        }
        bindings.push({ botId: input.botId, threadId: "created-conversation" });
        return { threadId: "created-conversation" };
      },
      visibility_set: () => bot,
    },
  };
}
async function mount(options: MountOptions = {}) {
  const onNavigate = vi.fn();
  const slot = renderSlot(app.threadLists[0]!, {
    activeThreadId: options.activeThreadId === undefined ? "main" : options.activeThreadId, activeProjectId: "project", isCompactViewport: false, onNavigate, experimental_scrollElement: document.body,
  }, host(options));
  await waitFor(() => expect(slot.queryByText("Loading bots…")).toBeNull());
  for (const toggle of slot.queryAllByRole("button", { name: /^Expand conversations for / })) fireEvent.click(toggle);
  return { slot, onNavigate };
}
/** A bot's own page ("new" creates one), which the sidebar's edit and create items open. */
async function page(subPath: string, options: MountOptions = {}, expectForm = true) {
  const slot = renderSlot(app.navPanels[0]!, { subPath }, host(options));
  const form = expectForm ? await slot.findByRole("form", { name: subPath === "new" ? "Create bot" : "Edit bot" }) : null;
  return { slot, form: form! };
}
const saved = (slot: Awaited<ReturnType<typeof page>>["slot"]) => waitFor(() => expect(slot.queryByRole("button", { name: "Save bot" })).toBeNull());

async function menu(slot: Awaited<ReturnType<typeof mount>>["slot"], botName: string, item: string) {
  fireEvent.contextMenu(slot.getByText(botName));
  fireEvent.click(await slot.findByRole("menuitem", { name: item }));
}

async function createFromMenu(slot: Awaited<ReturnType<typeof mount>>["slot"], kind: "Bot" | "Section" | "Project") {
  fireEvent.keyDown(slot.getByRole("button", { name: "Create…" }), { key: "ArrowDown" });
  fireEvent.click(await slot.findByRole("menuitem", { name: kind }));
}
function linkProject(dialog: HTMLElement, name: string) {
  fireEvent.click(within(dialog).getByRole("button", { name: "Add existing…" }));
  fireEvent.click(within(dialog).getByRole("button", { name: `Link ${name}` }));
}

describe("independent bot identities", () => {
  it("keeps two bots sharing one project separate and leaves unassigned project chats in Chats", async () => {
    const second = { ...bot, id: "second-bot", name: "Second bot", mainThreadId: "second-main" };
    const { slot } = await mount({ bots: [bot, second], rows: [
      thread("main", 100), thread("first-root", 99), thread("first-child", 98, { parentThreadId: "first-root" }),
      thread("second-main", 97), thread("second-root", 96),
      thread("explicit-override", 95, { parentThreadId: "first-root" }),
      thread("unassigned-project", 94), thread("unassigned-unrelated", 93, { projectId: "unrelated" }),
    ], bindings: [
      { botId: bot.id, threadId: "main" }, { botId: bot.id, threadId: "first-root" },
      { botId: second.id, threadId: "second-main" }, { botId: second.id, threadId: "second-root" }, { botId: second.id, threadId: "explicit-override" },
    ], activeThreadId: "first-child" });
    const firstGroup = slot.getByText(bot.name).closest<HTMLElement>(".project-group")!;
    const secondGroup = slot.getByText(second.name).closest<HTMLElement>(".project-group")!;
    expect(within(firstGroup).getByText("Conversation first-child")).toBeTruthy();
    expect(within(firstGroup).queryByText("Conversation second-root")).toBeNull();
    expect(within(firstGroup).queryByText("Conversation explicit-override")).toBeNull();
    expect(slot.queryByText("Brand new unrelated project")).toBeNull();
    expect(slot.queryByText("Legacy backing project")).toBeNull();
    expect(secondGroup.querySelector('[aria-current="page"]')).toBeNull();
    // Both bot lists were explicitly expanded in the fixture.
    expect(within(secondGroup).getByText("Conversation second-root")).toBeTruthy();
    expect(within(secondGroup).getByText("Conversation explicit-override")).toBeTruthy();
    expect(within(secondGroup).queryByText("Conversation first-root")).toBeNull();
    for (const id of ["unassigned-project", "unassigned-unrelated"]) {
      expect(slot.container.querySelector(`[data-sidebar-thread-id="${id}"]`)?.closest(".recent-row")).not.toBeNull();
    }
    expect(slot.container.querySelector('.recent-row [data-sidebar-thread-id="first-root"]')).toBeNull();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set")).toBe(false);
  });

  it("prepares private state for a bot with no project or main and seeds the projectless composer", async () => {
    const newBot = { ...bot, id: "solo", name: "Solo bot", linkedProjectIds: [], mainThreadId: null, stateReady: false };
    const { slot } = await mount({ bots: [newBot], rows: [thread("unassigned", 100)], bindings: [], activeThreadId: "unassigned" });
    expect(slot.getByText("Solo bot")).toBeTruthy();
    expect(slot.queryByRole("button", { name: /hidden/ })).toBeNull();
    fireEvent.click(slot.getByRole("button", { name: /^Solo bot/ }));
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_prepare", input: { botId: "solo" } });
    expect(composer.props?.defaultProjectId).toBe(personalProjectId);
    expect(composer.props?.defaultEnvironment).toEqual(personalEnvironment);
    expect(slot.inspection.navigateCalls).toEqual([]);
    // The personal project comes from bots_list, not the sidebar project cache.
    expect(slot.inspection.rpcCalls.map((call) => call.method).filter((method) => method !== "workflow_runs")).toEqual(["bots_list", "bot_prepare", "bots_list"]);
    await act(() => composer.props!.onSubmit(personalRequest));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: "solo", makeMain: false, request: personalRequest } });
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set")).toBe(false);
  });

  it.each(["missing", "archived"])("offers a new projectless main for a %s main without replacing it before send", async (kind) => {
    const { slot } = await mount({ rows: kind === "missing" ? [] : [thread("main", 100, { isArchived: true })], activeThreadId: null });
    fireEvent.click(slot.getByRole("button", { name: /^Test bot/ }));
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(composer.props?.defaultProjectId).toBe(personalProjectId);
    expect(composer.props?.defaultEnvironment).toEqual(personalEnvironment);
    expect(slot.inspection.navigateCalls).toEqual([]);
    expect(slot.inspection.navigateCalls).toEqual([]);
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set" || call.method === "conversation_create")).toBe(false);
    await act(() => composer.props!.onSubmit(personalRequest));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: personalRequest, makeMain: false } });
  });

  it("opens a visible unarchived main through the host sidebar action", async () => {
    const { slot } = await mount();
    fireEvent.click(slot.getByRole("button", { name: /^Test bot/ }));
    expect(slot.inspection.navigateCalls).toContainEqual({ method: "toThread", threadId: "main" });
    expect(slot.inspection.rpcCalls.some((call) => call.method === "bot_prepare")).toBe(false);
  });

  it("does not navigate to a stale special main outside the visible list", async () => {
    const { slot } = await mount({ bots: [{ ...bot, mainThreadId: null, stateReady: false }], rows: [], bindings: [], preparedMainThreadId: "concurrent-main" });
    fireEvent.click(slot.getByRole("button", { name: /^Test bot/ }));
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(slot.inspection.navigateCalls).toEqual([]);
    expect(slot.inspection.navigateCalls).toEqual([]);
    expect(slot.getByRole("dialog", { name: "New conversation" })).toBeTruthy();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set" || call.method === "conversation_create")).toBe(false);
  });

  it("starts an ordinary conversation and preserves all composer execution/input choices", async () => {
    const { slot, onNavigate } = await mount();
    await menu(slot, bot.name, "New conversation…");
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set" || call.method === "conversation_create")).toBe(false);
    expect(composer.props?.defaultProjectId).toBe(personalProjectId);
    expect(composer.props?.defaultEnvironment).toEqual(personalEnvironment);
    const chosen = { ...request, serviceTier: "fast" as const, sendAt: 1234567890 };
    await act(() => composer.props!.onSubmit(chosen));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: chosen, makeMain: false } });
    expect(slot.inspection.navigateCalls).toContainEqual({ method: "toThread", threadId: "created-conversation" });
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set")).toBe(false);
    await waitFor(() => expect(slot.container.querySelector('.thread-row [data-sidebar-thread-id="main"]')).not.toBeNull());
  });

  it("defaults a normal bot chat to the personal workspace on its execution machine without replacing main", async () => {
    const { slot } = await mount({ bots: [{ ...bot, hostId: "remote" }] });
    await menu(slot, bot.name, "New conversation…");
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(composer.props?.defaultProjectId).toBe(personalProjectId);
    expect(composer.props?.defaultEnvironment).toEqual({ type: "host", hostId: "remote", workspace: { type: "personal" } });
    // The user can choose a different host in BB's composer; forward it as-is.
    await act(() => composer.props!.onSubmit(personalRequest));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: personalRequest, makeMain: false } });
  });

  it.each(["project", "worktree"] as const)("opens the %s composer immediately with matching workspace defaults", async (kind) => {
    const { slot } = await mount({ bots: [{ ...bot, linkedProjectIds: ["project", "second"] }] });
    await menu(slot, bot.name, `New conversation in ${kind}…`);
    await slot.findByRole("dialog", { name: `New conversation in ${kind}` });
    expect(slot.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(composer.props?.defaultProjectId).toBe("project");
    expect(composer.props?.defaultEnvironment).toEqual(kind === "project" ? { type: "host", hostId: "host", workspace: { type: "unmanaged", path: null } } : { type: "host", hostId: "host", workspace: { type: "managed-worktree", baseBranch: { kind: "default" } } });
    expect(composer.props?.defaultProviderId).toBeUndefined();
    await act(() => composer.props!.onSubmit({ ...request, projectId: "second" }));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: { ...request, projectId: "second" }, makeMain: false } });
  });

  it("lets the generic composer explicitly launch in any available work project without prior membership", async () => {
    const { slot } = await mount({ bots: [{ ...bot, linkedProjectIds: [] }] });
    await menu(slot, bot.name, "New conversation…");
    await slot.findByRole("dialog", { name: "New conversation" });
    await act(() => composer.props!.onSubmit({ ...request, projectId: "unrelated" }));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: { ...request, projectId: "unrelated" }, makeMain: false } });
  });

  it("seeds the first linked project while allowing another project in the native composer", async () => {
    const { slot } = await mount({ bots: [{ ...bot, linkedProjectIds: ["unrelated"] }] });
    await menu(slot, bot.name, "New conversation in project…");
    await slot.findByRole("dialog", { name: "New conversation in project" });
    expect(slot.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(composer.props?.defaultProjectId).toBe("unrelated");
    await act(() => composer.props!.onSubmit({ ...request, projectId: "second" }));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: { ...request, projectId: "second" }, makeMain: false } });
  });

  it("edits independent name, SOUL, and multiple project links without renaming any project", async () => {
    const { slot, form } = await page(`${bot.id}/projects`);
    expect(within(form).queryByRole("textbox", { name: "Home folder" })).toBeNull();
    expect(within(form).getByText(/State is stored privately in BB/)).toBeTruthy();
    expect(form.querySelector(".bot-home-path")).toBeNull();
    expect(within(form).queryByRole("button", { name: "Use custom" })).toBeNull();
    selectOption(within(form).getByRole("combobox", { name: "Machine" }), "Remote");
    expect((within(form).getByRole("combobox", { name: "Shared project role" }) as HTMLSelectElement).value).toBe("member");
    expect(within(form).queryByRole("combobox", { name: "Legacy backing project role" })).toBeNull();
    fireEvent.change(within(form).getByRole("textbox", { name: "Bot name" }), { target: { value: "Renamed bot" } });
    fireEvent.change(within(form).getByRole("textbox", { name: "SOUL.md" }), { target: { value: "Work carefully\nKeep history" } });
    fireEvent.click(within(form).getByRole("button", { name: "Unlink Shared project" }));
    linkProject(form, "Second project");
    linkProject(form, "Brand new unrelated project");
    expect(slot.getByText("Unsaved changes: Name, Machine, Instructions, Projects")).toBeTruthy();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "bot_update")).toBe(false);
    fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
    await saved(slot);
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_update", input: expect.objectContaining({ botId: bot.id, hostId: "remote", name: "Renamed bot", soul: "Work carefully\nKeep history", linkedProjectIds: ["second", "unrelated"], ownedProjectIds: [], expectedUpdatedAt: bot.updatedAt, expectedStateHashes: bot.stateHashes }) });
    expect(within(form).getByRole("heading", { level: 1 }).textContent).toBe("Renamed bot");
    expect(slot.inspection.rpcCalls.some((call) => call.method === "project_update")).toBe(false);
  });

  it("creates with private state and Main/Create New section choices, never a home or custom path control", async () => {
    const { slot, form } = await page("new", { bots: [], bindings: [] });
    const section = within(form).getByRole("combobox", { name: "Section" }) as HTMLSelectElement;
    expect(section.value).toBe("");
    expect(section.selectedOptions[0]?.textContent).toBe("Main");
    expect(within(form).getByRole("option", { name: "Create New…" })).toBeTruthy();
    fireEvent.change(within(form).getByRole("textbox", { name: "Bot name" }), { target: { value: "Research Buddy" } });
    expect(within(form).getByText(/State is stored privately in BB/)).toBeTruthy();
    expect(within(form).queryByRole("button", { name: /Use custom|Use automatic/ })).toBeNull();
    expect(form.textContent).not.toMatch(/~\/bots|Home folder|Working directory/);
    expect(within(form).queryByRole("textbox", { name: /folder|path|directory/i })).toBeNull();
    fireEvent.click(slot.getByRole("button", { name: "Create bot" }));
    await waitFor(() => expect(slot.inspection.rpcCalls.some((call) => call.method === "bot_create")).toBe(true));
    expect(slot.inspection.rpcCalls.find((call) => call.method === "bot_create")?.input).not.toHaveProperty("homePath");
  });

  it("creates a standalone bot with private state on the selected machine and opens its page", async () => {
    const { slot, form } = await page("new", { bots: [], bindings: [] });
    expect((slot.getByRole("button", { name: "Create bot" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(form).getByRole("textbox", { name: "Bot name" }), { target: { value: "New identity" } });
    selectOption(within(form).getByRole("combobox", { name: "Machine" }), "Remote");
    fireEvent.click(slot.getByRole("button", { name: "Create bot" }));
    await waitFor(() => expect(slot.inspection.navigateCalls).toEqual([{ method: "toPluginPanel", path: "bots", options: { subPath: "created", replace: true } }]));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_create", input: expect.objectContaining({ name: "New identity", hostId: "remote", linkedProjectIds: [], ownedProjectIds: [], soul: "" }) });
    expect(slot.inspection.rpcCalls.find((call) => call.method === "bot_create")?.input).not.toHaveProperty("homePath");
    expect(slot.inspection.rpcCalls.filter((call) => call.method === "bot_create")).toHaveLength(1);
    expect(slot.inspection.rpcCalls.every((call) => ["bots_list", "bot_create"].includes(call.method))).toBe(true);
    expect(sessionStorage.length).toBe(0);
  });

  it("retries private state preparation on a bot's page without showing stale state", async () => {
    const { slot } = await page(bot.id, { bots: [{ ...bot, stateReady: false, soul: "Stale cached identity" }], prepareFailures: 1 }, false);
    expect((await slot.findByRole("alert")).textContent).toContain("Private state temporarily unavailable");
    expect(slot.queryByRole("form")).toBeNull(); expect(slot.queryByText("Stale cached identity")).toBeNull();
    fireEvent.click(slot.getByRole("button", { name: "Try again" }));
    await slot.findByRole("form", { name: "Edit bot" });
    expect(slot.inspection.rpcCalls.filter((call) => call.method === "bot_prepare")).toEqual([
      { method: "bot_prepare", input: { botId: bot.id } }, { method: "bot_prepare", input: { botId: bot.id } },
    ]);
    expect(slot.queryByRole("alert")).toBeNull();
  });

  it("starts a first conversation for a bot with no main from the sidebar, retrying a failed preparation", async () => {
    const { slot } = await mount({ bots: [{ ...bot, mainThreadId: null }], rows: [], bindings: [], activeThreadId: null, prepareFailures: 1 });
    fireEvent.click(slot.getByRole("button", { name: new RegExp(`^${bot.name}`) }));
    await slot.findByText("Private state temporarily unavailable");
    expect(slot.queryByRole("dialog")).toBeNull();
    fireEvent.click(slot.getByRole("button", { name: new RegExp(`^${bot.name}`) }));
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(composer.props?.defaultProjectId).toBe(personalProjectId);
    expect(slot.queryByRole("alert")).toBeNull();
  });

  it("offers all bots instead of filtering assignment by project membership", async () => {
    const { slot } = await mount({ bots: [bot, { ...bot, id: "unlinked", name: "Unlinked bot", linkedProjectIds: [] }, { ...bot, id: "legacy-owner", name: "Legacy owner", legacyHomeProjectId: "project", linkedProjectIds: [] }], rows: [thread("unassigned", 99)], bindings: [] });
    fireEvent.contextMenu(slot.getByText("Conversation unassigned"));
    fireEvent.click(await slot.findByRole("menuitem", { name: "Assign to bot…" }));
    const dialog = await slot.findByRole("dialog", { name: "Assign conversation to bot" });
    const chooser = within(dialog).getByRole("combobox", { name: "Bot" });
    expect((within(dialog).getByRole("button", { name: "Assign" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(chooser, { key: "ArrowDown" });
    expect(within(document.body).getAllByRole("option").map((option) => option.textContent)).toEqual([bot.name, "Unlinked bot", "Legacy owner"]);
    fireEvent.click(within(document.body).getByRole("option", { name: "Unlinked bot" }));
    expect((within(dialog).getByRole("button", { name: "Assign" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("allows an unlinked bot for a project-associated conversation without a link-first requirement", async () => {
    const { slot } = await mount({ rows: [thread("unassigned", 99, { projectId: "unrelated" })], bindings: [] });
    fireEvent.contextMenu(slot.getByText("Conversation unassigned"));
    fireEvent.click(await slot.findByRole("menuitem", { name: "Assign to bot…" }));
    const dialog = await slot.findByRole("dialog", { name: "Assign conversation to bot" });
    expect(within(dialog).queryByText(/No eligible bots|link this conversation’s project in Edit bot first/)).toBeNull();
    expect((within(dialog).getByRole("button", { name: "Assign" }) as HTMLButtonElement).disabled).toBe(false);
    expect(within(dialog).getByRole("combobox", { name: "Bot" })).toBeTruthy();
    expect(slot.inspection.rpcCalls.some(call => call.method === "conversation_assign")).toBe(false);
  });

  it("only asks to create a bot when there are genuinely no bots", async () => {
    const { slot } = await mount({ bots: [], rows: [thread("unassigned", 99)], bindings: [] });
    fireEvent.contextMenu(slot.getByText("Conversation unassigned"));
    fireEvent.click(await slot.findByRole("menuitem", { name: "Assign to bot…" }));
    const dialog = await slot.findByRole("dialog", { name: "Assign conversation to bot" });
    expect(within(dialog).getByText("No bots yet. Create a bot first.")).toBeTruthy();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    expect((within(dialog).getByRole("button", { name: "Assign" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("assigns an existing project conversation to a bot and removes it and inherited children from Chats", async () => {
    const { slot } = await mount({ rows: [thread("main", 100), thread("unassigned", 99), thread("child", 98, { parentThreadId: "unassigned" })], activeThreadId: "unassigned" });
    fireEvent.contextMenu(slot.getByText("Conversation unassigned"));
    fireEvent.click(await slot.findByRole("menuitem", { name: "Assign to bot…" }));
    const dialog = await slot.findByRole("dialog", { name: "Assign conversation to bot" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(slot.queryByRole("dialog")).toBeNull());
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_assign", input: { botId: bot.id, threadId: "unassigned" } });
    await waitFor(() => expect(slot.container.querySelector('.thread-row [data-sidebar-thread-id="unassigned"]')).not.toBeNull());
    expect(slot.container.querySelector('.recent-row [data-sidebar-thread-id="unassigned"]')).toBeNull();
    fireEvent.click(slot.getByRole("button", { name: "Expand children of Conversation unassigned" }));
    expect(slot.container.querySelector('.thread-row [data-sidebar-thread-id="child"]')).not.toBeNull();
    expect(slot.container.querySelector('.recent-row [data-sidebar-thread-id="child"]')).toBeNull();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set")).toBe(false);
  });

  it("does not wake a hidden bot from another bot’s activity in the shared project", async () => {
    const hidden = { ...bot, id: "hidden", name: "Hidden identity", mainThreadId: null, hiddenUntilActivity: true, hiddenAt: 10 };
    const { slot } = await mount({ bots: [bot, hidden], rows: [thread("main", 1000)] });
    expect(slot.getByRole("button", { name: "1 hidden" })).toBeTruthy();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "visibility_set")).toBe(false);
  });

  it("never infers ownership or hidden-bot activity from the shared personal project or a legacy project", async () => {
    const legacy = { ...bot, legacyHomeProjectId: "legacy-project" };
    const hidden = { ...bot, id: "hidden", name: "Hidden identity", mainThreadId: null, linkedProjectIds: [], hiddenUntilActivity: true, hiddenAt: 10 };
    const { slot } = await mount({ bots: [legacy, hidden], rows: [
      thread("main", 1000, { projectId: personalProjectId }),
      thread("personal-unassigned", 1001, { projectId: personalProjectId }),
      thread("legacy-unassigned", 1002, { projectId: "legacy-project" }),
    ] });
    for (const id of ["personal-unassigned", "legacy-unassigned"]) {
      expect(slot.container.querySelector(`[data-sidebar-thread-id="${id}"]`)?.closest(".recent-row")).not.toBeNull();
    }
    expect(slot.getByRole("button", { name: "1 hidden" })).toBeTruthy();
    expect(slot.inspection.rpcCalls.some((call) => call.method === "visibility_set" || call.method === "conversation_assign")).toBe(false);
  });

  it("offers every bot for explicit personal-chat assignment without claiming it beforehand", async () => {
    const unlinked = { ...bot, id: "unlinked", name: "Unlinked bot", linkedProjectIds: [], mainThreadId: null };
    const { slot } = await mount({ bots: [bot, unlinked], rows: [thread("personal-chat", 99, { projectId: personalProjectId })], bindings: [], activeThreadId: "personal-chat" });
    expect(slot.container.querySelector('.recent-row [data-sidebar-thread-id="personal-chat"]')).not.toBeNull();
    fireEvent.contextMenu(slot.getByText("Conversation personal-chat"));
    fireEvent.click(await slot.findByRole("menuitem", { name: "Assign to bot…" }));
    const dialog = await slot.findByRole("dialog", { name: "Assign conversation to bot" });
    const chooser = within(dialog).getByRole("combobox", { name: "Bot" });
    fireEvent.keyDown(chooser, { key: "ArrowDown" });
    expect(within(document.body).getAllByRole("option").map((option) => option.textContent)).toEqual([bot.name, unlinked.name]);
    fireEvent.click(within(document.body).getByRole("option", { name: unlinked.name }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(slot.queryByRole("dialog")).toBeNull());
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_assign", input: { botId: unlinked.id, threadId: "personal-chat" } });
    await waitFor(() => expect(slot.container.querySelector('.thread-row [data-sidebar-thread-id="personal-chat"]')).not.toBeNull());
  });

  it("preserves a legacy main pointer/history but uses the personal project for fresh Move main", async () => {
    const legacy = { ...bot, legacyHomeProjectId: "legacy-project" };
    const { slot } = await mount({ bots: [legacy], rows: [thread("main", 100, { projectId: "legacy-project" })] });
    fireEvent.click(slot.getByRole("button", { name: /^Test bot/ }));
    expect(slot.inspection.navigateCalls).toContainEqual({ method: "toThread", threadId: "main" });
    await menu(slot, bot.name, "New conversation…");
    await slot.findByRole("dialog", { name: "New conversation" });
    expect(composer.props?.defaultProjectId).toBe(personalProjectId);
    expect(composer.props?.defaultEnvironment).toEqual(personalEnvironment);
    await act(async () => { await expect(composer.props!.onSubmit({ ...request, projectId: "legacy-project" })).rejects.toThrow("Choose no project or an available work project"); });
    expect(slot.inspection.rpcCalls.some((call) => call.method === "conversation_create")).toBe(false);
    await act(() => composer.props!.onSubmit(personalRequest));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: personalRequest, makeMain: false } });
    await waitFor(() => expect(slot.container.querySelector('.thread-row [data-sidebar-thread-id="main"]')).not.toBeNull());
    expect(slot.inspection.rpcCalls.some((call) => call.method === "main_set")).toBe(false);
  });

  it("accepts the personal project selected from a linked-worktree composer unchanged", async () => {
    const { slot } = await mount();
    await menu(slot, bot.name, "New conversation in worktree…");
    await slot.findByRole("dialog", { name: "New conversation in worktree" });
    expect(slot.queryByRole("button", { name: "Continue" })).toBeNull();
    const chosen = { ...personalRequest, environment: { type: "host" as const, hostId: "remote", workspace: { type: "personal" as const } } };
    await act(() => composer.props!.onSubmit(chosen));
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "conversation_create", input: { botId: bot.id, request: chosen, makeMain: false } });
  });

  it("exposes Owner above Member, refuses silent transfer, and submits the full membership payload", async () => {
    const other = { ...bot, id: "other", name: "Other bot", linkedProjectIds: ["second"], mainThreadId: null };
    const { slot, form } = await page(`${bot.id}/projects`, {
      bots: [{ ...bot, linkedProjectIds: ["project", "missing"] }, other],
      projectOwners: [{ projectId: "project", botId: bot.id }, { projectId: "second", botId: other.id }],
    });
    expect(within(form).queryByRole("combobox", { name: "Second project role" })).toBeNull();
    linkProject(form, "Second project"); linkProject(form, "Brand new unrelated project");
    const shared = within(form).getByRole("combobox", { name: "Shared project role" }) as HTMLSelectElement;
    const second = within(form).getByRole("combobox", { name: "Second project role" }) as HTMLSelectElement;
    const unrelated = within(form).getByRole("combobox", { name: "Brand new unrelated project role" }) as HTMLSelectElement;
    const missing = within(form).getByRole("combobox", { name: "Unavailable project (missing) role" }) as HTMLSelectElement;
    expect(shared.value).toBe("owner");
    expect(second.value).toBe("member");
    expect(within(second).getByRole("option", { name: "Owner (Other bot)" })).toBeTruthy();
    expect((within(second).getByRole("option", { name: "Owner (Other bot)" }) as HTMLOptionElement).disabled).toBe(true);
    fireEvent.change(second, { target: { value: "owner" } });
    expect(second.value).toBe("member");
    expect(missing.value).toBe("member");
    fireEvent.change(shared, { target: { value: "member" } });
    fireEvent.change(unrelated, { target: { value: "owner" } });
    fireEvent.click(within(form).getByRole("button", { name: "Unlink Unavailable project (missing)" }));
    fireEvent.click(within(form).getByRole("button", { name: "Unlink Second project" }));
    fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
    await saved(slot);
    expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_update", input: expect.objectContaining({
      botId: bot.id, linkedProjectIds: ["project", "unrelated"], ownedProjectIds: ["unrelated"],
    }) });
  });

  it("waits for fresh project roles before showing an editor draft", async () => {
    const bots = [{ ...bot }]; const projectOwners: Array<{ projectId: string; botId: string }> = [];
    let lists = 0; let arrived!: () => void; let unblock!: () => void;
    const started = new Promise<void>((resolve) => { arrived = resolve; });
    const gate = new Promise<void>((resolve) => { unblock = resolve; });
    // The page's own first list answers at once; the list read after preparing the bot is held.
    const { slot } = await page(bot.id, { bots, projectOwners, beforeList: async () => {
      if (++lists < 2) return;
      bots[0] = { ...bots[0]!, updatedAt: bot.updatedAt + 1 };
      if (!projectOwners.length) projectOwners.push({ projectId: "project", botId: bot.id });
      arrived(); await gate;
    } }, false);
    await act(async () => { await started; });
    try { expect(slot.queryByRole("form", { name: "Edit bot" })).toBeNull(); } finally { await act(async () => { unblock(); }); }
    const form = await slot.findByRole("form", { name: "Edit bot" });
    expect((within(form).getByRole("combobox", { name: "Shared project role" }) as HTMLSelectElement).value).toBe("owner");
    fireEvent.change(within(form).getByRole("textbox", { name: "Role" }), { target: { value: "Reviewer" } });
    fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
    await waitFor(() => expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_update", input: expect.objectContaining({ ownedProjectIds: ["project"], expectedUpdatedAt: bot.updatedAt + 1 }) }));
  });

  it("keeps a role draft, takes roles changed elsewhere and saves against the newest revision", async () => {
    const bots = [{ ...bot }]; const projectOwners = [{ projectId: "project", botId: bot.id }];
    const { slot, form } = await page(bot.id, { bots, projectOwners });
    const role = () => within(form).getByRole("combobox", { name: "Shared project role" }) as HTMLSelectElement;
    fireEvent.change(role(), { target: { value: "member" } });
    bots[0] = { ...bots[0]!, updatedAt: bot.updatedAt + 1, role: "Changed elsewhere" };
    await act(async () => { await slot.behavior.emitRealtime("project-bots-changed", {}); });
    // The untouched field follows the newer bot; the touched ownership keeps the draft.
    await waitFor(() => expect((within(form).getByRole("textbox", { name: "Role" }) as HTMLInputElement).value).toBe("Changed elsewhere"));
    expect(role().value).toBe("member");
    expect(slot.queryByText(/changed elsewhere while you were editing/)).toBeNull();
    fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
    await waitFor(() => expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_update", input: expect.objectContaining({ ownedProjectIds: [], linkedProjectIds: ["project"], expectedUpdatedAt: bot.updatedAt + 1 }) }));
  });

  it("does not reuse a personal or legacy-home worktree", async () => {
    const { slot } = await mount({
      bots: [{ ...bot, legacyHomeProjectId: "legacy-project" }],
      rows: [thread("main", 100), thread("personal-topic", 99, { projectId: personalProjectId })],
      bindings: [{ botId: bot.id, threadId: "main" }, { botId: bot.id, threadId: "personal-topic" }],
    });
    fireEvent.contextMenu(slot.getByText("Conversation personal-topic"));
    fireEvent.click(await slot.findByRole("menuitem", { name: "New conversation in worktree…" }));
    const dialog = await slot.findByRole("dialog", { name: "New conversation in worktree" });
    expect(within(dialog).getByText("Start in a fresh worktree. Choose the branch and harness before sending.")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Continue" })).toBeNull();
    expect(composer.props?.defaultProjectId).toBe("project");
    expect(composer.props?.defaultEnvironment).toEqual({ type: "host", hostId: "host", workspace: { type: "managed-worktree", baseBranch: { kind: "default" } } });
  });

  it("surfaces backend warnings without turning projects into bots", async () => {
    const { slot } = await mount({ warnings: ["A legacy bot needs attention."] });
    expect(slot.getByRole("status").textContent).toBe("A legacy bot needs attention.");
    expect(slot.container.querySelectorAll(".project-group")).toHaveLength(1);
  });
});
