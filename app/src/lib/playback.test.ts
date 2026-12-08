import { describe, expect, it } from "vitest";
import { positionsAt } from "./playback";
import type { PlaybackSample } from "./types";

const s = (t: number, ...pts: [number, number][]): PlaybackSample => [t, pts.map(([x, y]) => [x, y, 0, 0])];

describe("positionsAt", () => {
  const samples = [s(1000, [100, 100]), s(1500, [120, 140]), s(2000)];

  it("interpolates a target between two samples", () => {
    expect(positionsAt(samples, 1250)).toEqual([{ x: 110, y: 120 }]);
  });

  it("returns exact positions at a sample time", () => {
    expect(positionsAt(samples, 1000)).toEqual([{ x: 100, y: 100 }]);
  });

  it("does not interpolate towards a sample where the target disappeared", () => {
    expect(positionsAt(samples, 1750)).toEqual([{ x: 120, y: 140 }]);
    expect(positionsAt(samples, 2000)).toEqual([]);
  });

  it("returns nothing outside the recording", () => {
    expect(positionsAt(samples, 500)).toEqual([]);
    expect(positionsAt(samples, 9000)).toEqual([]);
  });

  it("matches targets by distance, not by slot order", () => {
    const swapped = [s(0, [0, 0], [300, 300]), s(500, [310, 300], [10, 0])];
    const out = positionsAt(swapped, 250);
    expect(out).toContainEqual({ x: 5, y: 0 });
    expect(out).toContainEqual({ x: 305, y: 300 });
  });

  it("skips targets without plan coordinates", () => {
    const raw: PlaybackSample[] = [[0, [[null, null, 10, 20]]], [500, [[null, null, 10, 20]]]];
    expect(positionsAt(raw, 100)).toEqual([]);
  });

  it("does not bridge a gap longer than a second", () => {
    const gap = [s(0, [0, 0]), s(5000, [100, 0])];
    expect(positionsAt(gap, 2500)).toEqual([]);
  });
});
