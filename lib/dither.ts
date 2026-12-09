/**
 * Ordered-dither renderer for two-tone 3D solids. Pure: no DOM and no canvas,
 * so the same output works in jsdom tests and memoizes per solid/grid/frame.
 */

import type { AvatarSolid } from "./appearance";

export type DitherFrame = { shade: string; light: string };

type Vec3 = readonly [number, number, number];
type Sample = { d: number; l: number };
type Solid = (u: number, v: number, light: Vec3) => Sample | null;

const GRID_MIN = 10;
const GRID_MAX = 32;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** Whole-pixel cells: 30px is 15 cells, 48px is 24. */
export function gridForSize(size: number): number {
  return clamp(Math.round(size / 2), GRID_MIN, GRID_MAX);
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

/** Signed distance to a convex polygon: positive inside, in grid units. */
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

const CAPSULE_HALF = 0.3;
const CAPSULE_RADIUS = 0.44;
const TORUS_MAJOR = 0.66;
const TORUS_MINOR = 0.34;
const CUBE_HALF = 0.66;
const CUBE_OUTLINE = [[0, -0.8], [CUBE_HALF, -0.4], [CUBE_HALF, 0.4], [0, 0.8], [-CUBE_HALF, 0.4], [-CUBE_HALF, -0.4]] as const;
const CUBE_TOP: Vec3 = [0, -0.58, 0.81];
const CUBE_LEFT: Vec3 = [-0.68, 0.2, 0.7];
const CUBE_RIGHT: Vec3 = [0.68, 0.2, 0.7];
const OCTA_OUTLINE = [[0, -0.9], [0.76, 0], [0, 0.9], [-0.76, 0]] as const;
const CONE_APEX = -0.86;
const CONE_BASE = 0.56;
const CONE_HALF = 0.72;
const CONE_RY = 0.26;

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

const cube: Solid = (u, v, light) => {
  const d = polygonField(u, v, CUBE_OUTLINE);
  if (d < -0.12) return null;
  // Top rhombus, then the left or right face, with a slight positional gradient.
  const topHalf = v <= -0.4 ? (v + 0.8) / 0.4 : Math.max(0, -v / 0.4);
  const normal = v <= 0 && Math.abs(u) <= CUBE_HALF * topHalf ? CUBE_TOP : u <= 0 ? CUBE_LEFT : CUBE_RIGHT;
  return { d, l: clamp(lit(normal, light) + 0.07 * clamp(-(u * light[0] + v * light[1]), -0.5, 0.5)) };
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

const octahedron: Solid = (u, v, light) => {
  const d = polygonField(u, v, OCTA_OUTLINE);
  if (d < -0.12) return null;
  const normal: Vec3 = [u < 0 ? -0.62 : 0.62, v < 0 ? -0.54 : 0.54, 0.57];
  return { d, l: clamp(lit(normal, light) + 0.07 * clamp(-(u * light[0] + v * light[1]), -0.5, 0.5)) };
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
        const result = sample(((x + 0.5) * 2) / grid - 1, ((y + 0.5) * 2) / grid - 1, light);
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
