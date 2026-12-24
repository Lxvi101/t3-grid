// Drawing objects: how they are stored, indexed, hit tested and painted.
// drawing.js owns the pointer, the tools and the toolbar.
import { getStroke } from "./freehand.js";
import rough from "./rough.js";

export const linear = (s) => s.kind === "arrow" || s.kind === "line";
// Shapes with an outline, a fill and a label. Unit coordinates, clockwise.
const turned = (n, ratio = 1) => {
  const points = Array.from({ length: n }, (_, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2,
      r = i % 2 ? ratio : 1;
    return [r * Math.cos(angle), r * Math.sin(angle)];
  });
  const range = (axis) => {
    const list = points.map((p) => p[axis]);
    return [Math.min(...list), Math.max(...list)];
  };
  const [x0, x1] = range(0),
    [y0, y1] = range(1);
  return points.map(([x, y]) => [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)]);
};
const RECT = [[0, 0], [1, 0], [1, 1], [0, 1]];
const UNITS = {
  rect: RECT,
  note: RECT,
  diamond: turned(4),
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  hexagon: turned(6),
  star: turned(10, 0.46),
  ellipse: Array.from({ length: 48 }, (_, i) => {
    const angle = (2 * Math.PI * i) / 48;
    return [(1 + Math.cos(angle)) / 2, (1 + Math.sin(angle)) / 2];
  }),
};
export const shapes = Object.keys(UNITS);
export const isShape = (s) => s.kind in UNITS;
export const HEADS = ["none", "arrow", "triangle", "dot", "diamond", "bar", "square", "inverted"];

export const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const center = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
export const box = (a, b) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});
export const inside = (b, p, g = 0) =>
  p.x >= b.x - g && p.y >= b.y - g && p.x <= b.x + b.w + g && p.y <= b.y + b.h + g;
export const overlaps = (a, b) =>
  a.x <= b.x + b.w && a.y <= b.y + b.h && a.x + a.w >= b.x && a.y + a.h >= b.y;
export function turn(p, c, angle) {
  if (!angle) return p;
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    dx = p.x - c.x,
    dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}
function toSegment(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
export function around(points) {
  let x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity;
  for (const p of points) {
    x = Math.min(x, p.x);
    y = Math.min(y, p.y);
    r = Math.max(r, p.x);
    b = Math.max(b, p.y);
  }
  return { x, y, w: r - x, h: b - y };
}
export function union(boxes) {
  return around(boxes.flatMap((b) => [b, { x: b.x + b.w, y: b.y + b.h }]));
}
export function crosses(a, b, r) {
  let lo = 0,
    hi = 1;
  for (const [p, d, min, max] of [
    [a.x, b.x - a.x, r.x, r.x + r.w],
    [a.y, b.y - a.y, r.y, r.y + r.h],
  ]) {
    if (!d) {
      if (p < min || p > max) return false;
      continue;
    }
    const s = (min - p) / d,
      t = (max - p) / d;
    lo = Math.max(lo, Math.min(s, t));
    hi = Math.min(hi, Math.max(s, t));
    if (lo > hi) return false;
  }
  return true;
}

// Records. Ink is stored as absolute {x, y} points. In memory it is a list of
// [x, y] pairs measured from the object's corner, so moving a stroke keeps
// its points, and with them its finished outline.
const number = Number.isFinite;
const isPoint = (p) => number(p?.x) && number(p?.y);
export function inked(s, points) {
  const b = around(points);
  return { ...s, ...b, pts: points.map((p) => [p.x - b.x, p.y - b.y]) };
}
// Unsupported records return null. They stay untouched in the database.
export function decode(raw) {
  if (!raw || typeof raw.id !== "string" || !number(raw.order)) return null;
  const opacity = Number(raw.opacity ?? 1),
    size = Number(raw.size);
  const s = {
    ...raw,
    opacity: number(opacity) ? Math.max(0, Math.min(1, opacity)) : 1,
    size: size > 0 ? size : 3,
  };
  if (linear(s))
    return isPoint(s.a) && isPoint(s.b) && (s.bends == null || (Array.isArray(s.bends) && s.bends.every(isPoint)))
      ? s
      : null;
  if (s.kind === "pen") {
    const points = Array.isArray(s.points) ? s.points.filter(isPoint) : [];
    if (!points.length) return null;
    delete s.points;
    return inked(s, points);
  }
  if (!isPoint(s) || !number(s.w) || !number(s.h) || s.w < 0 || s.h < 0) return null;
  if (s.kind === "text") return typeof s.text === "string" && s.font > 0 ? s : null;
  if (s.kind === "image") return typeof s.src === "string" ? s : null;
  return isShape(s) ? s : null;
}
const cents = (v) => Math.round(v * 100) / 100;
export function encode(s) {
  if (s.kind !== "pen") return s;
  const { pts, ...rest } = s;
  return { ...rest, points: pts.map(([x, y]) => ({ x: cents(x + s.x), y: cents(y + s.y) })) };
}

// The corners of a box, shape or card, in board coordinates.
export function outline(s) {
  const unit = UNITS[s.kind] || RECT,
    c = center(s);
  return unit.map(([u, v]) => turn({ x: s.x + u * s.w, y: s.y + v * s.h }, c, s.angle));
}
function within(points, p) {
  let odd = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      odd = !odd;
  }
  return odd;
}
// Where a connector meets its target: the edge toward `to`, with a small gap.
function port(target, to) {
  const c = center(target),
    dx = to.x - c.x,
    dy = to.y - c.y,
    far = Math.hypot(dx, dy);
  if (!far) return c;
  const points = outline(target);
  let best = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length],
      ex = b.x - a.x,
      ey = b.y - a.y,
      cross = dx * ey - dy * ex;
    if (!cross) continue;
    const t = ((a.x - c.x) * ey - (a.y - c.y) * ex) / cross,
      u = ((a.x - c.x) * dy - (a.y - c.y) * dx) / cross;
    if (t > best && u >= -1e-9 && u <= 1 + 1e-9) best = t;
  }
  const k = best + 6 / far;
  return { x: c.x + dx * k, y: c.y + dy * k };
}

