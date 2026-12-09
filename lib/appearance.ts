/**
 * Avatar options. Legacy silhouette colours and shapes come from bloub (MIT);
 * see THIRD_PARTY_NOTICES.md. They stay in stored data as the source for the
 * dithered solid gradient, so the legacy fields remain required and untouched.
 * Pure module: no zod, so the app can import options without the contract schema.
 */

export const AVATAR_SHAPE_IDS = ["round", "blob", "squircle", "capsule", "triangle", "hexagon", "cloud", "droplet"] as const;
export const AVATAR_EXPRESSION_IDS = [
  "curious", "happy", "focused", "sleepy",
  "neutral", "surprised", "excited", "laughing", "angry", "sad", "scared",
  "suspicious", "confused", "proud", "shy", "unimpressed",
] as const;
export const AVATAR_MOTION_IDS = ["calm", "playful", "still"] as const;
export const AVATAR_SOLID_IDS = ["sphere", "torus", "capsule", "cube", "cone", "octahedron"] as const;

/** Existing five chromatic fills plus bloub’s nine chromatic colors. No ink/cream/gray. */
export const AVATAR_COLORS = [
  "#6d5efc", "#e44f67", "#168b75", "#cb7428", "#2f6dcc",
  "#8b5e3c", "#e8483f", "#f08a24", "#f0b429", "#3ecf8e",
  "#2fbfa0", "#3b93f0", "#8b5cf6", "#e152b0",
] as const;

export type AvatarSolid = (typeof AVATAR_SOLID_IDS)[number];
export type AvatarGradient = { from: string; to: string };

export const AVATAR_SOLIDS: Array<{ id: AvatarSolid; label: string }> = [
  { id: "sphere", label: "Sphere" },
  { id: "torus", label: "Torus" },
  { id: "capsule", label: "Capsule" },
  { id: "cube", label: "Cube" },
  { id: "cone", label: "Cone" },
  { id: "octahedron", label: "Octahedron" },
];

/** Deep shadow → bright highlight. Every pair is chromatic, never ink or cream. */
export const GRADIENT_PRESETS = [
  { id: "ember", label: "Ember", from: "#6d1f18", to: "#ff8a4c" },
  { id: "lagoon", label: "Lagoon", from: "#0c3a4a", to: "#3ed6d6" },
  { id: "aurora", label: "Aurora", from: "#123c34", to: "#69f0c0" },
  { id: "dusk", label: "Dusk", from: "#2a1a4a", to: "#b07bff" },
  { id: "citrus", label: "Citrus", from: "#463806", to: "#ffe14d" },
  { id: "glacier", label: "Glacier", from: "#12324d", to: "#9fe8ff" },
  { id: "orchid", label: "Orchid", from: "#3d1440", to: "#ff9ae0" },
  { id: "moss", label: "Moss", from: "#12331f", to: "#8ce06a" },
  { id: "coral", label: "Coral", from: "#541a24", to: "#ff9a8a" },
  { id: "cobalt", label: "Cobalt", from: "#101c4a", to: "#6fa8ff" },
] as const;

export const AVATAR_SHAPES: Array<{ id: (typeof AVATAR_SHAPE_IDS)[number]; label: string }> = [
  { id: "round", label: "Orb" },
  { id: "blob", label: "Bloub" },
  { id: "squircle", label: "Soft square" },
  { id: "capsule", label: "Capsule" },
  { id: "triangle", label: "Triangle" },
  { id: "hexagon", label: "Hexagon" },
  { id: "cloud", label: "Cloud" },
  { id: "droplet", label: "Droplet" },
];

export type AvatarShape = (typeof AVATAR_SHAPE_IDS)[number];
export type AvatarExpression = (typeof AVATAR_EXPRESSION_IDS)[number];
export type AvatarMotion = (typeof AVATAR_MOTION_IDS)[number];
export type BotAvatar = {
  color: string;
  shape: AvatarShape;
  expression: AvatarExpression;
  motion: AvatarMotion;
  solid?: AvatarSolid;
  gradient?: AvatarGradient;
};

