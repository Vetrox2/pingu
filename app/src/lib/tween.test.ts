import { describe, expect, it } from "vitest";
import { tweenStep } from "./tween";

describe("tweenStep", () => {
  it("moves each shown dot part of the way towards its target", () => {
    const out = tweenStep([{ x: 0, y: 0 }], [{ x: 100, y: 0 }], 120, 120);
    expect(out).toHaveLength(1);
    expect(out[0].x).toBeGreaterThan(50);
    expect(out[0].x).toBeLessThan(100);
  });

  it("matches dots by distance, not by order", () => {
    const out = tweenStep([{ x: 0, y: 0 }, { x: 500, y: 0 }], [{ x: 510, y: 0 }, { x: 10, y: 0 }], 1000, 120);
    expect(out.map((p) => Math.round(p.x)).sort((a, b) => a - b)).toEqual([10, 510]);
  });

  it("new targets appear in place and missing ones disappear", () => {
    expect(tweenStep([], [{ x: 30, y: 40 }], 16, 120)).toEqual([{ x: 30, y: 40 }]);
    expect(tweenStep([{ x: 1, y: 1 }], [], 16, 120)).toEqual([]);
  });

  it("jumps instead of sliding across the room", () => {
    expect(tweenStep([{ x: 0, y: 0 }], [{ x: 400, y: 0 }], 16, 120)).toEqual([{ x: 400, y: 0 }]);
  });
});
