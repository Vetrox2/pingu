import { describe, expect, it } from "vitest";
import { poseFromHeading, toPlan } from "@shared/geometry.ts";
import { describeSpot, looErrorCm, suggestSpots } from "./calibrationSpots";

const layout = {
  outline: [{ x: 0, y: 0, w: 300, h: 400, rot: 0 }],
  furniture: [
    { kind: "bed", label: "Łóżko", x: 10, y: 10, w: 100, h: 200, rot: 0 },
    { kind: "desk", label: "Biurko", x: 180, y: 330, w: 110, h: 60, rot: 0 },
  ],
};
const radar = { x: 290, y: 395 }; // prawy dolny róg
const heading = 315; // patrzy w lewo-górę, na pokój

const inside = (p: { x: number; y: number }) => p.x > 0 && p.x < 300 && p.y > 0 && p.y < 400;
const onFurniture = (p: { x: number; y: number }) =>
  layout.furniture.some((f) => p.x > f.x && p.x < f.x + f.w && p.y > f.y && p.y < f.y + f.h);

describe("suggestSpots", () => {
  const spots = suggestSpots(layout, radar, heading, 5);

  it("proposes the requested number of spots inside the room and off the furniture", () => {
    expect(spots).toHaveLength(5);
    for (const s of spots) {
      expect(inside(s)).toBe(true);
      expect(onFurniture(s)).toBe(false);
    }
  });

  it("keeps every spot in front of the radar, within its field of view", () => {
    for (const s of spots) {
      const dir = { x: Math.sin((heading * Math.PI) / 180), y: -Math.cos((heading * Math.PI) / 180) };
      const v = { x: s.x - radar.x, y: s.y - radar.y };
      const d = Math.hypot(v.x, v.y);
      const cos = (v.x * dir.x + v.y * dir.y) / d;
      expect(cos).toBeGreaterThan(Math.cos((58 * Math.PI) / 180));
      expect(d).toBeGreaterThan(45);
    }
  });

  it("spreads spots across the room, starting close to the radar", () => {
    const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(d(spots[i], spots[j])).toBeGreaterThan(70);
    const dists = spots.map((s) => d(s, radar));
    expect(dists[0]).toBe(Math.min(...dists));
    expect(Math.max(...dists)).toBeGreaterThan(250);
  });
});

describe("describeSpot", () => {
  it("names the nearest furniture and the distance from the radar", () => {
    const text = describeSpot({ x: 130, y: 100 }, layout, radar);
    expect(text).toContain("Łóżko");
    expect(text).toMatch(/\d,\d m od radaru|\d m od radaru/);
  });
});

describe("looErrorCm", () => {
  it("is close to zero when the radar agrees with the plan everywhere", () => {
    const pose = poseFromHeading(290, 395, 315);
    const radarPts = [{ x: 0, y: 1000 }, { x: 800, y: 2500 }, { x: -900, y: 2000 }, { x: 300, y: 3500 }];
    const points = radarPts.map((r) => {
      const [x, y] = toPlan(pose, r.x, r.y);
      return { plan: { x, y }, radar: r };
    });
    expect(looErrorCm(pose, points)).toBeLessThan(1);
  });

  it("needs at least 3 points", () => {
    expect(looErrorCm(poseFromHeading(0, 0, 0), [])).toBeNull();
  });
});