const ROUND_PATH = "M50 4A46 46 0 1 1 49.99 4Z";
const BLOB_PATH = "M50 4C69 2 89 13 94 32C99 51 91 76 74 89C58 101 32 96 17 82C2 68 3 43 12 25C20 9 34 6 50 4Z";
const SQUIRCLE_PATH = "M50 5C70 5 82 6 90 14C98 22 99 34 99 50C99 66 98 78 90 86C82 94 70 95 50 95C30 95 18 94 10 86C2 78 1 66 1 50C1 34 2 22 10 14C18 6 30 5 50 5Z";

/** Legacy silhouette geometry, kept because stored bots still carry a shape. */
export function shapePath(shape: AvatarShape): string {
  if (shape === "blob") return BLOB_PATH;
  if (shape === "squircle") return SQUIRCLE_PATH;
  if (shape === "capsule") return "M26 30H74A20 20 0 0 1 74 70H26A20 20 0 0 1 26 30Z";
  if (shape === "triangle") return "M50 10L90 86H10Z";
  if (shape === "hexagon") return "M50 8L86 29V71L50 92L14 71V29Z";
  if (shape === "cloud") {
    return "M18 58C10 58 8 46 18 42C16 28 32 22 42 30C48 16 72 16 80 30C94 28 98 46 88 52C96 62 88 74 74 70C66 80 38 80 28 68C16 72 12 64 18 58Z";
  }
  if (shape === "droplet") return "M50 8C76 32 80 48 80 66A30 30 0 1 1 20 66C20 48 24 32 50 8Z";
  return ROUND_PATH;
}

const LEGACY_SOLIDS: Record<AvatarShape, AvatarSolid> = {
  round: "sphere", blob: "sphere", droplet: "sphere",
  squircle: "cube", capsule: "capsule", triangle: "cone",
  hexagon: "octahedron", cloud: "torus",
};

function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return [0, 0, 0];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mix(hex: string, target: readonly [number, number, number], amount: number): string {
  const [r, g, b] = channels(hex);
  return `#${[r, g, b]
    .map((channel, index) => Math.round(channel + (target[index]! - channel) * amount).toString(16).padStart(2, "0"))
    .join("")}`;
}

const INK: [number, number, number] = [0, 0, 0];
const PAPER: [number, number, number] = [255, 255, 255];

/** Derive the dithered solid for a stored avatar without ever writing it back. */
export function resolveDither(avatar: Pick<BotAvatar, "color" | "shape"> & Partial<Pick<BotAvatar, "solid" | "gradient">>): { solid: AvatarSolid; from: string; to: string } {
  return {
    solid: avatar.solid ?? LEGACY_SOLIDS[avatar.shape],
    from: avatar.gradient?.from ?? mix(avatar.color, INK, 0.55),
    to: avatar.gradient?.to ?? mix(avatar.color, PAPER, 0.42),
  };
}

export function isNeutralPresetColor(hex: string): boolean {
  const value = Number.parseInt(hex.slice(1), 16);
  if (!Number.isFinite(value)) return false;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return Math.max(r, g, b) - Math.min(r, g, b) < 14;
}

export function paletteColorForSeed(seed: string): (typeof AVATAR_COLORS)[number] {
  const n = Number.parseInt(seed.slice(-2), 16);
  const index = Number.isFinite(n) ? n : 0;
  return AVATAR_COLORS[index % AVATAR_COLORS.length]!;
}

function pick<T>(items: readonly T[], random: () => number): T {
  const index = Math.min(items.length - 1, Math.max(0, Math.floor(random() * items.length)));
  return items[index]!;
}

/** One full roll per draft. Caller must lazy-init so existing bots stay put. */
export function randomAvatar(random: () => number = Math.random): BotAvatar {
  const preset = pick(GRADIENT_PRESETS, random);
  return {
    // Legacy fields stay populated: colour tracks the highlight for older clients.
    color: preset.to,
    shape: pick(AVATAR_SHAPE_IDS, random),
    expression: pick(AVATAR_EXPRESSION_IDS, random),
    motion: pick(AVATAR_MOTION_IDS, random),
    solid: pick(AVATAR_SOLID_IDS, random),
    gradient: { from: preset.from, to: preset.to },
  };
}