// One route for rendering, bend handles, hit testing and export.
const xy = (p) => p.x + " " + p.y;
const routes = new WeakMap();
export function route(s, horizontal = Math.abs(s.a.x - s.b.x) >= Math.abs(s.a.y - s.b.y)) {
  const cached = routes.get(s);
  if (cached) return cached;
  const { a, b } = s;
  const samples = [a],
    inserts = [];
  let d = "M" + xy(a);
  function line(p) {
    d += " L" + xy(p);
    samples.push(p);
  }
  function cubic(c1, c2, end) {
    const start = samples.at(-1);
    d += " C" + xy(c1) + " " + xy(c2) + " " + xy(end);
    const steps =
      2 *
      Math.min(
        64,
        Math.max(6, Math.ceil((length(start, c1) + length(c1, c2) + length(c2, end)) / 40)),
      );
    for (let i = 1; i <= steps; i++) {
      const t = i / steps,
        middle = mix(c1, c2, t);
      samples.push(mix(mix(mix(start, c1, t), middle, t), mix(middle, mix(c2, end, t), t), t));
    }
    return samples[samples.length - 1 - steps / 2];
  }
  if (s.route === "elbow") {
    const m = mix(a, b, 0.5);
    const u = horizontal ? { x: m.x, y: a.y } : { x: a.x, y: m.y };
    const v = horizontal ? { x: m.x, y: b.y } : { x: b.x, y: m.y };
    const radius = Math.min(18, length(a, u) * 0.8, length(u, v) / 2);
    if (radius > 0) {
      for (const [prev, corner, next] of [
        [a, u, v],
        [u, v, b],
      ]) {
        const p = mix(corner, prev, radius / length(prev, corner)),
          q = mix(corner, next, radius / length(next, corner));
        line(p);
        cubic(mix(p, corner, 0.5523), mix(q, corner, 0.5523), q);
      }
    }
    line(b);
  } else {
    const points = [a, ...(s.bends || []), b];
    // Limit tangents on short segments so tight bends don't loop back.
    const tangent = (i, sign) => {
      const p = points[i],
        prev = points[i - 1] || p,
        next = points[i + 1] || p;
      const span = Math.min(
        length(p, points[i + sign]),
        length(p, points[i - sign] || points[i + sign]),
      );
      const k = (sign * span) / (3 * (length(prev, next) || 1));
      return { x: p.x + (next.x - prev.x) * k, y: p.y + (next.y - prev.y) * k };
    };
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1],
        q = points[i];
      if (s.route === "round" && points.length > 2)
        inserts.push(cubic(tangent(i - 1, 1), tangent(i, -1), q));
      else {
        line(q);
        inserts.push(mix(p, q, 0.5));
      }
    }
  }
  const result = { d, samples, inserts };
  routes.set(s, result);
  return result;
}
export function middle(s) {
  const points = route(s).samples;
  let total = 0;
  for (let i = 1; i < points.length; i++) total += length(points[i - 1], points[i]);
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const step = length(points[i - 1], points[i]);
    if (step >= left) return mix(points[i - 1], points[i], step ? left / step : 0);
    left -= step;
  }
  return points[0];
}

