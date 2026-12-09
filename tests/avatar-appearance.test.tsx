// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { loadPluginApp } from "@get-bb/plugin-sdk/testing/app";
import { renderSlot } from "./sidebar-host";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AvatarAppearance } from "../components/avatar-appearance";
import { BotIcon } from "../components/bot-icon";
import {
  AVATAR_SOLID_IDS,
  AVATAR_SOLIDS,
  GRADIENT_PRESETS,
  resolveDither,
  type BotAvatar,
} from "../lib/appearance";
import { ditherSolid } from "../lib/dither";
import { bot, personalProjectId } from "./fixtures";

const app = await loadPluginApp(() => import("../app"));
afterEach(async () => {
  cleanup();
  // Radix restores focus on the next task. Let it finish before jsdom's
  // CustomEvent realm is torn down and the next file creates a fresh one.
  await new Promise(resolve => setTimeout(resolve, 0));
});

const base: BotAvatar = { color: "#168b75", shape: "round", expression: "curious", motion: "still" };

function mountPanel(avatar = base, onChange = vi.fn()) {
  return { ...render(<TooltipProvider><AvatarAppearance avatar={avatar} onChange={onChange} /></TooltipProvider>), onChange };
}

it("renders every solid as an ordered-dithered SVG", () => {
  const { from, to } = resolveDither(base);
  for (const solid of AVATAR_SOLIDS) {
    const { container, unmount } = render(<BotIcon avatar={{ ...base, solid: solid.id }} size={40} label={solid.label} />);
    const svg = container.querySelector("svg.bot-avatar")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 20 20");
    expect(svg.getAttribute("shape-rendering")).toBe("crispEdges");
    expect(svg.getAttribute("data-solid")).toBe(solid.id);
    expect(Array.from(svg.querySelectorAll("path")).map((path) => path.getAttribute("fill"))).toEqual([from, to]);
    const frame = ditherSolid(solid.id, 20);
    expect(Array.from(svg.querySelectorAll("path")).map((path) => path.getAttribute("d"))).toEqual([frame.shade, frame.light]);
    unmount();
  }
});

it("shows a thin foreground ring for the selected bot and a single frame when idle", () => {
  const { container } = render(<BotIcon avatar={{ ...base, solid: "torus" }} size={30} label="Bot" selected />);
  const svg = container.querySelector("svg.bot-avatar")!;
  expect(svg.getAttribute("viewBox")).toBe("0 0 15 15");
  const ring = svg.querySelector(".bot-selected-ring");
  expect(ring?.getAttribute("fill")).toBe("none");
  expect(ring?.getAttribute("stroke")).toBeNull();
  expect(svg.querySelectorAll(".bot-dither-frame")).toHaveLength(0);
  expect(svg.querySelectorAll("path").length).toBe(2);
});

it("keeps one cell per pixel at 20px and two-pixel cells from 24px", () => {
  const { container: small, unmount } = render(<BotIcon avatar={{ ...base, solid: "cube" }} size={20} label="Small" />);
  expect(small.querySelector("svg.bot-avatar")?.getAttribute("viewBox")).toBe("0 0 20 20");
  unmount();
  const { container: large } = render(<BotIcon avatar={{ ...base, solid: "cube" }} size={24} label="Large" />);
  expect(large.querySelector("svg.bot-avatar")?.getAttribute("viewBox")).toBe("0 0 12 12");
});

it("stacks four dithered shimmer frames while working", () => {
  const { container } = render(<BotIcon avatar={{ ...base, solid: "cube" }} size={48} label="Bot" working />);
  const frames = Array.from(container.querySelectorAll(".bot-dither-frame"));
  expect(frames.map((frame) => frame.getAttribute("data-frame"))).toEqual(["0", "1", "2", "3"]);
  expect(frames[0]?.querySelector("path")?.getAttribute("d")).toBe(ditherSolid("cube", 24, 0).shade);
  expect(frames[3]?.querySelector("path")?.getAttribute("d")).toBe(ditherSolid("cube", 24, 3).shade);
});

