/**
 * Ordered-dither renderer for two-tone 3D solids. Pure: no DOM and no canvas,
 * so the same output works in jsdom tests and memoizes per solid/grid/frame.
 */

import type { AvatarSolid } from "./appearance";

export type DitherFrame = { shade: string; light: string };

type Vec3 = readonly [number, number, number];
type Sample = { d: number; l: number };
type Solid = (u: number, v: number, light: Vec3, frame: number) => Sample | null;

const GRID_MIN = 10;
const GRID_MAX = 32;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** One cell per pixel below 24px; whole 2px cells above it. */
export function gridForSize(size: number): number {
  return clamp(size < 24 ? Math.round(size) : Math.round(size / 2), GRID_MIN, GRID_MAX);
}

function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

/** Lambert lighting from the upper left; `frame` swings the light around the solid. */
function lightFor(frame: number): Vec3 {
  const angle = (frame % 4) * (Math.PI / 6);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return normalize([-0.52 * cos + 0.66 * sin, -0.52 * sin - 0.66 * cos, 0.72]);
}

function lit(normal: Vec3, light: Vec3): number {
  const [nx, ny, nz] = normalize(normal);
  return 0.14 + 0.86 * Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
}

/** Signed distance to a convex polygon: positive inside. */
function polygonField(u: number, v: number, points: ReadonlyArray<readonly [number, number]>): number {
  let field = Infinity;
  for (let index = 0; index < points.length; index++) {
    const [ax, ay] = points[index]!;
    const [bx, by] = points[(index + 1) % points.length]!;
    const ex = bx - ax;
    const ey = by - ay;
    const length = Math.hypot(ex, ey) || 1;
    field = Math.min(field, (ex * (v - ay) - ey * (u - ax)) / length);
  }
  return field;
}

const CAPSULE_HALF = 0.32;
const CAPSULE_RADIUS = 0.56;
const TORUS_MAJOR = 0.66;
const TORUS_MINOR = 0.34;
const CUBE_HALF = 0.9;
const CUBE_TOP = -0.93;
const CUBE_OUTLINE = [[0, CUBE_TOP], [CUBE_HALF, CUBE_TOP / 2], [CUBE_HALF, -CUBE_TOP / 2], [0, -CUBE_TOP], [-CUBE_HALF, -CUBE_TOP / 2], [-CUBE_HALF, CUBE_TOP / 2]] as const;
const CUBE_NORMALS: readonly Vec3[] = [[0, -0.58, 0.81], [-0.62, 0.2, 0.72], [0.62, 0.2, 0.72]];
const CUBE_TONES = [0.92, 0.6, 0.22] as const;
const OCTA_X = 0.98;
const OCTA_OUTLINE = [[0, -OCTA_X], [OCTA_X, 0], [0, OCTA_X], [-OCTA_X, 0]] as const;
const OCTA_NORMALS: readonly Vec3[] = [[-0.62, -0.54, 0.57], [0.62, -0.54, 0.57], [-0.62, 0.54, 0.57], [0.62, 0.54, 0.57]];
const OCTA_TONES = [0.96, 0.7, 0.44, 0.2] as const;
const CONE_APEX = -0.95;
const CONE_BASE = 0.6;
const CONE_HALF = 0.95;
const CONE_RY = 0.32;

/** Flat face tones stay clearly separated; the rank ladder reshuffles as the light turns. */
const FRAME_DRIFT = [0, 0.09, -0.06, 0.15] as const;

function rankTones(dots: readonly number[], ladder: readonly number[]): number[] {
  const tones: number[] = [];
  [...dots.keys()]
    .sort((a, b) => dots[b]! - dots[a]! || a - b)
    .forEach((face, rank) => { tones[face] = ladder[rank]!; });
  return tones;
}

function facetTone(tone: number, u: number, v: number, light: Vec3, frame: number): number {
  const drift = FRAME_DRIFT[frame % 4]! * (0.5 + 0.3 * (u + v));
  const gradient = 0.06 * clamp(-(u * light[0] + v * light[1]), -0.5, 0.5);
  return clamp(tone + drift + gradient);
}

function faceDots(normals: readonly Vec3[], light: Vec3): number[] {
  return normals.map((normal) => {
    const [nx, ny, nz] = normalize(normal);
    return Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
  });
}

const CUBE_FRAME_TONES = [0, 1, 2, 3].map((frame) => rankTones(faceDots(CUBE_NORMALS, lightFor(frame)), CUBE_TONES));
const OCTA_FRAME_TONES = [0, 1, 2, 3].map((frame) => rankTones(faceDots(OCTA_NORMALS, lightFor(frame)), OCTA_TONES));

