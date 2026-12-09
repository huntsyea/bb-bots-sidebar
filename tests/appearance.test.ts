import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { avatarSchema } from "../contract";
import {
  AVATAR_COLORS,
  AVATAR_EXPRESSION_IDS,
  AVATAR_MOTION_IDS,
  AVATAR_SHAPE_IDS,
  AVATAR_SOLIDS,
  AVATAR_SOLID_IDS,
  GRADIENT_PRESETS,
  isNeutralPresetColor,
  paletteColorForSeed,
  randomAvatar,
  resolveDither,
  shapePath,
} from "../lib/appearance";

const legacy = { color: "#168b75", shape: "round", expression: "curious", motion: "still" } as const;

function luminance(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * ((value >> 16) & 255) + 0.7152 * ((value >> 8) & 255) + 0.0722 * (value & 255);
}

it("exposes 8 legacy shapes, 16 expressions, 3 motions, 6 solids, and 14 chromatic colors", () => {
  expect(AVATAR_SHAPE_IDS).toHaveLength(8);
  expect(AVATAR_EXPRESSION_IDS).toHaveLength(16);
  expect(AVATAR_MOTION_IDS).toEqual(["calm", "playful", "still"]);
  expect(AVATAR_SOLID_IDS).toEqual(["sphere", "torus", "capsule", "cube", "cone", "octahedron"]);
  expect(AVATAR_SOLIDS.map((solid) => solid.id)).toEqual(AVATAR_SOLID_IDS);
  expect(AVATAR_COLORS).toHaveLength(14);
  expect(new Set(AVATAR_COLORS).size).toBe(14);
});