// Every object on the board, with an index by area. All changes go through
// apply(), so what is indexed is always what is stored.
const CELL = 512;
export class Scene {
  // `outer` finds what isn't a drawing, such as a thread card, by id.
  constructor(outer = () => null) {
    this.outer = outer;
    this.objects = new Map();
    this.entries = new Map();
    this.cells = new Map();
    this.links = new Map();
    this.sorted = null;
    this.resolved = new WeakMap();
  }
  get size() {
    return this.objects.size;
  }
  get(id) {
    return this.objects.get(id);
  }
  has(id) {
    return this.objects.has(id);
  }
  // Bottom to top.
  list() {
    this.sorted ??= [...this.objects.values()].sort((a, b) => a.order - b.order);
    return this.sorted;
  }
  target(id) {
    return id ? this.outer(id) || this.objects.get(id) : null;
  }
  // A connector with its ends on the objects they are attached to.
  resolve(s) {
    if (!linear(s)) return s;
    const start = this.target(s.start),
      end = this.target(s.end);
    const elbow = s.route === "elbow",
      bends = elbow ? null : s.bends;
    const from = start ? center(start) : s.a,
      to = end ? center(end) : s.b;
    const horizontal = Math.abs(from.x - to.x) >= Math.abs(from.y - to.y);
    const attach = (target, p, q) =>
      target ? port(target, elbow ? (horizontal ? { x: q.x, y: p.y } : { x: p.x, y: q.y }) : q) : p;
    const a = attach(start, from, bends?.[0] || to),
      b = attach(end, to, bends?.at(-1) || from);
    const old = this.resolved.get(s);
    if (old && old.a.x === a.x && old.a.y === a.y && old.b.x === b.x && old.b.y === b.y) return old;
    const value = { ...s, a, b };
    Object.assign(value, around(route(value, horizontal).samples));
    this.resolved.set(s, value);
    return value;
  }
  // The visible extent of an object, without its stroke width.
  box(s) {
    if (linear(s)) {
      const { x, y, w, h } = this.resolve(s);
      return { x, y, w, h };
    }
    if (s.angle && s.kind !== "pen") return around(outline(RECT_OF(s)));
    return { x: s.x, y: s.y, w: s.w, h: s.h };
  }
  extent(list) {
    return list.length ? union(list.map((s) => this.box(s))) : null;
  }
  unlink(s) {
    if (linear(s)) for (const id of [s.start, s.end]) this.links.get(id)?.delete(s.id);
  }
  apply({ set = [], remove = [] }) {
    const changed = new Set(remove);
    for (const id of remove) {
      const s = this.objects.get(id);
      if (!s) continue;
      this.unlink(s);
      this.objects.delete(id);
    }
    for (const s of set) {
      const old = this.objects.get(s.id);
      if (old) this.unlink(old);
      this.objects.set(s.id, s);
      changed.add(s.id);
      if (linear(s))
        for (const id of [s.start, s.end])
          if (id) {
            if (!this.links.has(id)) this.links.set(id, new Set());
            this.links.get(id).add(s.id);
          }
    }
    this.sorted = null;
    for (const id of [...changed]) for (const link of this.links.get(id) || []) changed.add(link);
    for (const id of changed) this.index(id);
  }
  // Cards moved or left: connectors attached to them have a new route. An
  // arrow whose card left keeps the place it had, and is returned in `left`
  // so that place can be saved. It attaches again when the card is back.
  relink() {
    const left = [];
    let changed = false;
    for (const [id, links] of this.links) {
      const card = this.outer(id);
      if (!card && this.objects.has(id)) continue;
      for (const link of links) {
        const s = this.objects.get(link),
          last = this.entries.get(link)?.live;
        if (!s || last === this.resolve(s)) continue;
        if (!card && last && (last.a !== s.a || last.b !== s.b)) {
          const kept = { ...s, a: last.a, b: last.b };
          this.objects.set(link, kept);
          this.sorted = null;
          left.push(kept);
        }
        this.index(link);
        changed = true;
      }
    }
    return { changed, left };
  }
  index(id) {
    const old = this.entries.get(id);
    if (old) {
      for (const cell of old.cells) {
        const list = this.cells.get(cell);
        list.delete(old);
        if (!list.size) this.cells.delete(cell);
      }
      this.entries.delete(id);
    }
    const s = this.objects.get(id);
    if (!s) return;
    const b = this.box(s),
      pad = s.size * (s.highlight ? 4 : 1) + (linear(s) ? 26 + (s.text ? s.text.length * 14 : 0) : 6);
    const entry = {
      s,
      live: linear(s) ? this.resolve(s) : s,
      area: { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad },
    };
    entry.cells = keys(entry.area) || ["all"];
    for (const cell of entry.cells) {
      if (!this.cells.has(cell)) this.cells.set(cell, new Set());
      this.cells.get(cell).add(entry);
    }
    this.entries.set(id, entry);
  }
  // Objects whose painted area meets `area`, bottom to top.
  query(area) {
    const cells = keys(area);
    if (!cells || this.size < 200 || cells.length > this.size)
      return this.list().filter((s) => overlaps(this.entries.get(s.id).area, area));
    const found = new Set();
    for (const cell of [...cells, "all"])
      for (const entry of this.cells.get(cell) || [])
        if (overlaps(entry.area, area)) found.add(entry.s);
    return [...found].sort((a, b) => a.order - b.order);
  }
  // Is the point on the object's ink, fill or text?
  touches(s, p, r) {
    if (linear(s)) {
      const live = this.resolve(s),
        { samples } = route(live);
      if (s.text) {
        const m = middle(live),
          half = labelSize(s) * 0.32 * Math.max(...s.text.split("\n").map((t) => t.length)) + 4;
        if (Math.abs(p.x - m.x) < half && Math.abs(p.y - m.y) < labelSize(s) * 0.7) return true;
      }
      return samples.some((q, i) => i && toSegment(p, samples[i - 1], q) < r + s.size);
    }
    if (s.kind === "pen") {
      const q = { x: p.x - s.x, y: p.y - s.y },
        reach = r + inkWidth(s) / 2;
      return s.pts.some(([x, y], i) => {
        const [u, v] = s.pts[i - 1] || s.pts[i];
        return toSegment(q, { x: u, y: v }, { x, y }) < reach;
      });
    }
    const points = outline(s);
    // An empty shape is its outline: what is drawn inside it stays reachable.
    if ((!isShape(s) || s.kind === "note" || (s.fill && s.fill !== "none")) && within(points, p))
      return true;
    if (s.text && isShape(s)) {
      const c = center(s);
      if (Math.abs(p.x - c.x) < s.w * 0.3 && Math.abs(p.y - c.y) < Math.min(s.h / 2, labelSize(s)))
        return true;
    }
    return points.some((q, i) => toSegment(p, q, points[(i + 1) % points.length]) < r + s.size / 2);
  }
  contains(s, p) {
    return !linear(s) && s.kind !== "pen" && within(outline(s), p);
  }
  near(p, r) {
    return this.query({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });
  }
  // The topmost object at a point. `hollow` also accepts the inside of an
  // empty shape when nothing else is there.
  hit(p, r, { hollow = () => false, skip } = {}) {
    const near = this.near(p, r).filter((s) => !skip?.has(s.id));
    return (
      near.findLast((s) => this.touches(s, p, r)) ??
      near.findLast((s) => hollow(s) && this.contains(s, p))
    );
  }
  // Does a selection box touch the object itself, not only its corners?
  meets(s, area) {
    const b = this.box(s);
    if (!overlaps(b, area)) return false;
    if (area.x <= b.x && area.y <= b.y && area.x + area.w >= b.x + b.w && area.y + area.h >= b.y + b.h)
      return true;
    const pad = s.size / 2,
      r = { x: area.x - pad, y: area.y - pad, w: area.w + 2 * pad, h: area.h + 2 * pad };
    if (s.kind === "pen")
      return s.pts.some(([x, y], i) => {
        const [u, v] = s.pts[i - 1] || s.pts[i];
        return crosses({ x: u + s.x, y: v + s.y }, { x: x + s.x, y: y + s.y }, r);
      });
    const points = linear(s) ? route(this.resolve(s)).samples : outline(s);
    const edges = points.some((q, i) =>
      linear(s) ? i && crosses(points[i - 1], q, r) : crosses(q, points[(i + 1) % points.length], r),
    );
    return edges || (!linear(s) && within(points, { x: area.x, y: area.y }));
  }
}
const RECT_OF = (s) => ({ x: s.x, y: s.y, w: s.w, h: s.h, angle: s.angle });
function keys({ x, y, w, h }) {
  const x0 = Math.floor(x / CELL),
    x1 = Math.floor((x + w) / CELL),
    y0 = Math.floor(y / CELL),
    y1 = Math.floor((y + h) / CELL);
  if (!((x1 - x0 + 1) * (y1 - y0 + 1) <= 1024)) return null;
  const list = [];
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) list.push(i + ":" + j);
  return list;
}

