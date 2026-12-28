import nodeAssert from "node:assert/strict";

const assert = (cond: unknown, msg?: string) => nodeAssert.ok(cond, msg);
const assertEquals = <T>(a: T, b: T) => nodeAssert.deepEqual(a, b);
const assertAlmostEquals = (a: number, b: number, eps: number) =>
  nodeAssert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (±${eps})`);
import { fitPose, inMask, poseFromCalibration, poseFromHeading, rectBounds, toPlan, withAnchors } from "./geometry.ts";

const close = (a: number, b: number, eps = 0.5) => assertAlmostEquals(a, b, eps);

Deno.test("radar facing up (heading 0): forward goes to -y on the plan", () => {
  const pose = poseFromHeading(100, 400, 0);
  const [px, py] = toPlan(pose, 0, 2000); // 2 m przed radarem
  close(px, 100);
  close(py, 200);
});

Deno.test("radar facing right (heading 90): forward goes to +x, radar right goes to +y", () => {
  const pose = poseFromHeading(0, 0, 90);
  const [fx, fy] = toPlan(pose, 0, 1000);
  close(fx, 100);
  close(fy, 0);
  const [rx, ry] = toPlan(pose, 500, 0);
  close(rx, 0);
  close(ry, 50);
});

Deno.test("mirrored pose flips radar x", () => {
  const pose = { ...poseFromHeading(0, 0, 0), mirrored: true };
  const [px] = toPlan(pose, 500, 1000);
  close(px, -50);
});

Deno.test("rectBounds handles 90 degree rotation around its origin", () => {
  const b = rectBounds({ x: 100, y: 100, w: 200, h: 50, rot: 90 });
  close(b.minX, 50);
  close(b.maxX, 100);
  close(b.minY, 100);
  close(b.maxY, 300);
});

Deno.test("inMask: inside, within margin, outside", () => {
  const outline = [{ x: 0, y: 0, w: 300, h: 400, rot: 0 }];
  assert(inMask(outline, 150, 200));
  assert(inMask(outline, -15, 200));      // w marginesie 20 cm
  assert(!inMask(outline, -30, 200));
  assert(!inMask(outline, 150, 450));
});

Deno.test("inMask: L-shaped room is a union of rectangles", () => {
  const outline = [
    { x: 0, y: 0, w: 300, h: 200, rot: 0 },
    { x: 0, y: 200, w: 150, h: 200, rot: 0 },
  ];
  assert(inMask(outline, 100, 300));
  assert(!inMask(outline, 250, 350));
});

Deno.test("inMask: empty outline accepts everything", () => {
  assert(inMask([], 9999, -9999));
});

function synth(truth: { tx: number; ty: number; theta: number; mirrored: boolean }, radarMm: [number, number][]) {
  return radarMm.map(([x, y]) => {
    const [px, py] = toPlan(truth, x, y);
    return { radar: { x, y }, plan: { x: px, y: py } };
  });
}

Deno.test("fitPose recovers a known pose from 3 points", () => {
  const truth = { tx: 20, ty: 380, theta: (40 * Math.PI) / 180, mirrored: false };
  const points = synth(truth, [[0, 1500], [-800, 2500], [900, 3000]]);
  const fit = fitPose(points, { x: 20, y: 380 }, 30);
  close(fit.pose.theta, truth.theta, 0.01);
  close(fit.pose.tx, 20, 1);
  close(fit.pose.ty, 380, 1);
  assertEquals(fit.pose.mirrored, false);
  assert(fit.rmsCm < 1);
  assertEquals(fit.residualsCm.length, 3);
});

Deno.test("fitPose detects a mirrored radar x axis", () => {
  const truth = { tx: 0, ty: 0, theta: (135 * Math.PI) / 180, mirrored: true };
  const points = synth(truth, [[-500, 1200], [700, 2200], [0, 3000]]);
  const fit = fitPose(points, { x: 0, y: 0 }, 135);
  assertEquals(fit.pose.mirrored, true);
  assert(fit.rmsCm < 1);
});

Deno.test("fitPose with noise reports a matching RMS error", () => {
  const truth = { tx: 50, ty: 50, theta: (100 * Math.PI) / 180, mirrored: false };
  const points = synth(truth, [[0, 1000], [-1000, 2000], [1000, 2500]]);
  points[0].plan.x += 10; // 10 cm błędu w jednym punkcie
  const fit = fitPose(points, { x: 50, y: 50 }, 100);
  assert(fit.rmsCm > 2 && fit.rmsCm < 10, `rms ${fit.rmsCm}`);
});

Deno.test("fitPose without points falls back to the declared heading", () => {
  const fit = fitPose([], { x: 10, y: 20 }, 90);
  close(fit.pose.theta, Math.PI / 2, 1e-6);
  close(fit.pose.tx, 10, 1e-6);
  assertEquals(fit.rmsCm, 0);
});

// Twoje prawdziwe punkty z kalibracji z 27.12 (radar mierzył obok tego, co stuknąłeś)
const REAL_POINTS = [
  { plan: { x: 214, y: 47 }, radar: { x: -43, y: 3871 } },
  { plan: { x: 148, y: 92 }, radar: { x: -189, y: 3742 } },
  { plan: { x: 234, y: 235 }, radar: { x: -385, y: 2103 } },
  { plan: { x: 143, y: 280 }, radar: { x: -483, y: 2198 } },
  { plan: { x: 216, y: 305 }, radar: { x: -380, y: 1157 } },
];

Deno.test("anchors pull radar readings at calibration points exactly onto the tapped spots", () => {
  const fit = fitPose(REAL_POINTS, { x: 214, y: 415 }, 345);
  assert(fit.rmsCm > 15, "sztywne dopasowanie zostawia błąd");
  const pose = withAnchors(fit.pose, REAL_POINTS);
  for (const p of REAL_POINTS) {
    const [px, py] = toPlan(pose, p.radar.x, p.radar.y);
    close(px, p.plan.x, 1);
    close(py, p.plan.y, 1);
  }
});

Deno.test("between anchors the correction blends smoothly", () => {
  const pts = [
    { plan: { x: 0, y: -200 }, radar: { x: 0, y: 2000 } },
    { plan: { x: 0, y: -100 }, radar: { x: 0, y: 1000 } },
  ];
  // radar na (0,0) patrzy w górę; przesuwamy kotwice: dalsza o 40 cm w prawo, bliższa bez zmian
  const pose = withAnchors(poseFromHeading(0, 0, 0), [
    { plan: { x: 40, y: -200 }, radar: pts[0].radar },
    { plan: { x: 0, y: -100 }, radar: pts[1].radar },
  ]);
  const [mx] = toPlan(pose, 0, 1500); // w połowie
  assert(mx > 5 && mx < 35, `poprawka w połowie powinna być pośrednia, jest ${mx}`);
});

Deno.test("pose without anchors behaves exactly as before", () => {
  const plain = poseFromHeading(100, 400, 30);
  const anchored = withAnchors(plain, []);
  assertEquals(toPlan(anchored, 500, 2000), toPlan(plain, 500, 2000));
});

Deno.test("poseFromCalibration rebuilds anchors from the stored row", () => {
  const fit = fitPose(REAL_POINTS, { x: 214, y: 415 }, 345);
  const pose = poseFromCalibration({
    tx_cm: fit.pose.tx, ty_cm: fit.pose.ty, theta_rad: fit.pose.theta, mirrored: fit.pose.mirrored, points: REAL_POINTS,
  });
  const [px, py] = toPlan(pose, REAL_POINTS[2].radar.x, REAL_POINTS[2].radar.y);
  close(px, 234, 1);
  close(py, 235, 1);
});
