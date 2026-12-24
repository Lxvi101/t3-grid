import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arranged, box, center, decode, encode, flipped, inked, linear, outline, overlaps, rotated, scaled,
  Scene, shapes, shift, snapEdges, tone, turn,
} from "../ink.js";

const base = { size: 3.5, color: "#1d1d1d", stroke: "rough", fill: "none", opacity: 1 };
let order = 0;
const shape = (id, x, y, w, h, more) => ({ ...base, id, kind: "rect", order: ++order, x, y, w, h, ...more });
const pen = (id, points, more) =>
  inked({ ...base, id, kind: "pen", order: ++order, ...more }, points.map(([x, y]) => ({ x, y })));
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, a + " is not " + b);
const random = (() => {
  let seed = 7;
  return (max) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * max;
})();

test("ink saved by earlier versions reads and writes the same record", () => {
  const old = {
    id: "a", order: 4, kind: "pen", x: 10, y: 20, w: 30, h: 5, size: 3, color: "#ff965b",
    stroke: "rough", fill: "none", opacity: "0.5", points: [{ x: 10, y: 20 }, { x: 25.5, y: 25 }, { x: 40, y: 22 }],
  };
  const s = decode(old);
  assert.equal(s.opacity, 0.5);
  assert.deepEqual([s.x, s.y, s.w, s.h], [10, 20, 30, 5]);
  assert.deepEqual(encode(s), { ...old, opacity: 0.5 });
  assert.deepEqual(encode(shift(s, 5, -5)).points[1], { x: 30.5, y: 20 });
  // A wrong stored size can't hide the ink from the index.
  assert.equal(decode({ ...old, w: 0, h: NaN }).w, 30);
  // One bad point costs that point, not the stroke.
  assert.equal(decode({ ...old, points: [...old.points, { x: null, y: 1 }] }).pts.length, 3);
});
test("records that can't be read are left out", () => {
  const ok = { id: "a", order: 1, kind: "rect", x: 0, y: 0, w: 1, h: 1 };
  assert.ok(decode(ok));
  for (const bad of [
    null, {}, { ...ok, id: 4 }, { ...ok, order: "1" }, { ...ok, w: -1 }, { ...ok, x: null },
    { ...ok, kind: "retired" }, { ...ok, kind: "pen", points: [] }, { ...ok, kind: "arrow" },
    { ...ok, kind: "arrow", a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, bends: [{}] },
    { ...ok, kind: "text", text: "x" }, { ...ok, kind: "image" },
  ])
    assert.equal(decode(bad), null, JSON.stringify(bad));
});
test("the index finds exactly what a full scan finds, after any changes", () => {
  const scene = new Scene();
  const make = (i) => {
    const x = random(9000) - 3000, y = random(9000) - 3000, id = "s" + i;
    const kind = Math.floor(random(4));
    if (kind === 0) return pen(id, Array.from({ length: 1 + Math.floor(random(9)) }, () => [x + random(300), y + random(300)]));
    if (kind === 1) return shape(id, x, y, random(1500), random(400), { kind: "star", angle: random(6) });
    if (kind === 2)
      return { ...base, id, kind: "arrow", order: ++order, a: { x, y }, b: { x: x + random(900), y }, start: "s" + Math.floor(random(600)), end: null };
    return shape(id, x, y, i % 50 ? random(200) : 60000, random(200));
  };
  for (let round = 0; round < 12; round++) {
    scene.apply({
      set: Array.from({ length: 120 }, () => make(Math.floor(random(600)))),
      remove: Array.from({ length: 30 }, () => "s" + Math.floor(random(600))),
    });
    for (let i = 0; i < 25; i++) {
      const area = { x: random(9000) - 3500, y: random(9000) - 3500, w: random(i % 5 ? 900 : 30000), h: random(900) };
      const found = scene.query(area).map((s) => s.id);
      const all = [...scene.objects.values()]
        .filter((s) => overlaps(scene.entries.get(s.id).area, area))
        .sort((a, b) => a.order - b.order)
        .map((s) => s.id);
      assert.deepEqual(found, all);
      // And the index covers what each object really occupies.
      for (const s of scene.objects.values())
        if (overlaps(scene.box(s), area)) assert.ok(found.includes(s.id), s.kind + " is missing");
    }
  }
  assert.ok(scene.size > 300);
});
test("empty shapes are hit on their outline, filled ones anywhere", () => {
  const scene = new Scene();
  scene.apply({ set: [shape("under", 40, 40, 20, 20, { fill: "solid" }), shape("frame", 0, 0, 200, 200)] });
  assert.equal(scene.hit({ x: 50, y: 50 }, 4).id, "under");
  assert.equal(scene.hit({ x: 150, y: 150 }, 4), undefined);
  assert.equal(scene.hit({ x: 150, y: 150 }, 4, { hollow: () => true }).id, "frame");
  assert.equal(scene.hit({ x: 1, y: 100 }, 4).id, "frame");
  assert.equal(scene.hit({ x: 1, y: 100 }, 4, { skip: new Set(["frame"]) }), undefined);
  scene.apply({ set: [pen("dot", [[500, 500]]), pen("line", [[600, 500], [900, 500]])] });
  assert.equal(scene.hit({ x: 501, y: 501 }, 4).id, "dot");
  assert.equal(scene.hit({ x: 750, y: 503 }, 4).id, "line");
  // A selection box must reach the ink, not only the box around it.
  scene.apply({ set: [pen("corner", [[0, 1000], [300, 1000], [300, 1300]])] });
  assert.equal(scene.meets(scene.get("corner"), { x: 20, y: 1100, w: 100, h: 100 }), false);
  assert.equal(scene.meets(scene.get("corner"), { x: 250, y: 1100, w: 100, h: 100 }), true);
});
test("arrows follow what they are attached to and keep their place when it leaves", () => {
  const cards = new Map([["card", { id: "card", x: 0, y: 0, w: 100, h: 50 }]]);
  const scene = new Scene((id) => cards.get(id));
  const arrow = { ...base, id: "a", kind: "arrow", order: 1, a: { x: 5, y: 5 }, b: { x: 300, y: 25 }, start: "card", end: "box" };
  scene.apply({ set: [arrow, shape("box", 300, 0, 100, 50)] });
  near(scene.resolve(scene.get("a")).a.x, 106);
  near(scene.resolve(scene.get("a")).b.x, 294);
  assert.equal(scene.relink().changed, false);
  cards.set("card", { id: "card", x: 0, y: 400, w: 100, h: 50 });
  assert.equal(scene.relink().changed, true);
  const at = scene.resolve(scene.get("a")).a;
  assert.ok(at.y < 400 && at.y > 380);
  assert.ok(scene.query({ x: 0, y: 380, w: 200, h: 10 }).some((s) => s.id === "a"), "indexed where it is now");
  cards.clear();
  const { left } = scene.relink();
  assert.deepEqual(left.map((s) => s.a), [at]);
  assert.deepEqual(scene.resolve(scene.get("a")).a, at);
  assert.equal(scene.get("a").start, "card", "attaches again when the card is back");
  // A turned target: the end sits on its real edge.
  scene.apply({ set: [shape("box", 300, 0, 100, 50, { angle: Math.PI / 2 }), { ...arrow, start: null, a: { x: 0, y: 25 } }] });
  near(scene.resolve(scene.get("a")).b.x, 350 - 25 - 6);
});
test("turning, flipping and scaling round-trip", () => {
  const pivot = { x: 40, y: -10 };
  for (const s of [
    pen("p", [[0, 0], [30, 10], [60, 90]]),
    { ...base, id: "l", kind: "line", order: 1, a: { x: 1, y: 2 }, b: { x: 60, y: 9 }, bends: [{ x: 30, y: 30 }] },
    shape("r", 5, 5, 80, 20),
  ]) {
    const back = rotated(rotated(s, pivot, 0.7), pivot, -0.7);
    const twice = flipped(flipped(s, pivot, "x"), pivot, "x");
    const same = scaled(scaled(s, pivot, 2, 0.5), pivot, 0.5, 2);
    for (const o of [back, twice, same])
      if (linear(s)) { near(o.a.x, s.a.x); near(o.bends[0].y, s.bends[0].y); }
      else { near(o.x, s.x); near(o.y, s.y); near(o.w, s.w); near(o.h, s.h); }
  }
});
test("every shape fills its box", () => {
  for (const kind of shapes) {
    const points = outline({ kind, x: 10, y: 20, w: 100, h: 60 });
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    near(Math.min(...xs), 10); near(Math.max(...xs), 110);
    near(Math.min(...ys), 20, 0.2); near(Math.max(...ys), 80, 0.2);
  }
});
test("ink never takes the color of the board", () => {
  const level = (c) => {
    const rgb = c.startsWith("#") ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).map(Number);
    return (Math.max(...rgb) + Math.min(...rgb)) / 510;
  };
  for (const color of ["#1d1d1d", "#23232a", "#000000", "#101110"]) assert.ok(level(tone(color, false)) > 0.7, color);
  for (const color of ["#eeeeea", "#ffffff", "#f2f2f2"]) assert.ok(level(tone(color, true)) < 0.35, color);
  assert.equal(tone("#1d1d1d", true), "#1d1d1d");
  assert.equal(tone("#ff965b", false), "#ff965b");
});
test("alignment and spacing", () => {
  const snap = snapEdges({ x: 98, y: 50, w: 20, h: 20 }, [{ x: 100, y: 0, w: 20, h: 20 }], 6);
  assert.deepEqual([snap.dx, snap.dy, snap.guides[0]], [2, 0, 100]);
  const items = [0, 30, 200].map((x, i) => { const s = shape("i" + i, x, i * 5, 20, 20); return { members: [s], box: box(s, { x: x + 20, y: i * 5 + 20 }) }; });
  assert.deepEqual(arranged(items, "x", "spread").map((s) => s.x), [0, 100, 200]);
  assert.deepEqual(arranged(items, "y", "align", 0).map((s) => s.y), [0, 0, 0]);
  const c = center({ x: 0, y: 0, w: 10, h: 10 });
  near(turn({ x: 10, y: 5 }, c, Math.PI / 2).y, 10);
});