// Moves, scales and turns.
export function shift(s, dx, dy) {
  const by = (p) => ({ x: p.x + dx, y: p.y + dy });
  const next = { ...s, x: (s.x ?? 0) + dx, y: (s.y ?? 0) + dy };
  // A moved object looks the same, so it keeps its finished paths.
  for (const cache of [figures, layouts]) if (cache.has(s)) cache.set(next, cache.get(s));
  if (linear(s)) {
    next.a = by(s.a);
    next.b = by(s.b);
    if (s.bends) next.bends = s.bends.map(by);
  }
  return next;
}
const absolute = (s) => s.pts.map(([x, y]) => ({ x: x + s.x, y: y + s.y }));
function mapped(s, map) {
  if (s.kind === "pen") return inked(s, absolute(s).map(map));
  return { ...s, a: map(s.a), b: map(s.b), ...(s.bends ? { bends: s.bends.map(map) } : {}) };
}
export function rotated(s, pivot, angle) {
  if (linear(s) || s.kind === "pen") return mapped(s, (p) => turn(p, pivot, angle));
  const c = turn(center(s), pivot, angle);
  return { ...s, x: c.x - s.w / 2, y: c.y - s.h / 2, angle: (s.angle || 0) + angle };
}
export function flipped(s, pivot, axis) {
  const map = (p) =>
    axis === "x" ? { x: 2 * pivot.x - p.x, y: p.y } : { x: p.x, y: 2 * pivot.y - p.y };
  if (linear(s) || s.kind === "pen") return mapped(s, map);
  const c = map(center(s)),
    next = { ...s, x: c.x - s.w / 2, y: c.y - s.h / 2, angle: -(s.angle || 0) };
  if (s.kind === "image") next[axis === "x" ? "flipX" : "flipY"] = !s[axis === "x" ? "flipX" : "flipY"];
  if (axis === "y" && (s.kind === "triangle" || s.kind === "star")) next.angle += Math.PI;
  return next;
}
export function scaled(s, anchor, kx, ky) {
  const map = (p) => ({ x: anchor.x + (p.x - anchor.x) * kx, y: anchor.y + (p.y - anchor.y) * ky });
  if (linear(s) || s.kind === "pen") return mapped(s, map);
  const next = { ...s, ...map(s), w: s.w * kx, h: s.h * ky };
  if (s.kind === "text") next.font = s.font * Math.min(kx, ky);
  return next;
}