it("offers only Shape and Gradient categories, with custom colour pickers", () => {
  const { getByRole, queryByRole, getByLabelText } = mountPanel();
  expect(getByRole("group", { name: "Appearance category" })).toBeTruthy();
  expect(getByRole("button", { name: "Randomize appearance" })).toBeTruthy();
  const shapes = getByRole("group", { name: "Shape" });
  expect(shapes.querySelectorAll("button")).toHaveLength(6);
  expect(queryByRole("group", { name: "Gradient presets" })).toBeNull();
  expect(queryByRole("button", { name: "Expression" })).toBeNull();
  expect(queryByRole("button", { name: "Motion" })).toBeNull();
  fireEvent.click(getByRole("button", { name: "Gradient" }));
  const presets = getByRole("group", { name: "Gradient presets" });
  expect(presets.querySelectorAll("button")).toHaveLength(GRADIENT_PRESETS.length);
  for (const preset of GRADIENT_PRESETS) expect(getByRole("button", { name: preset.label })).toBeTruthy();
  expect(getByLabelText("Shadow color")).toBeTruthy();
  expect(getByLabelText("Highlight color")).toBeTruthy();
});

function ControlledPanel({ initial }: { initial: BotAvatar }) {
  const [avatar, setAvatar] = useState(initial);
  return <TooltipProvider><AvatarAppearance avatar={avatar} onChange={setAvatar} /></TooltipProvider>;
}

it("writes the chosen solid and gradient, keeping the legacy colour in sync", () => {
  const { getByRole, getByLabelText } = render(<ControlledPanel initial={base} />);
  const pressed = (name: string) => getByRole("button", { name }).getAttribute("aria-pressed");
  expect(pressed("Sphere")).toBe("true");
  fireEvent.click(getByRole("button", { name: "Octahedron" }));
  expect(pressed("Octahedron")).toBe("true");
  expect(pressed("Sphere")).toBe("false");
  fireEvent.click(getByRole("button", { name: "Gradient" }));
  fireEvent.click(getByRole("button", { name: "Coral" }));
  const preset = GRADIENT_PRESETS.find((entry) => entry.label === "Coral")!;
  expect(pressed("Coral")).toBe("true");
  expect((getByLabelText("Shadow color") as HTMLInputElement).value).toBe(preset.from);
  expect((getByLabelText("Highlight color") as HTMLInputElement).value).toBe(preset.to);
  fireEvent.change(getByLabelText("Shadow color"), { target: { value: "#221133" } });
  expect(pressed("Coral")).toBe("false");
  expect((getByLabelText("Shadow color") as HTMLInputElement).value).toBe("#221133");
  expect((getByLabelText("Highlight color") as HTMLInputElement).value).toBe(preset.to);
  fireEvent.change(getByLabelText("Highlight color"), { target: { value: "#ffccdd" } });
  expect((getByLabelText("Highlight color") as HTMLInputElement).value).toBe("#ffccdd");
});

it("randomizes solid, gradient, and legacy fields together", () => {
  const { getByRole, onChange } = mountPanel();
  fireEvent.click(getByRole("button", { name: "Randomize appearance" }));
  expect(onChange).toHaveBeenCalledTimes(1);
  const next = onChange.mock.calls[0]![0] as BotAvatar;
  expect(AVATAR_SOLID_IDS).toContain(next.solid);
  expect(GRADIENT_PRESETS.map((preset) => preset.label))
    .toContain(GRADIENT_PRESETS.find((preset) => preset.from === next.gradient?.from)?.label);
  expect(next.color).toBe(next.gradient?.to);
});

const pageOptions = () => ({
  rpc: {
    bots_list: () => ({
      personalProjectId, bots: [bot], hosts: [{ id: "host", name: "Local", connected: true }],
      sections: [], projects: [{ id: "project", name: "Project" }],
      threadBindings: [{ threadId: "main", botId: bot.id }], warnings: [],
    }),
    bot_update: () => ({ ...bot, updatedAt: 2 }),
    bot_prepare: () => bot,
  },
});
async function mountPage(subPath: string) {
  const slot = renderSlot(app.navPanels[0]!, { subPath }, pageOptions());
  const form = await slot.findByRole("form", { name: subPath === "new" ? "Create bot" : "Edit bot" });
  return { slot, form, preview: () => within(form).getByRole("img", { name: "Bot preview" }) };
}

