import { describe, expect, it } from "vitest";
import { hotspot, peakHours } from "./insight";

const layout = {
  outline: [{ x: 0, y: 0, w: 400, h: 400, rot: 0 }],
  furniture: [
    { kind: "desk", label: "Biurko", x: 0, y: 0, w: 120, h: 60, rot: 0 },
    { kind: "bed", label: "Łóżko", x: 250, y: 200, w: 140, h: 200, rot: 0 },
  ],
};

describe("hotspot", () => {
  it("names the furniture most activity happened next to, with its share", () => {
    const heat = {
      cell: 20,
      cells: [
        { cx: 3, cy: 1, n: 30 }, // przy biurku (60,20)
        { cx: 2, cy: 2, n: 10 }, // przy biurku
        { cx: 15, cy: 15, n: 10 }, // przy łóżku
      ],
    };
    expect(hotspot(layout, heat)).toEqual({ label: "Biurko", share: 0.8 });
  });

  it("returns null when nothing was recorded or nothing is near furniture", () => {
    expect(hotspot(layout, { cell: 20, cells: [] })).toBeNull();
    expect(hotspot({ ...layout, furniture: [] }, { cell: 20, cells: [{ cx: 1, cy: 1, n: 5 }] })).toBeNull();
  });
});

describe("peakHours", () => {
  it("finds the busiest 3-hour window", () => {
    expect(peakHours([{ h: 8, n: 2 }, { h: 18, n: 10 }, { h: 19, n: 12 }, { h: 20, n: 9 }, { h: 23, n: 1 }])).toBe("18–21");
  });

  it("wraps around midnight", () => {
    expect(peakHours([{ h: 23, n: 10 }, { h: 0, n: 10 }, { h: 1, n: 10 }, { h: 12, n: 3 }])).toBe("23–2");
  });

  it("returns null without data", () => {
    expect(peakHours([])).toBeNull();
  });
});