// Text.
export const FAMILIES = {
  draw: '"Shantell Sans", system-ui, sans-serif',
  sans: "system-ui, sans-serif",
  serif: "Georgia, serif",
  mono: "ui-monospace, monospace",
};
const LINE = 1.3;
export const lineHeight = LINE;
export const fontOf = (size) => (size <= 2.6 ? 18 : size <= 4.2 ? 24 : size <= 6 ? 32 : 44);
export const labelSize = (s) =>
  s.kind === "text" ? s.font : fontOf(s.size) * (linear(s) ? 0.78 : 1);
export const familyOf = (s) => s.family || (s.kind === "text" ? "sans" : "draw");
export const weightOf = (s) => (familyOf(s) === "draw" ? 500 : 400);
export const alignOf = (s) => s.align || (s.kind === "text" ? "left" : "center");
const fontString = (s) => `${weightOf(s)} ${labelSize(s)}px ${FAMILIES[familyOf(s)]}`;
let meter,
  layouts = new WeakMap();
// Text measured before a font has loaded is wrong once it has.
export const remeasure = () => (layouts = new WeakMap());
export function layout(s) {
  let value = layouts.get(s);
  if (!value) layouts.set(s, (value = measured(s)));
  return value;
}
function measured(s) {
  const width = s.kind === "text" ? (s.wrap ? s.w : Infinity) : labelWidth(s);
  meter ??= document.createElement("canvas").getContext("2d");
  meter.font = fontString(s);
  const measure = (t) => meter.measureText(t).width,
    lines = [];
  for (const part of (s.text || "").split("\n")) {
    let row = "";
    if (width === Infinity || measure(part) <= width) {
      lines.push(part);
      continue;
    }
    for (const word of part.match(/\S+|\s+/gu) || []) {
      if (row && word.trim() && measure(row + word) > width) {
        lines.push(row.trimEnd());
        row = "";
      }
      if (measure(word) <= width) row += word;
      else
        for (const letter of word) {
          if (row && measure(row + letter) > width) {
            lines.push(row);
            row = "";
          }
          row += letter;
        }
    }
    lines.push(row);
  }
  const font = labelSize(s);
  return {
    lines,
    w: Math.max(font * 0.6, ...lines.map((t) => measure(t) + 2)),
    h: lines.length * font * LINE,
  };
}
export const labelWidth = (s) =>
  linear(s) ? 260 : Math.max(24, s.w * (s.kind === "rect" || s.kind === "note" ? 0.9 : 0.66));
export function fitted(s) {
  const { w, h } = layout(s);
  return { ...s, w: s.wrap ? s.w : w, h };
}

// Colors. Near-black ink turns light on a dark board and the other way
// around, so a stroke never disappears into the background.
const ON_DARK = {
  "#4263eb": "#6b87ff",
  "#ae3ec9": "#cd6ae4",
  "#099268": "#1fb387",
  "#e03131": "#f45b5b",
  "#e86815": "#f27a32",
};
const tones = new Map();
export function tone(color, light) {
  const key = (light ? "l" : "d") + color;
  let result = tones.get(key);
  if (result) return result;
  result = (!light && ON_DARK[color]) || color;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (m) {
    const [r, g, b] = m.slice(1).map((v) => parseInt(v, 16)),
      hi = Math.max(r, g, b),
      lo = Math.min(r, g, b),
      level = (hi + lo) / 510;
    if (hi - lo < 28 && (light ? level > 0.72 : level < 0.42)) {
      const v = Math.round(255 * Math.max(0.1, Math.min(0.95, 1.06 - level)));
      result = `rgb(${v}, ${v}, ${v})`;
    }
  }
  tones.set(key, result);
  return result;
}
const PAPER = { light: "#ffffff", dark: "#1b1c1b" };
// A sticky note is a pastel of its color on every board, black being yellow.
function noteColor(color) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)?.slice(1).map((v) => parseInt(v, 16));
  if (!m || Math.max(...m) - Math.min(...m) < 8) return "#ffeda0";
  return `rgb(${m.map((v) => Math.round(255 - (255 - v) * 0.4)).join(", ")})`;
}

// Paths are kept with the points or the object they came from.
const outlines = new WeakMap(),
  trails = new WeakMap(),
  figures = new WeakMap();