it("offers ten chromatic shadow→highlight gradient presets", () => {
  expect(GRADIENT_PRESETS).toHaveLength(10);
  expect(new Set(GRADIENT_PRESETS.map((preset) => preset.id)).size).toBe(10);
  for (const preset of GRADIENT_PRESETS) {
    expect(preset.from).toMatch(/^#[0-9a-f]{6}$/);
    expect(preset.to).toMatch(/^#[0-9a-f]{6}$/);
    expect(isNeutralPresetColor(preset.from)).toBe(false);
    expect(isNeutralPresetColor(preset.to)).toBe(false);
    expect(luminance(preset.from)).toBeLessThan(luminance(preset.to));
  }
});

it("keeps legacy colours and schema fields, adding only optional solid and gradient", () => {
  expect(avatarSchema.parse(legacy)).toEqual(legacy);
  expect(avatarSchema.parse({ ...legacy, solid: "torus", gradient: { from: "#123456", to: "#abcdef" } }))
    .toEqual({ ...legacy, solid: "torus", gradient: { from: "#123456", to: "#abcdef" } });
  expect(avatarSchema.parse({ ...legacy, shape: "cloud", expression: "unimpressed", motion: "playful" }).shape).toBe("cloud");
  expect(() => avatarSchema.parse({ ...legacy, solid: "pyramid" })).toThrow();
  expect(() => avatarSchema.parse({ ...legacy, gradient: { from: "#123456" } })).toThrow();
  expect(() => avatarSchema.parse({ ...legacy, gradient: { from: "#123456", to: "#abcdef", extra: "#000000" } })).toThrow();
  expect(() => avatarSchema.parse({ ...legacy, extra: "#000000" })).toThrow();
});

it("derives a solid and a deep→light gradient for every stored legacy shape", () => {
  const solids = { round: "sphere", blob: "sphere", droplet: "sphere", squircle: "cube", capsule: "capsule", triangle: "cone", hexagon: "octahedron", cloud: "torus" } as const;
  for (const shape of AVATAR_SHAPE_IDS) {
    const resolved = resolveDither({ color: "#168b75", shape });
    expect(resolved.solid).toBe(solids[shape]);
    expect(resolved.from).toMatch(/^#[0-9a-f]{6}$/);
    expect(resolved.to).toMatch(/^#[0-9a-f]{6}$/);
    expect(luminance(resolved.from)).toBeLessThan(luminance(resolved.to));
  }
});

it("prefers stored solid and gradient over the legacy derivation", () => {
  expect(resolveDither({ color: "#168b75", shape: "round", solid: "octahedron", gradient: { from: "#101028", to: "#f0b0ff" } }))
    .toEqual({ solid: "octahedron", from: "#101028", to: "#f0b0ff" });
  expect(resolveDither({ ...legacy, gradient: { from: "#101028", to: "#f0b0ff" } }))
    .toMatchObject({ solid: "sphere", from: "#101028", to: "#f0b0ff" });
});

it("preserves the original three shape paths", () => {
  expect(shapePath("round")).toBe("M50 4A46 46 0 1 1 49.99 4Z");
  expect(shapePath("blob")).toBe("M50 4C69 2 89 13 94 32C99 51 91 76 74 89C58 101 32 96 17 82C2 68 3 43 12 25C20 9 34 6 50 4Z");
  expect(shapePath("squircle")).toBe("M50 5C70 5 82 6 90 14C98 22 99 34 99 50C99 66 98 78 90 86C82 94 70 95 50 95C30 95 18 94 10 86C2 78 1 66 1 50C1 34 2 22 10 14C18 6 30 5 50 5Z");
});

it("gives every legacy shape a distinct path", () => {
  const paths = AVATAR_SHAPE_IDS.map((shape) => shapePath(shape));
  expect(new Set(paths).size).toBe(8);
});

it("keeps the droplet bulb inside y<=96", () => {
  const path = shapePath("droplet");
  const startY = Number(/([\d.]+)A/.exec(path)?.[1]);
  const radius = Number(/A([\d.]+)/.exec(path)?.[1]);
  expect(startY + radius).toBeLessThanOrEqual(96);
});

it("does not import zod so the app can load options without the schema", () => {
  expect(readFileSync(new URL("../lib/appearance.ts", import.meta.url), "utf8")).not.toMatch(/from ["']zod["']/);
});

it("rolls a complete appearance once, keeping the legacy fields for the CLI", () => {
  let calls = 0;
  const random = () => { calls += 1; return 0.25; };
  const avatar = randomAvatar(random);
  expect(calls).toBe(5);
  expect(avatar).toEqual(randomAvatar(() => 0.25));
  expect(AVATAR_SHAPE_IDS).toContain(avatar.shape);
  expect(AVATAR_EXPRESSION_IDS).toContain(avatar.expression);
  expect(AVATAR_MOTION_IDS).toContain(avatar.motion);
  expect(AVATAR_SOLID_IDS).toContain(avatar.solid);
  expect(GRADIENT_PRESETS.map((preset) => preset.label)).toContain(GRADIENT_PRESETS.find((preset) => preset.from === avatar.gradient?.from)?.label);
  expect(avatar.color).toBe(avatar.gradient?.to);
  expect(isNeutralPresetColor(avatar.gradient!.from)).toBe(false);
  expect(isNeutralPresetColor(avatar.gradient!.to)).toBe(false);
  expect(avatarSchema.parse(avatar)).toEqual(avatar);
});

it("reaches every solid and preset from repeated rolls", () => {
  const solids = new Set<string>();
  const presets = new Set<string>();
  let tick = 0;
  const random = () => {
    // Five lanes on a shared counter so every lane eventually reaches its end.
    const lane = tick % 5;
    const step = Math.floor(tick / 5);
    tick += 1;
    const size = [GRADIENT_PRESETS.length, AVATAR_SHAPE_IDS.length, AVATAR_EXPRESSION_IDS.length, AVATAR_MOTION_IDS.length, AVATAR_SOLID_IDS.length][lane]!;
    return ((step % size) + 0.5) / size;
  };
  for (let roll = 0; roll < 60; roll++) {
    const avatar = randomAvatar(random);
    solids.add(avatar.solid!);
    presets.add(`${avatar.gradient!.from}-${avatar.gradient!.to}`);
  }
  expect(solids.size).toBe(6);
  expect(presets.size).toBe(10);
});

it("uses the chromatic palette for migration fallbacks, never ink", () => {
  const color = paletteColorForSeed("bot_ffffffffffffffff");
  expect(AVATAR_COLORS).toContain(color);
  expect(color).not.toBe("#0a0a0c");
  expect(isNeutralPresetColor(color)).toBe(false);
});
