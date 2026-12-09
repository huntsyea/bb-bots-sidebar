import { expect, it } from "vitest";
import { AVATAR_SOLID_IDS } from "../lib/appearance";
import { ditherSolid, gridForSize } from "../lib/dither";

function cells(path: string): Array<[number, number]> {
  const result: Array<[number, number]> = [];
  for (const match of path.matchAll(/M(\d+) (\d+)h(-?\d+)v1h/g)) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    for (let offset = 0; offset < Number(match[3]); offset++) result.push([x + offset, y]);
  }
  return result;
}

it("uses one cell per pixel below 24px and whole 2px cells above it", () => {
  expect(gridForSize(20)).toBe(20);
  expect(gridForSize(23)).toBe(23);
  expect(gridForSize(24)).toBe(12);
  expect(gridForSize(30)).toBe(15);
  expect(gridForSize(48)).toBe(24);
  expect(gridForSize(8)).toBe(10);
  expect(gridForSize(200)).toBe(32);
});

it("is deterministic and memoized per solid, grid and frame", () => {
  for (const solid of AVATAR_SOLID_IDS) {
    expect(ditherSolid(solid, 16)).toEqual(ditherSolid(solid, 16));
    expect(ditherSolid(solid, 16)).toBe(ditherSolid(solid, 16));
    expect(ditherSolid(solid, 16, 0)).not.toBe(ditherSolid(solid, 16, 1));
  }
});

it("renders every solid inside the grid with both tones", () => {
  for (const grid of [10, 15, 20, 24, 32]) {
    for (const solid of AVATAR_SOLID_IDS) {
      const frame = ditherSolid(solid, grid);
      expect(frame.shade.length, `${solid} shade @${grid}`).toBeGreaterThan(0);
      expect(frame.light.length, `${solid} light @${grid}`).toBeGreaterThan(0);
      for (const [x, y] of [...cells(frame.shade), ...cells(frame.light)]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(grid);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThan(grid);
      }
    }
  }
});

it("clamps the grid into the supported range", () => {
  expect(ditherSolid("sphere", 2)).toEqual(ditherSolid("sphere", 10));
  expect(ditherSolid("sphere", 99)).toEqual(ditherSolid("sphere", 32));
});

it("lights a sphere from the upper left", () => {
  const grid = 24;
  const frame = ditherSolid("sphere", grid);
  const light = cells(frame.light);
  const shade = cells(frame.shade);
  const centre = (list: Array<[number, number]>) => list.reduce((total, [x, y]) => [total[0] + x / list.length, total[1] + y / list.length] as [number, number], [0, 0]);
  const [lightX, lightY] = centre(light);
  const [shadeX, shadeY] = centre(shade);
  expect(lightX).toBeLessThan(shadeX);
  expect(lightY).toBeLessThan(shadeY);
  expect(lightX + lightY).toBeLessThan(grid);
});

it("moves the light across four distinct shimmer frames", () => {
  for (const solid of AVATAR_SOLID_IDS) {
    const frames = [0, 1, 2, 3].map((frame) => JSON.stringify(ditherSolid(solid, 24, frame)));
    expect(new Set(frames).size, solid).toBe(4);
  }
});