export const inkWidth = (s) => s.size * (s.highlight ? 6 : 1);
function dot(path, x, y, r) {
  path.moveTo(x + r, y);
  path.arc(x, y, r, 0, 2 * Math.PI);
}
// Ink with the slight swell of a real pen, as in Slay.
function inkPath(pts, size) {
  let sizes = outlines.get(pts);
  if (!sizes) outlines.set(pts, (sizes = new Map()));
  let path = sizes.get(size);
  if (path) return path;
  sizes.set(size, (path = new Path2D()));
  const [[x, y]] = pts;
  // A tap is a dot, a little bolder than the line so it reads as one.
  if (pts.every(([u, v]) => Math.hypot(u - x, v - y) < size / 3)) {
    dot(path, x, y, size * 0.72);
    return path;
  }
  const edge = getStroke(pts, {
    size,
    thinning: 0.35,
    smoothing: 0.6,
    streamline: 0.35,
    last: true,
  });
  if (edge.length < 3) {
    dot(path, x, y, size * 0.72);
    return path;
  }
  const between = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  path.moveTo(...between(edge.at(-1), edge[0]));
  edge.forEach((p, i) => path.quadraticCurveTo(...p, ...between(p, edge[(i + 1) % edge.length])));
  path.closePath();
  return path;
}
// The pen's center line, for dashed, dotted, clean and highlighter strokes.
function trailPath(pts) {
  let path = trails.get(pts);
  if (path) return path;
  trails.set(pts, (path = new Path2D()));
  path.moveTo(...pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1],
      [c, d] = pts[i];
    path.quadraticCurveTo(a, b, (a + c) / 2, (b + d) / 2);
  }
  path.lineTo(...pts.at(-1));
  return path;
}
// A continuous contour keeps the pen down through the corners. The second,
// lighter pass varies in position but stays the same during a drag.
function contour(s, pass) {
  const { w, h } = s,
    small = Math.min(w, h);
  let seed = ((s.seed || 1) + pass * 1831565813) >>> 0;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const sketch = s.stroke === "rough";
  const wobble = sketch ? Math.min(3.2, 0.9 + small * 0.012, small * 0.07) : 0;
  const point = ([u, v]) => ({ x: u * w + wobble * noise(), y: v * h + wobble * noise() });
  if (s.kind === "ellipse") {
    // Four curves per turn with slightly uneven radii.
    const [a, b, c, d] = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]].map(point),
      k = 0.276142;
    const curve = (p, q, dx, dy, ex, ey) => {
      const f = 1 + noise() * (sketch ? 0.065 : 0),
        g = 1 + noise() * (sketch ? 0.065 : 0);
      return ` C${p.x + dx * f} ${p.y + dy * f} ${q.x + ex * g} ${q.y + ey * g} ${xy(q)}`;
    };
    return (
      "M" + xy(a) +
      curve(a, b, w * k, 0, 0, -h * k) +
      curve(b, c, 0, h * k, w * k, 0) +
      curve(c, d, -w * k, 0, 0, h * k) +
      curve(d, a, 0, -h * k, -w * k, 0) + " Z"
    );
  }
  const r = s.kind === "rect" && s.corners === "round" ? Math.min(w / 4, h / 4, 24) : 0;
  const corners = UNITS[s.kind].map(point),
    n = corners.length;
  const toward = (a, b) => mix(a, b, Math.min(0.45, r / (length(a, b) || 1)));
  const start = toward(corners[0], corners[1]);
  let d = "M" + xy(start),
    prev = start;
  for (let i = 1; i <= n; i++) {
    const corner = corners[i % n],
      end = toward(corner, corners[i - 1]),
      next = i === n ? start : toward(corner, corners[(i + 1) % n]),
      span = length(prev, end);
    // Each side drifts a little off its straight line.
    const drift = Math.min(wobble * 1.6, span * 0.035),
      nx = -(end.y - prev.y) / (span || 1),
      ny = (end.x - prev.x) / (span || 1);
    const bow = (t) => {
      const m = mix(prev, end, t),
        off = drift * noise();
      return { x: m.x + nx * off, y: m.y + ny * off };
    };
    d += " C" + xy(bow(0.32)) + " " + xy(bow(0.68)) + " " + xy(end);
    if (r)
      d += " C" + xy(mix(end, corner, 0.5523)) + " " + xy(mix(next, corner, 0.5523)) + " " + xy(next);
    prev = next;
  }
  return d + " Z";
}
let generator;
function figure(s) {
  let value = figures.get(s);
  if (value) return value;
  const d = contour(s, 0);
  value = { edge: new Path2D(d) };
  if (s.stroke === "rough") value.second = new Path2D(contour(s, 1));
  if ((s.fill === "hachure" || s.fill === "cross-hatch") && s.w > 0 && s.h > 0) {
    generator ??= rough.generator();
    value.hatch = generator
      .toPaths(
        generator.path(d, {
          seed: s.seed || 1,
          roughness: s.stroke === "rough" ? 0.85 : 0,
          stroke: "none",
          fill: "#000",
          fillStyle: s.fill,
          hachureGap: 7,
        }),
      )
      .map((p) => new Path2D(p.d));
  }
  figures.set(s, value);
  return value;
}
function head(c, type, at, angle, size, limit) {
  if (type === "none") return;
  const a = Math.min(limit, 9 + size * 1.8),
    b = a * 0.54;
  c.save();
  c.translate(at.x, at.y);
  c.rotate(angle);
  c.beginPath();
  if (type === "dot") c.arc(-b, 0, b, 0, Math.PI * 2);
  else if (type === "square") c.rect(-2 * b, -b, 2 * b, 2 * b);
  else if (type === "bar") {
    c.moveTo(0, -b);
    c.lineTo(0, b);
  } else if (type === "diamond") {
    c.moveTo(0, 0);
    c.lineTo(-a * 0.7, -b);
    c.lineTo(-a * 1.4, 0);
    c.lineTo(-a * 0.7, b);
    c.closePath();
  } else if (type === "inverted") {
    c.moveTo(0, -b);
    c.lineTo(-a, 0);
    c.lineTo(0, b);
  } else {
    c.moveTo(-a, -b);
    c.lineTo(0, 0);
    c.lineTo(-a, b);
    if (type === "triangle") c.closePath();
  }
  if (!["bar", "arrow", "inverted"].includes(type)) c.fill();
  c.stroke();
  c.restore();
}