const sphere: Solid = (u, v, light) => {
  const r2 = u * u + v * v;
  if (r2 > 1.3) return null;
  const r = Math.sqrt(r2);
  return { d: 1 - r, l: lit([u, v, Math.sqrt(Math.max(0, 1 - r2))], light) };
};

const torus: Solid = (u, v, light) => {
  const distance = Math.hypot(u, v) || 1e-6;
  const offset = distance - TORUS_MAJOR;
  if (Math.abs(offset) > TORUS_MINOR * 1.3) return null;
  const t = offset / TORUS_MINOR;
  const normal: Vec3 = [(u / distance) * t, (v / distance) * t, Math.sqrt(Math.max(0, 1 - t * t))];
  return { d: TORUS_MINOR - Math.abs(offset), l: lit(normal, light) };
};

const capsule: Solid = (u, v, light) => {
  const dx = u - clamp(u, -CAPSULE_HALF, CAPSULE_HALF);
  const r2 = dx * dx + v * v;
  const r = Math.sqrt(r2);
  if (r > CAPSULE_RADIUS * 1.3) return null;
  const nx = dx / CAPSULE_RADIUS;
  const ny = v / CAPSULE_RADIUS;
  return { d: CAPSULE_RADIUS - r, l: lit([nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))], light) };
};

const cube: Solid = (u, v, light, frame) => {
  if (polygonField(u, v, CUBE_OUTLINE) < 0) return null;
  // Top rhombus between the top vertex and the centre, then the left or right face.
  const half = -CUBE_TOP / 2;
  const topHalf = CUBE_HALF * (v <= CUBE_TOP / 2 ? (v - CUBE_TOP) / half : -v / half);
  const face = v <= 0 && Math.abs(u) <= topHalf ? 0 : u <= 0 ? 1 : 2;
  return { d: 1, l: facetTone(CUBE_FRAME_TONES[frame % 4]![face]!, u, v, light, frame) };
};

const cone: Solid = (u, v, light) => {
  const t = (v - CONE_APEX) / (CONE_BASE - CONE_APEX);
  const body = Math.min((CONE_HALF * t - Math.abs(u)) * 0.86, CONE_BASE - v);
  const ellipse = 1 - (u / CONE_HALF) ** 2 - ((v - CONE_BASE) / CONE_RY) ** 2;
  const d = Math.max(body, ellipse * CONE_RY);
  if (d < -0.12) return null;
  const falloff = Math.hypot(u - light[0] * 0.45, (v - light[1] * 0.35) * 1.05);
  return { d, l: clamp(1.05 - falloff * 1.15) };
};

const octahedron: Solid = (u, v, light, frame) => {
  if (polygonField(u, v, OCTA_OUTLINE) < 0) return null;
  const face = (u < 0 ? 0 : 1) + (v < 0 ? 0 : 2);
  return { d: 1, l: facetTone(OCTA_FRAME_TONES[frame % 4]![face]!, u, v, light, frame) };
};

const SOLIDS: Record<AvatarSolid, Solid> = { sphere, torus, capsule, cube, cone, octahedron };

function render(grid: number, frame: number, sample: Solid): DitherFrame {
  const light = lightFor(frame);
  const shade: string[] = [];
  const highlight: string[] = [];
  for (let y = 0; y < grid; y++) {
    let run: "shade" | "light" | null = null;
    let start = 0;
    for (let x = 0; x <= grid; x++) {
      let tone: "shade" | "light" | null = null;
      if (x < grid) {
        const result = sample(((x + 0.5) * 2) / grid - 1, ((y + 0.5) * 2) / grid - 1, light, frame);
        if (result) {
          const threshold = (BAYER4[(y & 3) * 4 + (x & 3)]! + 0.5) / 16;
          if (0.5 + result.d * grid * 0.5 > threshold) tone = result.l > threshold ? "light" : "shade";
        }
      }
      if (tone !== run) {
        if (run) (run === "light" ? highlight : shade).push(`M${start} ${y}h${x - start}v1h${start - x}z`);
        run = tone;
        start = x;
      }
    }
  }
  return { shade: shade.join(""), light: highlight.join("") };
}

// A grid range of 10–32 across six solids and four frames stays small enough
// that the cache never needs eviction.
const cache = new Map<string, DitherFrame>();

export function ditherSolid(solid: AvatarSolid, grid: number, frame = 0): DitherFrame {
  const cells = clamp(Math.round(grid), GRID_MIN, GRID_MAX);
  const step = ((frame % 4) + 4) % 4;
  const key = `${solid}|${cells}|${step}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const output = render(cells, step, SOLIDS[solid]);
  cache.set(key, output);
  return output;
}