it("does not reroll an existing bot when opening its page or customizing", async () => {
  const { form, preview } = await mountPage(bot.id);
  const stored = resolveDither(bot.avatar);
  expect(preview().getAttribute("data-color")).toBe(bot.avatar.color);
  expect(preview().getAttribute("data-shape")).toBe(bot.avatar.shape);
  expect(preview().getAttribute("data-solid")).toBe(stored.solid);
  expect(preview().getAttribute("data-gradient-from")).toBe(stored.from);
  expect(preview().getAttribute("data-gradient-to")).toBe(stored.to);
  fireEvent.click(within(form).getByRole("button", { name: "Customize appearance" }));
  fireEvent.click(within(within(form).getByRole("group", { name: "Bot appearance" })).getByRole("button", { name: "Torus" }));
  expect(preview().getAttribute("data-solid")).toBe("torus");
  fireEvent.click(within(form).getByRole("button", { name: "Customize appearance" }));
  expect(within(form).queryByRole("group", { name: "Bot appearance" })).toBeNull();
  expect(preview().getAttribute("data-solid")).toBe("torus");
  expect(preview().getAttribute("data-gradient-from")).toBe(stored.from);
});

it("rolls a new bot's appearance once and keeps it while the draft is edited", async () => {
  const { form, preview } = await mountPage("new");
  const first = {
    solid: preview().getAttribute("data-solid"),
    from: preview().getAttribute("data-gradient-from"),
    to: preview().getAttribute("data-gradient-to"),
    fill: preview().getAttribute("data-color"),
  };
  expect(AVATAR_SOLID_IDS).toContain(first.solid);
  expect(GRADIENT_PRESETS.some((preset) => preset.from === first.from && preset.to === first.to)).toBe(true);
  expect(first.fill).toBe(first.to);
  expect(Array.from(preview().querySelectorAll("path")).map((path) => path.getAttribute("fill"))).toEqual([first.from, first.to]);
  fireEvent.change(within(form).getByRole("textbox", { name: "Bot name" }), { target: { value: "Scout" } });
  fireEvent.change(within(form).getByRole("textbox", { name: "SOUL.md" }), { target: { value: "Curious." } });
  expect(preview().getAttribute("data-solid")).toBe(first.solid);
  expect(preview().getAttribute("data-gradient-from")).toBe(first.from);
  expect(preview().getAttribute("data-gradient-to")).toBe(first.to);
  expect(preview().getAttribute("data-color")).toBe(first.fill);
});

it("offers one dice beside Customize and saves its result only on explicit Save", async () => {
  const { slot, form, preview } = await mountPage(bot.id);
  const dice = within(form).getByRole("button", { name: "Randomize appearance" });
  expect(dice.parentElement?.querySelector('[aria-label="Customize appearance"]')).toBeTruthy();
  const random = vi.spyOn(Math, "random").mockReturnValue(0);
  try { fireEvent.click(dice); } finally { random.mockRestore(); }
  const avatar = {
    color: preview().getAttribute("data-color"),
    shape: preview().getAttribute("data-shape"),
    solid: preview().getAttribute("data-solid"),
    gradient: { from: preview().getAttribute("data-gradient-from"), to: preview().getAttribute("data-gradient-to") },
  };
  expect(avatar.solid).toBe("sphere");
  expect(avatar.gradient.from).toBe(GRADIENT_PRESETS[0]!.from);
  expect(avatar.gradient.to).toBe(GRADIENT_PRESETS[0]!.to);
  expect(avatar.color).toBe(GRADIENT_PRESETS[0]!.to);
  expect(slot.inspection.rpcCalls.some(call => call.method === "bot_update")).toBe(false);
  fireEvent.click(within(form).getByRole("button", { name: "Customize appearance" }));
  expect(within(within(form).getByRole("group", { name: "Bot appearance" })).queryByRole("button", { name: "Randomize appearance" })).toBeNull();
  fireEvent.click(slot.getByRole("button", { name: "Save bot" }));
  await waitFor(() => expect(slot.inspection.rpcCalls).toContainEqual({ method: "bot_update", input: expect.objectContaining({ avatar: expect.objectContaining(avatar) }) }));
});