// Paints objects on a canvas whose units are the board's. `redraw` is called
// when a picture has loaded.
export class Painter {
  constructor(scene, redraw = () => {}) {
    this.scene = scene;
    this.redraw = redraw;
    this.pictures = new Map();
    this.broken = new Set();
  }
  picture(s) {
    let img = this.pictures.get(s.id);
    if (!img || img.source !== s.src) {
      img = new Image();
      img.source = s.src;
      img.onload = () => this.redraw();
      img.src = s.src;
      this.pictures.set(s.id, img);
    }
    return img;
  }
  // `look`: { z, light, faded, hidden }. Faded objects are being erased, and
  // the hidden one has its text in an editor. A bad object never stops the
  // ones after it from being painted.
  paint(c, list, look) {
    const { z, faded, hidden } = look;
    let run = null;
    const flush = () => {
      if (!run) return;
      c.stroke();
      c.restore();
      run = null;
    };
    for (const s of list) {
      const alpha = s.opacity * (s.highlight ? 0.32 : 1) * (faded?.has(s.id) ? 0.18 : 1);
      // Far out, ink is thinner than a pixel. Paint runs of it as one thin
      // line that stays visible, with only the points that still matter.
      if (s.kind === "pen" && inkWidth(s) * z < 1.1) {
        const key = s.color + alpha;
        if (run !== key) {
          flush();
          c.save();
          c.globalAlpha = alpha;
          c.strokeStyle = tone(s.color, look.light);
          c.lineWidth = Math.max(inkWidth(s), 0.8 / z);
          c.lineCap = c.lineJoin = "round";
          c.beginPath();
          run = key;
        }
        this.sketch(c, s, 1.5 / z);
        continue;
      }
      flush();
      c.save();
      c.globalAlpha = alpha;
      try {
        this.one(c, s, look, s.id === hidden);
      } catch (error) {
        if (!this.broken.has(s.id)) console.error("Couldn’t paint a drawing", s.kind, error);
        this.broken.add(s.id);
      }
      c.restore();
    }
    flush();
  }
  sketch(c, s, gap) {
    const { pts, x, y } = s,
      last = pts.length - 1;
    let [u, v] = pts[0];
    c.moveTo(x + u, y + v);
    for (let i = 1; i < last; i++) {
      const [p, q] = pts[i];
      if (Math.abs(p - u) + Math.abs(q - v) < gap) continue;
      c.lineTo(x + p, y + q);
      u = p;
      v = q;
    }
    c.lineTo(x + pts[last][0], y + pts[last][1]);
  }
  one(c, s, { z, light }, editing) {
    const color = tone(s.color || "#1d1d1d", light),
      width = Math.max(s.size, 0.8 / z);
    c.lineJoin = c.lineCap = "round";
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = width;
    const dash =
      s.stroke === "dash" ? [s.size * 2.6, s.size * 2.6] : s.stroke === "dot" ? [0.1, s.size * 2.5] : [];
    if (s.kind === "pen") {
      c.translate(s.x, s.y);
      if (s.highlight || (s.stroke && s.stroke !== "rough")) {
        if (!s.highlight) c.setLineDash(dash);
        c.lineWidth = inkWidth(s);
        c.stroke(trailPath(s.pts));
      } else c.fill(inkPath(s.pts, s.size));
      return;
    }
    if (linear(s)) {
      const live = this.scene.resolve(s),
        { d, samples } = route(live),
        text = s.text && !editing ? layout(s) : null,
        m = s.text && middle(live);
      c.save();
      if (m) {
        // The line stops short of its label.
        const w = (text?.w ?? 60) + 12,
          h = (text?.h ?? labelSize(s) * LINE) + 4,
          hole = new Path2D();
        hole.rect(live.x - 1e4, live.y - 1e4, live.w + 2e4, live.h + 2e4);
        hole.rect(m.x - w / 2, m.y - h / 2, w, h);
        c.clip(hole, "evenodd");
      }
      c.setLineDash(dash);
      c.stroke(new Path2D(d));
      c.restore();
      if (s.kind === "arrow") {
        const total = length(live.a, live.b),
          aim = (p, q) => q && Math.atan2(p.y - q.y, p.x - q.x);
        // Aim along the last stretch of the line, not its final sample.
        const reach = Math.min(12, total / 3);
        const start = aim(live.a, samples.find((p) => length(p, live.a) > reach)),
          end = aim(live.b, samples.findLast((p) => length(p, live.b) > reach));
        if (start != null) head(c, s.startHead ?? "none", live.a, start, width, total * 0.45);
        if (end != null) head(c, s.endHead ?? "arrow", live.b, end, width, total * 0.45);
      }
      if (text) this.lines(c, s, text, { x: m.x - text.w / 2, y: m.y - text.h / 2, w: text.w, h: text.h }, z, color, "center");
      return;
    }
    const { w, h } = s;
    c.translate(s.x + w / 2, s.y + h / 2);
    c.rotate(s.angle || 0);
    if (s.kind === "image") c.scale(s.flipX ? -1 : 1, s.flipY ? -1 : 1);
    c.translate(-w / 2, -h / 2);
    if (s.kind === "image") {
      const img = this.picture(s);
      if (img.complete && img.naturalWidth) c.drawImage(img, 0, 0, w, h);
      else {
        c.fillStyle = light ? "#0000000d" : "#ffffff12";
        c.fillRect(0, 0, w, h);
      }
      return;
    }
    if (s.kind === "text") {
      if (!editing) this.lines(c, s, layout(s), { x: 0, y: 0, w, h }, z, color, alignOf(s));
      return;
    }
    let ink = tone("#1d1d1d", light);
    if (s.kind === "note") {
      ink = "#1d1d1d";
      c.save();
      c.shadowColor = light ? "#00000026" : "#00000080";
      c.shadowBlur = 10 * z;
      c.shadowOffsetY = 4 * z;
      c.fillStyle = noteColor(s.color);
      c.beginPath();
      c.roundRect(0, 0, w, h, 3);
      c.fill();
      c.restore();
    } else {
      const { edge, second, hatch } = figure(s);
      if (s.fill === "solid") {
        c.save();
        c.globalAlpha *= 0.24;
        c.fill(edge);
        c.restore();
      } else if (s.fill && s.fill !== "none") {
        c.fillStyle = light ? PAPER.light : PAPER.dark;
        if (s.fill === "paper") c.fill(edge);
        if (hatch) {
          c.save();
          c.globalAlpha *= 0.42;
          c.lineWidth = Math.max(1, s.size / 2);
          for (const p of hatch) c.stroke(p);
          c.restore();
        }
      }
      c.setLineDash(dash);
      c.lineWidth = second ? Math.max(s.size * 0.83, 0.8 / z) : width;
      c.stroke(edge);
      if (second && z > 0.15) {
        c.globalAlpha *= 0.78;
        c.lineWidth = s.size * 0.55;
        c.stroke(second);
        c.globalAlpha /= 0.78;
      }
    }
    if (s.text && !editing) {
      const text = layout(s),
        room = labelWidth(s);
      this.lines(c, s, text, { x: (w - room) / 2, y: (h - text.h) / 2, w: room, h: text.h }, z, ink, alignOf(s));
    }
  }
  lines(c, s, { lines }, b, z, color, align) {
    const font = labelSize(s),
      step = font * LINE;
    c.setLineDash([]);
    c.fillStyle = color;
    // Too small to read: show where the lines are.
    if (font * z < 3) {
      c.globalAlpha *= 0.5;
      lines.forEach((t, i) => {
        if (t.trim()) c.fillRect(b.x, b.y + step * i + font * 0.45, Math.min(b.w, t.length * font * 0.5), font * 0.4);
      });
      return;
    }
    c.font = fontString(s);
    c.textAlign = align;
    c.textBaseline = "middle";
    const x = align === "left" ? b.x : align === "right" ? b.x + b.w : b.x + b.w / 2;
    lines.forEach((t, i) => c.fillText(t, x, b.y + (i + 0.5) * step));
  }
}

