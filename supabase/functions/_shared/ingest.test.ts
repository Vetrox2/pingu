import nodeAssert from "node:assert/strict";
import { hasPresence, parseBatch, processSamples, shouldExtendRecording } from "./ingest.ts";
import { poseFromHeading } from "./geometry.ts";

const ok = (c: unknown, m?: string) => nodeAssert.ok(c, m);
const eq = <T>(a: T, b: T) => nodeAssert.deepEqual(a, b);

const valid = {
  fw: "0.2.0", rssi: -60, uptime: 100,
  start: "2026-12-08T14:00:00.000Z", dt: 500,
  s: [[0, [[0, 1000, 5]]], [500, [[0, 1100, 5], [900, 2000, 0]]], [1000, []]],
};

Deno.test("parseBatch accepts a valid payload", () => {
  const r = parseBatch(valid);
  ok(r.ok);
  if (r.ok) {
    eq(r.batch.samples.length, 3);
    eq(r.batch.startMs, Date.parse(valid.start));
  }
});

Deno.test("parseBatch rejects bad payloads", () => {
  ok(!parseBatch({ ...valid, start: "wczoraj" }).ok);
  ok(!parseBatch({ ...valid, s: "x" }).ok);
  ok(!parseBatch({ ...valid, s: [[0, [[1, 2]]]] }).ok);              // cel bez prędkości
  ok(!parseBatch({ ...valid, s: [[0, [[1, 2, 3], [1, 2, 3], [1, 2, 3], [1, 2, 3]]]] }).ok); // > 3 cele
  ok(!parseBatch({ ...valid, s: new Array(200).fill([0, []]) }).ok); // za duża paczka
});

Deno.test("processSamples without calibration keeps raw targets with null plan coords", () => {
  const r = parseBatch(valid);
  if (!r.ok) throw new Error();
  const out = processSamples(r.batch, null);
  eq(out.samples[0], [0, [[0, 1000, 5, null, null]]]);
  eq(out.targetCount, 3);
  eq(out.maxTargets, 2);
});

Deno.test("processSamples converts to plan and drops ghosts outside the mask", () => {
  const r = parseBatch(valid);
  if (!r.ok) throw new Error();
  const plan = {
    outline: [{ x: 0, y: 0, w: 300, h: 300, rot: 0 }],
    pose: poseFromHeading(150, 300, 0), // radar na dolnej ścianie, patrzy w górę
  };
  const out = processSamples(r.batch, plan);
  // (0,1000) -> (150,200) w pokoju; (900,2000) -> (240,100) w pokoju; (0,1100) -> (150,190)
  eq(out.samples[0][1][0].slice(3), [150, 200]);
  eq(out.targetCount, 3);

  const ghost = parseBatch({ ...valid, s: [[0, [[0, 4000, 0]]]] }); // 4 m -> y = -100, za ścianą
  if (!ghost.ok) throw new Error();
  const g = processSamples(ghost.batch, plan);
  eq(g.samples[0][1].length, 0);
  eq(g.targetCount, 0);
});

Deno.test("hasPresence needs 3 consecutive samples with targets", () => {
  const s = (n: number) => [0, n ? [[0, 0, 0, 0, 0]] : []] as [number, number[][]];
  ok(!hasPresence([s(1), s(1), s(0), s(1), s(1)] as never));
  ok(hasPresence([s(0), s(1), s(1), s(1)] as never));
});

Deno.test("shouldExtendRecording joins batches closer than 30 s on the same plan", () => {
  const last = { plan_id: "a", ended_at: "2026-12-08T14:00:00.000Z" };
  ok(shouldExtendRecording(last, "a", Date.parse("2026-12-08T14:00:20.000Z")));
  ok(!shouldExtendRecording(last, "a", Date.parse("2026-12-08T14:00:31.000Z")));
  ok(!shouldExtendRecording(last, "b", Date.parse("2026-12-08T14:00:05.000Z")));
  ok(!shouldExtendRecording(null, "a", Date.parse("2026-12-08T14:00:05.000Z")));
});

Deno.test("presencePosition returns the newest target that has plan coordinates", async () => {
  const { presencePosition } = await import("./ingest.ts");
  const samples = [
    [0, [[1, 2, 0, 100, 200]]],
    [500, [[1, 2, 0, 110, 210], [5, 5, 0, 300, 300]]],
    [1000, []],
  ];
  eq(presencePosition(samples as never), { x: 110, y: 210 });
  eq(presencePosition([[0, [[1, 2, 0, null, null]]]] as never), null);
});
