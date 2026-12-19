import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePath, cardAt } from "../lod.js";
import { Space, clearBelow, bounds, arrange, newBoard } from "../canvas.js";
import { readGraph, filterGraph } from "../graph.js";

function board(n, projects) {
  const hosts = ["A", "B", "C"].map((id) => ({
    environmentId: id,
    environmentLabel: "Host " + id,
    connectionState: "connected",
  }));
  const rows = Array.from({ length: n }, (_, i) => ({
    id: String(i),
    title: "Thread " + i,
    environmentId: hosts[i % 3].environmentId,
    projectId: "p" + (i % 7),
    source: {},
    modelSelection: { model: "m" },
    updatedAt: new Date().toISOString(),
    latestRun: { status: "running" },
    // Same machine every third thread: subagent trees, plus cross-machine links.
    lineage: { parentThreadId: i > 3 && i % 4 ? String(i - 3) : null },
  }));
  const api = {
    store: { get: (a) => a },
    machines: { environmentsAtom: hosts },
    projects: {
      projectsAtom: Array.from({ length: 7 }, (_, i) => ({
        environmentId: hosts[i % 3].environmentId,
        id: "p" + i,
        title: "Project " + i,
      })),
    },
    threads: { visibleThreadShellsAtom: rows },
    status: () => "working",
  };
  const graph = readGraph(api);
  return arrange(filterGraph(graph, "live", ""), { ...newBoard(), projects }, graph.nodes);
}

test("every wire the layouts draw parses, with bounds around its points", () => {
  for (const projects of [false, true]) {
    const { paths } = board(120, projects);
    assert.ok(paths.length > 20);
    for (const p of paths) {
      const s = parsePath(p.d);
      assert.ok(s, "parses " + p.d);
      const nums = p.d.match(/-?\d+(\.\d+)?/g).map(Number);
      assert.ok(nums.every(Number.isFinite));
      assert.ok(s.l <= s.r && s.t <= s.b);
      // The first point is where the wire starts.
      assert.equal(s.ops[1], nums[0]);
      assert.equal(s.ops[2], nums[1]);
    }
  }
});

test("relative and shorthand commands resolve to absolute points", () => {
  const s = parsePath("M10 20 V40 q0 10 10 10 h7");
  // move, line to (10,40), quad (10,50)->(20,50), line to (27,50)
  assert.deepEqual(s.ops, [0, 10, 20, 1, 10, 40, 3, 10, 50, 20, 50, 1, 27, 50]);
  assert.deepEqual([s.l, s.t, s.r, s.b], [10, 20, 27, 50]);
  const c = parsePath("M0 0 C0 5 10 5 10 10");
  assert.deepEqual([c.l, c.t, c.r, c.b], [0, 0, 10, 10]);
  assert.equal(parsePath("M0 0 A5 5 0 0 1 10 10"), null, "arcs fall back");
  assert.equal(parsePath("M0 NaN L1 1"), null);
  assert.equal(parsePath(""), null);
});

test("the spatial index finds the same box as a scan of the list", () => {
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const box = () => ({
    x: Math.round(rnd() * 8000 - 2000),
    y: Math.round(rnd() * 8000 - 2000),
    w: Math.round(20 + rnd() * (rnd() < 0.05 ? 30000 : 600)),
    h: Math.round(20 + rnd() * 400),
  });
  for (let round = 0; round < 40; round++) {
    const list = Array.from({ length: 300 }, box);
    const space = new Space(list);
    for (let q = 0; q < 200; q++) {
      const a = box(),
        b = { ...a };
      clearBelow(a, list);
      clearBelow(b, space);
      assert.deepEqual(b, a);
    }
  }
});

test("bounds covers every box", () => {
  const items = [
    { x: 5, y: -3, w: 10, h: 4 },
    { x: -7, y: 2, w: 3, h: 30 },
  ];
  assert.deepEqual(bounds(items), { left: -7, top: -3, width: 22, height: 35 });
  assert.deepEqual(bounds([]), { left: 0, top: 0, width: 1, height: 1 });
});

test("cardAt finds the topmost card under a point", () => {
  const cards = [
    { id: "a", x: 0, y: 0, w: 100, h: 50 },
    { id: "b", x: 50, y: 10, w: 100, h: 50 },
  ];
  assert.equal(cardAt(cards, { x: 60, y: 20 }).id, "b");
  assert.equal(cardAt(cards, { x: 10, y: 5 }).id, "a");
  assert.equal(cardAt(cards, { x: 500, y: 5 }), null);
});

test("viewport queries deduplicate overlapping cells and keep stacking order", () => {
  const below = { x: -40, y: -40, w: 600, h: 600 };
  const backdrop = { x: -100000, y: -100000, w: 200000, h: 200000 };
  const above = { x: 510, y: 510, w: 20, h: 20 };
  const distant = { x: 3000, y: 2800, w: 100, h: 300 };
  const list = [below, backdrop, distant, above];
  const index = new Space(list);
  assert.deepEqual(index.query(below), [below, backdrop, above]);
  assert.deepEqual(index.query(backdrop), list);
  assert.deepEqual(index.query(distant), [backdrop, distant]);
});