// Alignment while moving or resizing.
export function snapEdges(b, others, reach, axes = [0, 1]) {
  const guides = [],
    delta = [0, 0],
    best = [reach, reach];
  for (const t of others)
    for (const i of axes) {
      const at = i ? "y" : "x",
        size = i ? "h" : "w";
      for (const f of b[size] ? [0, 0.5, 1] : [0])
        for (const g of [0, 0.5, 1]) {
          const line = t[at] + t[size] * g,
            d = line - b[at] - b[size] * f;
          if (Math.abs(d) < best[i]) {
            best[i] = Math.abs(d);
            delta[i] = d;
            guides[i] = line;
          }
        }
    }
  return { dx: delta[0], dy: delta[1], guides };
}
// Line up or space out several objects. Groups move as one.
export function arranged(items, axis, mode, factor = 0) {
  const size = axis === "x" ? "w" : "h",
    list = [...items].sort((a, b) => a.box[axis] - b.box[axis]);
  const all = union(list.map((i) => i.box)),
    used = list.reduce((sum, i) => sum + i.box[size], 0),
    gap = (all[size] - used) / Math.max(1, list.length - 1);
  let cursor = all[axis];
  return list.flatMap(({ box: b, members }) => {
    const by =
      mode === "align" ? all[axis] + (all[size] - b[size]) * factor - b[axis] : cursor - b[axis];
    cursor += b[size] + gap;
    return members.map((s) => shift(s, axis === "x" ? by : 0, axis === "y" ? by : 0));
  });
}
