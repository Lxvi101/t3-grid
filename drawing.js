// Draw in Fleet world coordinates. The board transform handles all pan/zoom;
// only bound connectors need updating when the card layout changes.
import rough from "./rough.js";
import { bounds, Space } from "./canvas.js";

const NS = "http://www.w3.org/2000/svg";
function svg(name, attrs = {}) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}
const tools = {
  select: ["Select", "V", "M5 3l15 10-7 1-3 7z"],
  rect: ["Rectangle", "R", "M4 5h16v14H4z"],
  diamond: ["Diamond", "D", "M12 2l10 10-10 10L2 12z"],
  ellipse: ["Ellipse", "O", "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0"],
  arrow: ["Arrow", "A", "M4 20L20 4M9 4h11v11"],
  line: ["Line", "L", "M4 20L20 4"],
  pen: ["Free draw", "P", "M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4"],
  text: ["Text", "T", "M5 7V4h14v3M12 4v16M8 20h8"],
  image: ["Insert image", "I", "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M15 8h1"],
  erase: ["Eraser", "E", "M3 14L14 3l7 7-10 10H9zM8 9l7 7M11 20h10"],
};
const linear = (s) => s.kind === "arrow" || s.kind === "line";
// Unsupported objects stay untouched in IndexedDB. Exclude them before
// computing bounds, rendering SVG or building a selection and undo history.
function readableObject(s) {
  const validPoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  if (!s || typeof s.id !== "string" || !Number.isFinite(s.order)) return false;
  if (linear(s))
    return (
      validPoint(s.a) &&
      validPoint(s.b) &&
      (s.bends == null || (Array.isArray(s.bends) && s.bends.every(validPoint)))
    );
  if (!validPoint(s) || !Number.isFinite(s.w) || !Number.isFinite(s.h) || s.w < 0 || s.h < 0)
    return false;
  switch (s.kind) {
    case "pen":
      return Array.isArray(s.points) && s.points.length > 0 && s.points.every(validPoint);
    case "text":
      return typeof s.text === "string" && Number.isFinite(s.font);
    case "image":
      return typeof s.src === "string";
    default:
      return ["rect", "diamond", "ellipse"].includes(s.kind);
  }
}
const uid = () => crypto.randomUUID();
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const box = (a, b) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});
const inside = (b, p, g = 0) =>
  p.x >= b.x - g && p.y >= b.y - g && p.x <= b.x + b.w + g && p.y <= b.y + b.h + g;
function segment(p, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return length(p, { x: a.x + dx * t, y: a.y + dy * t });
}
const center = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
function port(b, to) {
  const c = center(b),
    dx = to.x - c.x,
    dy = to.y - c.y;
  const x = Math.abs(dx) / (b.w / 2 + 6),
    y = Math.abs(dy) / (b.h / 2 + 6);
  const k =
    1 /
    ((b.kind === "ellipse" ? Math.hypot(x, y) : b.kind === "diamond" ? x + y : Math.max(x, y)) ||
      1);
  return { x: c.x + dx * k, y: c.y + dy * k };
}
const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const xy = (p) => p.x + " " + p.y;

// Use the same geometry for rendering, insertion handles, hit testing and export.
const routes = new WeakMap();
function route(s, horizontal = Math.abs(s.a.x - s.b.x) >= Math.abs(s.a.y - s.b.y)) {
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
// A continuous contour keeps the pen down through the corners. The second
// lighter pass varies in pressure and position but stays stable during a drag.
function contour(s, pass) {
  const { x, y, w, h } = s;
  let seed = ((s.seed || 1) + pass * 1831565813) >>> 0;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const sketch = s.stroke === "rough";
  const wobble = sketch ? Math.min(3.2, 0.9 + Math.min(w, h) * 0.012, Math.min(w, h) * 0.07) : 0;
  const point = (u, v) => ({ x: x + u + wobble * noise(), y: y + v + wobble * noise() });
  if (s.kind === "ellipse") {
    // Four cubics per revolution with slightly uneven radii.
    const a = point(w / 2, 0),
      b = point(w, h / 2),
      c = point(w / 2, h),
      d = point(0, h / 2);
    const k = 0.276142;
    const curve = (p, q, dx, dy, ex, ey) => {
      const f = 1 + noise() * (sketch ? 0.065 : 0),
        g = 1 + noise() * (sketch ? 0.065 : 0);
      return ` C${p.x + dx * f} ${p.y + dy * f} ${q.x + ex * g} ${q.y + ey * g} ${xy(q)}`;
    };
    return (
      "M" +
      xy(a) +
      curve(a, b, w * k, 0, 0, -h * k) +
      curve(b, c, 0, h * k, w * k, 0) +
      curve(c, d, -w * k, 0, 0, h * k) +
      curve(d, a, 0, -h * k, -w * k, 0) +
      " Z"
    );
  }
  const r = s.corners === "round" ? Math.min(w / 4, h / 4, 24) : 0;
  const vertices = [point(0, 0), point(w, 0), point(w, h), point(0, h)];
  const toward = (a, b) => mix(a, b, Math.min(0.45, r / (length(a, b) || 1)));
  const start = toward(vertices[0], vertices[1]);
  let d = "M" + xy(start),
    prev = start;
  for (let i = 1; i <= 4; i++) {
    const corner = vertices[i % 4],
      end = toward(corner, vertices[i - 1]),
      next = i === 4 ? start : toward(corner, vertices[(i + 1) % 4]);
    const a = mix(prev, end, 0.32),
      b = mix(prev, end, 0.68);
    const drift = Math.min(wobble * 1.6, length(prev, end) * 0.035);
    const axis = i % 2 ? "y" : "x";
    a[axis] += drift * noise();
    b[axis] += drift * noise();
    d += " C" + xy(a) + " " + xy(b) + " " + xy(end);
    if (r)
      d +=
        " C" +
        xy(mix(end, corner, 0.5523)) +
        " " +
        xy(mix(next, corner, 0.5523)) +
        " " +
        xy(next);
    prev = next;
  }
  return d + " Z";
}
const icon = (d) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="' +
  d +
  '"/></svg>';

export function drawing({
  dialog,
  board,
  view,
  targets,
  boxOf,
  notify,
  share,
  hideEmpty,
  onLoad,
}) {
  const layer = svg("svg", { class: "ink-art", width: 1, height: 1, "aria-hidden": true });
  board.append(layer);
  const rc = rough.svg(layer);
  const surface = document.createElement("div");
  surface.className = "ink-input";
  surface.hidden = true;
  surface.tabIndex = -1;
  surface.setAttribute("role", "application");
  surface.setAttribute("aria-label", "Drawing canvas");
  board.after(surface);
  const bar = document.createElement("div");
  bar.className = "ink-tools";
  bar.hidden = true;
  bar.innerHTML =
    `<div class="ink-row ink-main">
      <button data-cmd="style" aria-label="Drawing style" title="Color and style" aria-expanded="false" aria-controls="ink-options"><span></span>${icon("M7 10l5 5 5-5")}</button>
      <i></i>` +
    Object.entries(tools)
      .map(
        ([id, [label, key, d]]) =>
          '<button data-tool="' +
          id +
          '" aria-label="' +
          label +
          '" title="' +
          label +
          " (" +
          key +
          ')">' +
          icon(d) +
          "</button>",
      )
      .join("") +
    `<button data-cmd="lock" title="Keep drawing with the current tool (Q)" aria-label="Lock tool">${icon("M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3")}</button>
    <i></i><button data-cmd="undo" aria-label="Undo drawing" title="Undo (⌘Z)">${icon("M9 5l-6 6 6 6M3 11h11q7 0 7 8")}</button>
    <button data-cmd="redo" aria-label="Redo drawing" title="Redo (⌘⇧Z)">${icon("M15 5l6 6-6 6M21 11H10q-7 0-7 8")}</button>
    <button data-cmd="share" title="Attach selected drawing to a draft">To agent</button>
    <button data-cmd="done" title="Exit drawing mode (Esc)">Done</button></div>
    <div class="ink-row ink-style" id="ink-options" role="group" aria-label="Drawing options" hidden>
    <div class="ink-palette">
    ${["#ff965b", "#f9ce61", "#66d6a5", "#71afff", "#bc9bff", "#fc7481", "#eeeeea", "#23232a"].map((color) => '<button data-color-ink="' + color + '" style="--swatch:' + color + '" aria-label="Stroke ' + color + '"></button>').join("")}
    <input type="color" aria-label="Custom stroke color">
    </div>
    ${[
      [
        "size",
        "Width",
        [
          ["1.5", "Thin"],
          ["3", "Medium"],
          ["6", "Bold"],
        ],
      ],
      [
        "stroke",
        "Stroke",
        [
          ["rough", "Sketch"],
          ["clean", "Clean"],
          ["dash", "Dashed"],
          ["dot", "Dotted"],
        ],
      ],
      [
        "fill",
        "Fill",
        [
          ["none", "No fill"],
          ["hachure", "Hatch"],
          ["cross-hatch", "Cross-hatch"],
          ["solid", "Solid"],
        ],
      ],
      [
        "corners",
        "Corners",
        [
          ["round", "Rounded"],
          ["sharp", "Sharp"],
        ],
      ],
      [
        "opacity",
        "Opacity",
        [
          ["0.25", "25%"],
          ["0.5", "50%"],
          ["0.75", "75%"],
          ["1", "100%"],
        ],
      ],
    ]
      .map(
        ([
          prop,
          name,
          choices,
        ]) => `<div class="ink-choice" role="group" aria-label="${name}" data-choice="${prop}"><span>${name}</span>
      ${choices.map(([value, label]) => `<button data-style="${prop}" data-value="${value}" aria-label="${label}" title="${label}">${prop === "opacity" || prop === "corners" ? label : prop === "stroke" && value === "rough" ? icon("M1 14Q6 7 11 12T23 10") : "<b></b>"}</button>`).join("")}</div>`,
      )
      .join("")}
    <div class="ink-context" hidden>
    <select aria-label="Connector path" data-prop="route" title="Drag a midpoint to bend • Double-click a bend to remove">
    <option value="round">Rounded</option><option value="sharp">Sharp</option><option value="elbow">Round elbow</option></select>
    ${["startHead", "endHead"].map((key, i) => '<select data-prop="' + key + '" aria-label="' + (i ? "End" : "Start") + ' marker">' + ["none", "arrow", "triangle", "dot", "bar"].map((v) => '<option value="' + v + '">' + (i ? "End · " : "Start · ") + v + "</option>").join("") + "</select>").join("")}
    <button data-cmd="swap" title="Swap arrowheads" aria-label="Swap arrowheads">${icon("M3 8h18l-4-4M21 16H3l4 4")}</button>
    </div>
    <div class="ink-selection">
    <button data-cmd="group" title="Group selection (⌘G)">Group</button>
    <button data-cmd="back" title="Send to back (⌘[)" aria-label="Send to back">${icon("M5 4h11v11H5zM10 19h10V9")}</button>
    <button data-cmd="front" title="Bring to front (⌘])" aria-label="Bring to front">${icon("M8 8h12v12H8zM4 15V4h11")}</button>
    <button data-cmd="delete" title="Delete selected (⌫)">Delete</button></div></div>
    `;
  dialog.append(bar);
  const options = bar.querySelector(".ink-style");
  const styleButton = bar.querySelector("[data-cmd=style]");
  function showOptions(open) {
    options.hidden = !open;
    styleButton.setAttribute("aria-expanded", open);
  }
  dialog.addEventListener(
    "pointerdown",
    (e) => {
      if (!options.hidden && !bar.contains(e.target)) showOptions(false);
    },
    true,
  );
  const file = document.createElement("input");
  file.type = "file";
  file.multiple = true;
  file.accept = "image/png,image/jpeg,image/webp";
  const trigger = dialog.querySelector("[data-action=ink]");
  let items = [],
    selected = new Set(),
    tool = "pen",
    locked = false,
    gesture,
    space = false,
    textEditor;
  let copiedStyle;
  const defaults = {
    opacity: "1",
    route: "sharp",
    corners: "sharp",
    startHead: "none",
    endHead: "arrow",
  };
  const style = {
    ...defaults,
    route: "round",
    corners: "round",
    color: "#ff965b",
    size: 3,
    fill: "none",
    stroke: "rough",
  };
  const undo = [],
    redo = [],
    nodes = new Map();
  let db,
    opening,
    skipped = 0,
    version = 0,
    frame = 0;
  const active = () => !bar.hidden;
  const point = (e) => {
    const { x, y, z } = view();
    return { x: (e.clientX - x) / z, y: (e.clientY - y) / z };
  };
  const mid = () => point({ clientX: dialog.clientWidth / 2, clientY: dialog.clientHeight / 2 });
  const zoom = () => view().z;
  // Index committed objects. During a drag their array slots remain stable,
  // and selected objects are always drawn at their live positions.
  const slots = new Map();
  let spaceIndex = new Space(),
    indexed,
    connectors = [],
    windowBox;
  const find = (id) =>
    items[slots.get(id)] ?? (gesture?.copies && items.find((s) => s.id === id));
  const chosen = () =>
    Array.from(selected, find)
      .filter(Boolean)
      .sort((a, b) => a.order - b.order);
  function indexItem(s, i) {
    slots.set(s.id, i);
    if (s.start || s.end) connectors.push(s);
    else spaceIndex.add(linear(s) ? resolve(s) : s);
  }
  function reindex() {
    spaceIndex = new Space();
    slots.clear();
    connectors = [];
    items.forEach(indexItem);
    indexed = items;
  }
  function candidates(box) {
    if (items.length < 500) return items;
    const visible = spaceIndex.query(box).map((s) => find(s.id));
    for (const s of connectors) {
      const live = find(s.id),
        b = resolve(live);
      if (
        b.x <= box.x + box.w &&
        b.y <= box.y + box.h &&
        b.x + b.w >= box.x &&
        b.y + b.h >= box.y
      )
        visible.push(live);
    }
    return connectors.length ? visible.sort((a, b) => a.order - b.order) : visible;
  }
  function binding(id) {
    return id && (boxOf(id) || find(id));
  }
  const resolved = new WeakMap();
  function resolve(s) {
    if (!linear(s)) return s;
    const start = binding(s.start),
      end = binding(s.end);
    const elbow = s.route === "elbow",
      bends = elbow ? null : s.bends;
    const from = start ? center(start) : s.a,
      to = end ? center(end) : s.b;
    const horizontal = Math.abs(from.x - to.x) >= Math.abs(from.y - to.y);
    function attach(target, p, q) {
      if (!target) return p;
      return port(target, elbow ? (horizontal ? { x: q.x, y: p.y } : { x: p.x, y: q.y }) : q);
    }
    const a = attach(start, from, bends?.[0] || to),
      b = attach(end, to, bends?.at(-1) || from);
    const old = resolved.get(s);
    if (old && old.a.x === a.x && old.a.y === a.y && old.b.x === b.x && old.b.y === b.y)
      return old;
    const value = { ...s, a, b, ...box(a, b) };
    let right = value.x + value.w,
      bottom = value.y + value.h;
    for (const p of route(value, horizontal).samples) {
      value.x = Math.min(value.x, p.x);
      value.y = Math.min(value.y, p.y);
      right = Math.max(right, p.x);
      bottom = Math.max(bottom, p.y);
    }
    value.w = right - value.x;
    value.h = bottom - value.y;
    resolved.set(s, value);
    return value;
  }
  function extent(list) {
    if (!list.length) return null;
    const { left: x, top: y, width: w, height: h } = bounds(list.map(resolve));
    return { x, y, w, h };
  }
  function snap(p, exclude) {
    const near = (b) => b.id !== exclude && inside(b, p, 12 / zoom());
    return (
      candidates({
        x: p.x - 12 / zoom(),
        y: p.y - 12 / zoom(),
        w: 24 / zoom(),
        h: 24 / zoom(),
      }).findLast((s) => !linear(s) && s.kind !== "pen" && near(s)) || targets().find(near)
    );
  }

  // Each object is a separate record. Dragging a label never serializes a photo.
  function open() {
    if (opening) return opening;
    opening = new Promise((ok, fail) => {
      const req = indexedDB.open("fleet.drawing", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("objects", { keyPath: "id" });
      req.onerror = () => fail(req.error);
      req.onsuccess = () => {
        db = req.result;
        const read = db.transaction("objects").objectStore("objects").getAll();
        read.onerror = () => fail(read.error);
        read.onsuccess = () => {
          items = read.result.filter(readableObject).sort((a, b) => a.order - b.order);
          skipped = read.result.length - items.length;
          version = items.at(-1)?.order || 0;
          render();
          onLoad();
          ok();
        };
      };
    }).catch(() => notify("Drawing storage unavailable. Changes won’t persist."));
    return opening;
  }
  function save(before, added) {
    if (!db) return;
    const old = new Map(added ? [] : before.map((s) => [s.id, s]));
    const tx = db.transaction("objects", "readwrite"),
      store = tx.objectStore("objects");
    tx.onabort = () => notify("Drawing couldn’t save. Check local storage.");
    for (const s of added || items) {
      if (old.get(s.id) !== s) store.put(s);
      old.delete(s.id);
    }
    for (const id of old.keys()) store.delete(id);
  }
  function change(next, prev = items, history = true, added) {
    if (history) {
      undo.push(prev);
      if (undo.length > 60) undo.shift();
      redo.length = 0;
    }
    items = next;
    if (added && indexed === prev) {
      added.forEach((s, i) => indexItem(s, prev.length + i));
      indexed = next;
    }
    save(prev, added);
    render();
  }
  function history(from, to) {
    if (!from.length) return;
    to.push(items);
    selected.clear();
    change(from.pop(), items, false);
  }
  function fresh(kind) {
    return { ...style, kind, id: uid(), order: ++version, seed: rough.newSeed() };
  }
  function add(list) {
    selected = new Set(list.map((s) => s.id));
    if (!locked) tool = "select";
    change([...items, ...list], items, true, list);
    surface.focus({ preventScroll: true });
  }
  function remove() {
    if (!selected.size) return;
    const next = items
      .filter((s) => !selected.has(s.id))
      .map((s) => {
        if (!selected.has(s.start) && !selected.has(s.end)) return s;
        return {
          ...resolve(s),
          start: selected.has(s.start) ? null : s.start,
          end: selected.has(s.end) ? null : s.end,
        };
      });
    selected.clear();
    change(next);
  }
  function styleOf(s) {
    const patch = {
      color: s.color,
      size: s.size,
      stroke: s.stroke,
      fill: s.fill,
      opacity: s.opacity ?? defaults.opacity,
    };
    if (linear(s)) patch.route = s.route ?? defaults.route;
    if (s.kind === "arrow") {
      patch.startHead = s.startHead ?? defaults.startHead;
      patch.endHead = s.endHead ?? defaults.endHead;
    }
    if (s.kind === "rect") patch.corners = s.corners ?? defaults.corners;
    return patch;
  }
  function restyle(patch) {
    Object.assign(style, patch);
    if (selected.size) change(items.map((s) => (selected.has(s.id) ? { ...s, ...patch } : s)));
    controls();
  }
  function controls() {
    const one = selected.size === 1 && chosen()[0];
    const kind = one ? one.kind : tool;
    if (one) Object.assign(style, styleOf(one));
    const connector = kind === "arrow" || kind === "line";
    bar.querySelector(".ink-context").hidden = !connector;
    styleButton.style.setProperty("--swatch", style.color);
    const image = kind === "image";
    const lineStyle = !image && kind !== "text";
    bar.querySelector(".ink-palette").hidden = image;
    bar.querySelector("[data-choice=size]").hidden = !lineStyle;
    bar.querySelector("[data-choice=stroke]").hidden = !lineStyle;
    bar.querySelector("[data-choice=fill]").hidden = ![
      "rect",
      "diamond",
      "ellipse",
      "select",
    ].includes(kind);
    bar.querySelector("[data-choice=corners]").hidden = kind !== "rect";
    bar.querySelector(".ink-selection").hidden = !selected.size;
    for (const b of bar.querySelectorAll("[data-style]"))
      b.setAttribute("aria-pressed", String(style[b.dataset.style]) === b.dataset.value);
    bar.querySelector("[data-prop=route]").hidden = !connector;
    for (const el of bar.querySelectorAll(
      "[data-prop=startHead],[data-prop=endHead],[data-cmd=swap]",
    ))
      el.hidden = kind !== "arrow";
    const groupButton = bar.querySelector("[data-cmd=group]");
    groupButton.textContent = grouped() ? "Ungroup" : "Group";
    for (const cmd of ["group", "front", "back"])
      bar.querySelector("[data-cmd=" + cmd + "]").hidden =
        selected.size < (cmd === "group" ? 2 : 1);
    trigger.setAttribute("aria-pressed", active());
    for (const b of bar.querySelectorAll("[data-tool]"))
      b.setAttribute("aria-pressed", b.dataset.tool === tool);
    for (const b of bar.querySelectorAll("[data-color-ink]"))
      b.setAttribute("aria-pressed", style.color === b.dataset.colorInk);
    for (const b of bar.querySelectorAll("[data-prop]")) b.value = style[b.dataset.prop];
    bar.querySelector("[type=color]").value = style.color;
    bar.querySelector("[data-cmd=lock]").setAttribute("aria-pressed", locked);
    for (const [cmd, disabled] of Object.entries({
      undo: !undo.length,
      redo: !redo.length,
      delete: !selected.size,
      share: !items.length,
    }))
      bar.querySelector("[data-cmd=" + cmd + "]").disabled = disabled;
    surface.style.cursor = space
      ? "grab"
      : tool === "select"
        ? "default"
        : tool === "text"
          ? "text"
          : "crosshair";
  }
  function pick(id) {
    showOptions(false);
    if (id === "image") return file.click();
    tool = id;
    if (id !== "select") clearSelection();
    render();
    surface.focus({ preventScroll: true });
  }
  // Combine consecutive opaque strokes of the same style in dense views.
  // Records stay independent for hit testing, history and full-detail export.
  function penPath(s) {
    const p = s.points;
    let d = "M" + xy(p[0]);
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i];
      d += " Q" + xy(a) + " " + (a.x + b.x) / 2 + " " + (a.y + b.y) / 2;
    }
    return d + " L" + xy(p.at(-1));
  }
  // At overview scale a short swipe can cover just two screen pixels.
  // Keep the direction and midpoint of tiny open strokes. Closed loops and
  // exports keep their full geometry.
  function overviewPath(s) {
    const points = s.points,
      a = points[0],
      b = points.at(-1);
    if (Math.max(s.w, s.h) > 3 / windowBox.z || length(a, b) < Math.max(s.w, s.h) * 0.75)
      return penPath(s);
    return "M" + xy(a) + " Q" + xy(points[points.length >> 1]) + " " + xy(b);
  }
  function batches(visible) {
    if (visible.length < 1500) return visible;
    const result = [];
    const scale = windowBox.z;
    for (let i = 0; i < visible.length; ) {
      const first = visible[i++];
      if (first.kind !== "pen" || Number(first.opacity ?? 1) !== 1) {
        result.push(first);
        continue;
      }
      const batch = [first];
      while (i < visible.length && batch.length < 256) {
        const s = visible[i];
        if (
          s.kind !== "pen" ||
          s.color !== first.color ||
          s.size !== first.size ||
          s.stroke !== first.stroke ||
          Number(s.opacity ?? 1) !== 1
        )
          break;
        batch.push(s);
        i++;
      }
      if (batch.length === 1) result.push(first);
      else {
        const old = nodes.get(first)?.s;
        result.push(
          old?.scale === scale &&
            old.batch.length === batch.length &&
            batch.every((s, j) => s === old.batch[j])
            ? old
            : { ...first, id: first, batch, scale },
        );
      }
    }
    return result;
  }
  function path(s) {
    const { x, y, w, h, color, size, kind } = s;
    const group = svg("g", {
      "data-drawing": kind,
      opacity: s.opacity ?? 1,
      "stroke-linecap": "round",
    });
    const o = {
      seed: s.seed,
      roughness: s.stroke === "rough" ? 0.85 : 0,
      stroke: color,
      strokeWidth: size,
      strokeLineDash:
        s.stroke === "dash" ? [9, 7] : s.stroke === "dot" ? [0.1, size * 2.5] : undefined,
      fill: s.fill === "none" ? undefined : color + "42",
      fillStyle: s.fill,
      hachureGap: 7,
    };
    if (kind === "rect" || kind === "ellipse") {
      const d = contour(s, 0),
        sketch = s.stroke === "rough";
      if (o.fill && s.fill !== "solid" && w > 0 && h > 0)
        group.append(rc.path(d, { ...o, stroke: "none" }));
      group.append(
        svg("path", {
          d,
          stroke: color,
          fill: s.fill === "solid" ? o.fill : "none",
          "stroke-width": sketch ? size * 0.83 : size,
          "stroke-linejoin": "round",
          "stroke-dasharray": o.strokeLineDash?.join(" ") || "none",
        }),
      );
      if (sketch)
        group.append(
          svg("path", {
            d: contour(s, 1),
            stroke: color,
            fill: "none",
            "stroke-width": size * 0.55,
            "stroke-linejoin": "round",
            opacity: 0.78,
          }),
        );
    }
    if (kind === "diamond")
      group.append(
        rc.polygon(
          [
            [x + w / 2, y],
            [x + w, y + h / 2],
            [x + w / 2, y + h],
            [x, y + h / 2],
          ],
          o,
        ),
      );
    if (linear(s)) {
      const { d, samples } = route(s);

      group.setAttribute("stroke-linejoin", "round");
      group.append(rc.path(d, { ...o, fill: undefined }));
      if (kind === "arrow") {
        const head = { ...o, fill: undefined, strokeLineDash: undefined };
        function marker(type, p, q) {
          if (type === "none" || !q) return;
          const angle = Math.atan2(p.y - q.y, p.x - q.x);
          const r = Math.min(Math.hypot(w, h) * 0.4, 14 + size * 2);
          const offset = type === "bar" ? Math.PI / 2 : 0.48;
          const arms = [angle - offset, angle + offset].map((t) => [
            p.x - r * Math.cos(t),
            p.y - r * Math.sin(t),
          ]);
          if (type === "dot")
            group.append(svg("circle", { cx: p.x, cy: p.y, r: r * 0.36, fill: color }));
          else if (type === "triangle")
            group.append(
              rc.polygon([[p.x, p.y], ...arms], { ...head, fill: color, fillStyle: "solid" }),
            );
          else for (const [x, y] of arms) group.append(rc.line(p.x, p.y, x, y, head));
        }
        marker(
          s.startHead ?? "none",
          s.a,
          samples.find((p) => length(p, s.a) > 0.01),
        );
        marker(
          s.endHead ?? "arrow",
          s.b,
          samples.findLast((p) => length(p, s.b) > 0.01),
        );
      }
    }
    if (kind === "pen") {
      group.append(
        svg("path", {
          d: s.batch ? s.batch.map(overviewPath).join(" ") : penPath(s),
          fill: "none",
          stroke: color,
          "stroke-width": size,
          "stroke-dasharray": o.strokeLineDash?.join(" ") || "none",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );
    }
    if (kind === "image") group.append(svg("image", { x, y, width: w, height: h, href: s.src }));
    if (kind === "text") {
      const text = svg("text", {
        x,
        y,
        fill: color,
        "font-family": "system-ui, sans-serif",
        "letter-spacing": "normal",
        "xml:space": "preserve",
        "font-size": s.font,
      });
      s.text.split("\n").forEach((line, i) => {
        const span = svg("tspan", { x, y: y + s.font * (1 + i * 1.3) });
        span.textContent = line;
        text.append(span);
      });
      group.append(text);
    }
    return group;
  }
  const preview = svg("g"),
    overlay = svg("g");
  layer.append(preview, overlay);

  function sync(s) {
    const value = resolve(s),
      old = nodes.get(s.id);
    const key = linear(s) ? [value.a.x, value.a.y, value.b.x, value.b.y].join("/") : "";
    if (old?.s === s && old.key === key) return;
    // Keep an image element and its decoded pixels during move and resize.
    if (old && s.kind === "image" && old.s.src === s.src) {
      for (const [key, v] of Object.entries({ x: s.x, y: s.y, width: s.w, height: s.h }))
        old.node.firstChild.setAttribute(key, v);
      old.node.setAttribute("opacity", s.opacity ?? 1);
      old.s = s;
      return;
    }
    const node = path(value);
    if (old) old.node.replaceWith(node);
    else layer.insertBefore(node, preview);
    nodes.set(s.id, { s, node, key });
  }
  // Selection lives in world coordinates, including cards that Fleet draws
  // on its canvas instead of mounting as DOM elements.
  let gridIds = new Set();
  function clearSelection() {
    if (!gridIds.size && !selected.size) return false;
    gridIds.clear();
    selected.clear();
    handles();
    controls();
    return true;
  }
  function boardGesture(e, gridId) {
    const p = point(e),
      ink = hit(p);
    const moving = gridIds.has(gridId) || (!gridId && ink && selected.has(ink.id));
    if (gridId && !moving) {
      clearSelection();
      return null;
    }
    const before = items,
      previous = selected,
      previousGrid = gridIds;
    const ids = new Set([...selected, ...gridIds]);
    const originals = moving ? new Map(chosen().map((s) => [s.id, resolve(s)])) : null;
    gesture = { id: e.pointerId, before, selection: previous, board: true };
    if (!moving && !e.shiftKey) {
      selected = new Set();
      gridIds = new Set();
    }
    handles();
    return {
      moving,
      gridIds,
      move(dx, dy) {
        if (!moving) {
          const rect = (gesture.marquee = box(p, { x: p.x + dx, y: p.y + dy }));
          const overlaps = (b) =>
            b.x <= rect.x + rect.w &&
            b.y <= rect.y + rect.h &&
            b.x + b.w >= rect.x &&
            b.y + b.h >= rect.y;
          selected = new Set(e.shiftKey ? previous : []);
          gridIds = new Set(e.shiftKey ? previousGrid : []);
          for (const b of targets()) if (overlaps(b)) gridIds.add(b.id);
          const groups = new Set();
          for (const s of candidates(rect))
            if (overlaps(resolve(s))) {
              selected.add(s.id);
              if (s.group) groups.add(s.group);
            }
          if (groups.size) for (const s of items) if (groups.has(s.group)) selected.add(s.id);
          handles();
        } else if (originals.size) {
          if (items === before) items = before.slice();
          for (const [id, s] of originals) items[slots.get(id)] = translate(s, dx, dy, ids);
          queue();
        }
      },
      finish(cancelled) {
        gesture = null;
        if (cancelled) {
          items = before;
          selected = previous;
          gridIds = previousGrid;
        }
        // Mixed moves use Fleet's layout commit. Keep them out of the
        // drawing-only undo stack so undo cannot split the selection.
        if (items !== before) {
          if (previousGrid.size) redo.length = 0;
          change(items, before, !previousGrid.size);
        } else render();
      },
    };
  }
  function handles() {
    overlay.replaceChildren();
    const z = zoom(),
      stroke = "#a69aff";
    function outline(b, fill = "none") {
      overlay.append(
        svg("rect", {
          x: b.x - 5 / z,
          y: b.y - 5 / z,
          width: b.w + 10 / z,
          height: b.h + 10 / z,
          rx: 4 / z,
          fill,
          stroke,
          "stroke-width": 1.5 / z,
        }),
      );
    }
    if (gridIds.size) {
      const boxes = targets().filter((b) => gridIds.has(b.id));
      if (boxes.length > 100) {
        const { left: x, top: y, width: w, height: h } = bounds(boxes);
        outline({ x, y, w, h });
      } else
        for (const b of boxes) {
          outline(b);
          overlay.lastChild.setAttribute("data-grid-selected", b.id);
        }
    }
    if (gesture?.marquee) outline(gesture.marquee, "#a69aff22");
    if (gesture?.target) outline(gesture.target, "#a69aff22");
    if (!selected.size || textEditor) return;
    if (selected.size > 100) {
      outline(extent(chosen()));
      return;
    }
    for (const s of chosen()) {
      const b = resolve(s);
      if (!linear(b) || selected.size > 1 || !active() || gridIds.size) outline(b);
      if (selected.size !== 1 || !active() || gridIds.size) continue;
      for (const p of grips(b))
        overlay.append(
          svg("circle", {
            cx: p.x,
            cy: p.y,
            r: (p.insert != null ? 4 : 5) / z,
            "data-grip": p.insert != null ? "insert" : p.bend != null ? "bend" : "resize",
            fill: p.insert != null ? "#a69aff" : "white",
            stroke,
            "stroke-width": 1.5 / z,
          }),
        );
    }
  }
  function grips(s) {
    if (!linear(s))
      return [0, 1, 2, 3].map((i) => ({
        x: s.x + (i & 1 ? s.w : 0),
        y: s.y + (i & 2 ? s.h : 0),
        corner: i,
      }));
    if (s.route === "elbow") return [s.a, s.b];
    return [
      s.a,
      s.b,
      ...(s.bends || []).map((p, bend) => ({ ...p, bend })),
      ...route(s).inserts.map((p, insert) => ({ ...p, insert })),
    ];
  }
  // Reuse a padded viewport while panning. A new stroke lives on the overlay
  // until pointer-up, so pointer samples never rebuild the scene or its index.
  function viewport() {
    if (items.length < 500) {
      windowBox = null;
      return;
    }
    const { x, y, z } = view();
    const w = dialog.clientWidth,
      h = dialog.clientHeight;
    if (!w || !h) return;
    if (
      !windowBox ||
      z > 1.6 * windowBox.z ||
      !inside(windowBox, { x: -x / z, y: -y / z }, -48 / z) ||
      !inside(windowBox, { x: (w - x) / z, y: (h - y) / z }, -48 / z)
    ) {
      windowBox = null;
      queue();
    }
  }
  function render() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!gesture && indexed !== items) reindex();
    const { x, y, z } = view();
    if (!windowBox)
      windowBox = {
        x: (-x - 192) / z,
        y: (-y - 192) / z,
        w: (dialog.clientWidth + 384) / z,
        h: (dialog.clientHeight + 384) / z,
        z,
      };
    let visible = candidates(windowBox);
    if (selected.size && items.length >= 500 && selected.size <= 100) {
      const ids = new Set(visible.map((s) => s.id));
      visible.push(...chosen().filter((s) => !ids.has(s.id)));
      visible.sort((a, b) => a.order - b.order);
    }
    visible = batches(visible);
    const ids = new Set(visible.map((s) => s.id));
    for (const [id, n] of nodes)
      if (!ids.has(id)) {
        n.node.remove();
        nodes.delete(id);
      }
    visible.forEach(sync);
    let next = preview;
    for (let i = visible.length - 1; i >= 0; i--) {
      const node = nodes.get(visible[i].id).node;
      if (node.nextSibling !== next) layer.insertBefore(node, next);
      next = node;
    }
    handles();
    preview.replaceChildren();
    if (gesture?.shape) preview.append(path(resolve({ ...gesture.shape })));
    if (!gesture) controls();
    hideEmpty(items.length > 0);
  }
  function queue() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (gesture?.shape && windowBox) {
          handles();
          preview.replaceChildren(path(resolve({ ...gesture.shape })));
        } else render();
      });
  }
  function hit(p) {
    const g = 7 / zoom();
    const pad = g + 8;
    return candidates({ x: p.x - pad, y: p.y - pad, w: 2 * pad, h: 2 * pad }).findLast((raw) => {
      const s = resolve(raw);
      if (!inside(s, p, g + s.size)) return false;
      if (linear(s))
        return route(s).samples.some(
          (q, i, list) => i && segment(p, list[i - 1], q) < g + s.size,
        );
      if (s.kind === "pen")
        return s.points.some((a, i) => i && segment(p, s.points[i - 1], a) < g + s.size);
      return true;
    });
  }
  function translate(s, dx, dy, ids = selected) {
    const move = (p) => ({ x: p.x + dx, y: p.y + dy });
    const result = { ...s, ...move(s) };
    if (s.points) result.points = s.points.map(move);
    if (linear(s)) {
      if (s.bends) result.bends = s.bends.map(move);
      result.a = move(s.a);
      result.b = move(s.b);
      if (!ids.has(s.start)) result.start = null;
      if (!ids.has(s.end)) result.end = null;
    }
    return result;
  }
  function grouped() {
    const list = chosen();
    return list.length > 1 && list[0].group && list.every((s) => s.group === list[0].group);
  }
  function group() {
    if (selected.size < 2) return;
    const id = grouped() ? null : uid();
    change(items.map((s) => (selected.has(s.id) ? { ...s, group: id } : s)));
  }
  function reorder(front) {
    const list = chosen();
    if (!list.length) return;
    const others = items.filter((s) => !selected.has(s.id));
    const first = front ? version + 1 : items[0].order - list.length;
    const moved = list.map((s, i) => ({ ...s, order: first + i }));
    if (front) version += list.length;
    change(front ? [...others, ...moved] : [...moved, ...others]);
  }
  function copies(offset) {
    const list = chosen(),
      map = new Map(list.map((s) => [s.id, uid()]));
    const groups = new Map(list.filter((s) => s.group).map((s) => [s.group, uid()]));
    return list.map((s) => ({
      ...translate(resolve(s), offset, offset),
      id: map.get(s.id),
      group: groups.get(s.group),
      order: ++version,
      start: map.get(s.start),
      end: map.get(s.end),
    }));
  }
  function duplicate() {
    if (selected.size) add(copies(22));
  }
  const measure = document.createElement("canvas").getContext("2d");
  function placeLabel() {
    const input = textEditor;
    if (!input) return;
    const { x, y, z } = view();
    const left = x + input.anchor.x * z,
      top = y + input.anchor.y * z;
    input.style.transform = `translate(${left}px,${top}px) scale(${z})`;
    input.handle.style.left = left + (input.width + 3) * z + "px";
    input.handle.style.top = top + (input.height + 3) * z + "px";
  }
  function label(p, s) {
    const input = (textEditor = document.createElement("textarea"));
    input.className = "ink-label";
    input.setAttribute("aria-label", "Drawing text");
    input.wrap = "off";
    input.spellcheck = false;
    const handle = (input.handle = document.createElement("div"));
    handle.className = "ink-scale-text";
    handle.title = "Drag to scale text";
    let font = s?.font || 24;
    input.anchor = p;
    input.style.color = (s || style).color;
    input.style.opacity = s?.opacity ?? style.opacity;
    input.value = s?.text || "";
    const original = nodes.get(s?.id)?.node;
    if (original) original.style.visibility = "hidden";
    overlay.replaceChildren();
    function fitText() {
      measure.font = font + "px system-ui, sans-serif";
      const lines = input.value.split("\n");
      input.width = lines.reduce(
        (w, line) => Math.max(w, measure.measureText(line).width + 2),
        font * 0.6,
      );
      input.height = font * 1.3 * lines.length;
      input.style.fontSize = font + "px";
      input.style.width = input.width + "px";
      input.style.height = input.height + "px";
      placeLabel();
    }
    input.oninput = fitText;
    fitText();
    surface.append(input, handle);
    input.focus({ preventScroll: true });
    input.select();
    handle.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      handle.setPointerCapture(e.pointerId);
      const start = point(e),
        base = font;
      handle.onpointermove = (event) => {
        const q = point(event);
        font = Math.max(6, (base * length(p, q)) / (length(p, start) || 1));
        fitText();
      };
    };
    handle.onlostpointercapture = () => (handle.onpointermove = null);
    input.onpointerdown = input.ondblclick = handle.ondblclick = (e) => e.stopPropagation();
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        input.value = "";
        surface.focus({ preventScroll: true });
      } else if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        surface.focus({ preventScroll: true });
      }
    };
    input.onblur = () => {
      const text = input.value;
      input.remove();
      handle.remove();
      textEditor = null;
      if (original) original.style.visibility = "";
      if (!text.trim()) return handles();
      const next = {
        ...(s || fresh("text")),
        x: p.x,
        y: p.y,
        w: input.width,
        h: input.height,
        font,
        text,
      };
      if (s) change(items.map((v) => (v === s ? next : v)));
      else add([next]);
    };
  }
  function constrain(a, p) {
    const angle = (Math.round((Math.atan2(p.y - a.y, p.x - a.x) * 4) / Math.PI) * Math.PI) / 4;
    const r = length(a, p);
    p.x = a.x + r * Math.cos(angle);
    p.y = a.y + r * Math.sin(angle);
  }
  function resized(s, p, e) {
    const { bend, insert, corner } = gesture.handle;
    if (linear(s)) {
      if (bend != null || insert != null) {
        const bends = [...(s.bends || [])];
        if (e.shiftKey) constrain(bends[(insert ?? bend) - 1] || resolve(s).a, p);
        bends.splice(insert ?? bend, insert != null ? 0 : 1, p);
        return { ...s, bends };
      }
      const first = gesture.grip === 0;
      if (e.shiftKey)
        constrain(
          (s.route !== "elbow" && (first ? s.bends?.[0] : s.bends?.at(-1))) ||
            resolve(s)[first ? "b" : "a"],
          p,
        );
      const target = !e.metaKey && !e.ctrlKey && snap(p, first ? s.end : s.start);
      gesture.target = target;
      return { ...s, [first ? "a" : "b"]: p, [first ? "start" : "end"]: target?.id };
    }
    const right = corner & 1,
      bottom = corner & 2;
    let w = Math.max(8, right ? p.x - s.x : s.x + s.w - p.x),
      h = Math.max(8, bottom ? p.y - s.y : s.y + s.h - p.y);
    if ((s.kind === "text" || s.kind === "image" || e.shiftKey) && s.w && s.h) {
      const k = (w * s.w + h * s.h) / (s.w * s.w + s.h * s.h);
      w = s.w * k;
      h = s.h * k;
    }
    const x = right ? s.x : s.x + s.w - w,
      y = bottom ? s.y : s.y + s.h - h;
    const result = { ...s, x, y, w, h };
    if (s.font) result.font = (s.font * w) / s.w;
    if (s.points)
      result.points = s.points.map((a) => ({
        x: x + ((a.x - s.x) * w) / (s.w || 1),
        y: y + ((a.y - s.y) * h) / (s.h || 1),
      }));
    return result;
  }
  surface.ondblclick = (e) => {
    if (tool !== "select" || textEditor) return;
    const p = point(e),
      s = hit(p);
    const one = selected.size === 1 && chosen()[0];
    if (one && linear(one) && one.route !== "elbow") {
      const i = one.bends?.findIndex((q) => length(q, p) < 10 / zoom());
      if (i >= 0) {
        change(
          items.map((v) => (v === one ? { ...v, bends: v.bends.filter((_, j) => j !== i) } : v)),
        );
        return;
      }
    }
    if (s?.kind === "text") label(s, s);
    else if (!s) label(p);
  };
  surface.onpointerdown = (e) => {
    if (space || e.button !== 0 || gesture) return;
    const p = point(e),
      s = ["select", "erase", "text"].includes(tool) && hit(p);
    const one = tool === "select" && !gridIds.size && selected.size === 1 && chosen()[0];
    const grip = one ? grips(resolve(one)).findIndex((q) => length(q, p) < 10 / zoom()) : -1;
    // Let Fleet own the pointer when the drag can span both layers.
    if (tool === "select" && grip < 0 && (!s || (gridIds.size && selected.has(s.id)))) return;
    gridIds.clear();
    e.stopPropagation();
    e.preventDefault();
    textEditor?.blur();
    surface.focus({ preventScroll: true });
    if (tool === "text") return label(s?.kind === "text" ? s : p, s?.kind === "text" ? s : null);
    surface.setPointerCapture(e.pointerId);
    const d = (gesture = {
      id: e.pointerId,
      p,
      before: items,
      tool,
      selection: new Set(selected),
    });
    if (tool === "select") {
      d.grip = grip;
      if (d.grip >= 0) {
        d.resize = one;
        d.handle = grips(resolve(one))[d.grip];
      } else if (s) {
        const members = s.group ? items.filter((t) => t.group === s.group) : [s];
        if (e.shiftKey && selected.has(s.id)) members.forEach((t) => selected.delete(t.id));
        else {
          if (!e.shiftKey && !selected.has(s.id)) selected.clear();
          members.forEach((t) => selected.add(t.id));
        }
        d.move = true;
        if (e.altKey) d.copies = copies(0);
        d.originals = new Map(chosen().map((item) => [item.id, resolve(item)]));
      }
    } else if (tool === "erase") {
      if (s) selected.add(s.id);
    } else {
      d.shape = { ...fresh(tool), ...box(p, p) };
      if (tool === "pen") d.shape.points = [p];
      if (linear(d.shape)) {
        d.target = tool === "arrow" && !e.metaKey && !e.ctrlKey && snap(p);
        Object.assign(d.shape, { a: p, b: p, start: d.target?.id });
      }
    }
    handles();
    controls();
  };
  surface.onpointermove = (e) => {
    const d = gesture;
    if (!d && tool === "select" && !space && !textEditor) {
      const one = selected.size === 1 && chosen()[0],
        p = point(e);
      const grip = one && grips(resolve(one)).find((q) => length(q, p) < 10 / zoom());
      surface.style.cursor = grip
        ? linear(one)
          ? "grab"
          : [0, 3].includes(grip.corner)
            ? "nwse-resize"
            : "nesw-resize"
        : "default";
      return;
    }
    if (!d || d.board || d.id !== e.pointerId) return;
    const p = point(e),
      a = d.p;
    let dx = p.x - a.x,
      dy = p.y - a.y;
    if (d.move) {
      if (e.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      if (length(a, p) > 2 / zoom() || items !== d.before) {
        if (d.copies) {
          selected = new Set(d.copies.map((s) => s.id));
          items = [...d.before, ...d.copies.map((s) => translate(s, dx, dy))];
        } else
          items = d.before.map((s) =>
            selected.has(s.id) ? translate(d.originals.get(s.id), dx, dy) : s,
          );
      }
    } else if (d.resize) {
      if (length(a, p) < 2 / zoom() && items === d.before) return;
      items = d.before.map((s) => (s === d.resize ? resized(s, p, e) : s));
    } else if (d.tool === "erase") {
      const s = hit(p);
      if (s) selected.add(s.id);
    } else if (d.shape) {
      const s = d.shape;
      if (s.points) {
        if (length(s.points.at(-1), p) < 1 / zoom()) return;
        s.points.push(p);
        Object.assign(
          s,
          box(
            { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y) },
            { x: Math.max(s.x + s.w, p.x), y: Math.max(s.y + s.h, p.y) },
          ),
        );
      } else {
        if (e.shiftKey) {
          if (linear(s)) {
            constrain(a, p);
          } else {
            const r = Math.max(Math.abs(dx), Math.abs(dy));
            p.x = a.x + (dx < 0 ? -r : r);
            p.y = a.y + (dy < 0 ? -r : r);
          }
        }
        Object.assign(
          s,
          box(e.altKey && !linear(s) ? { x: 2 * a.x - p.x, y: 2 * a.y - p.y } : a, p),
        );
        if (linear(s)) {
          s.b = p;
          d.target = s.kind === "arrow" && !e.metaKey && !e.ctrlKey && snap(p, s.start);
          s.end = d.target?.id;
        }
      }
    }
    queue();
  };
  function cancel() {
    if (!gesture) return;
    items = gesture.before;
    selected = gesture.selection;
    gesture = null;
    render();
  }
  surface.onpointercancel = cancel;
  surface.onpointerup = (e) => {
    const d = gesture;
    if (!d || d.board || e.pointerId !== d.id) return;
    gesture = null;
    if (d.tool === "erase") {
      remove();
      return;
    }
    if (d.shape) {
      items = d.before;
      if (Math.hypot(d.shape.w, d.shape.h) * zoom() > 3) {
        if (d.shape.kind === "pen" || locked) {
          selected.clear();
          change([...items, d.shape], items, true, [d.shape]);
        } else add([d.shape]);
      } else render();
    } else if (items !== d.before) change(items, d.before);
    else render();
  };
  async function images(files, p = mid()) {
    const list = [];
    for (const file of files) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) continue;
      try {
        const bitmap = await createImageBitmap(file),
          c = document.createElement("canvas");
        const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
        c.width = Math.max(1, Math.round(bitmap.width * scale));
        c.height = Math.max(1, Math.round(bitmap.height * scale));
        c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
        bitmap.close();
        const blob = await new Promise((ok) => c.toBlob(ok, "image/webp", 0.94));
        const src = await new Promise((ok, fail) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result);
          reader.onerror = fail;
          reader.readAsDataURL(blob);
        });
        const k =
          Math.min(
            1,
            (dialog.clientWidth * 0.55) / c.width,
            (dialog.clientHeight * 0.55) / c.height,
          ) / zoom();
        const w = c.width * k,
          h = c.height * k,
          offset = (list.length * 28) / zoom();
        list.push({
          ...fresh("image"),
          src,
          x: p.x - w / 2 + offset,
          y: p.y - h / 2 + offset,
          w,
          h,
        });
      } catch {
        notify("Couldn’t open " + file.name);
      }
    }
    if (list.length) add(list);
  }
  file.onchange = () => {
    images([...file.files]);
    file.value = "";
  };
  surface.ondragover = (e) => e.preventDefault();
  surface.ondrop = (e) => {
    e.preventDefault();
    images([...e.dataTransfer.files], point(e));
  };
  dialog.addEventListener("paste", (e) => {
    if (!active() || textEditor || !e.clipboardData.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    images([...e.clipboardData.files]);
  });
  async function png() {
    const list = selected.size ? chosen() : items;
    const b = extent(list),
      w = b.w + 48,
      h = b.h + 48;
    const scale = Math.min(2, 1920 / Math.max(w, h));
    const out = svg("svg", {
      width: Math.ceil(w * scale),
      height: Math.ceil(h * scale),
      viewBox: [b.x - 24, b.y - 24, w, h].join(" "),
    });
    for (const s of list) out.append(nodes.get(s.id)?.node.cloneNode(true) ?? path(resolve(s)));
    const img = new Image();
    img.src =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(new XMLSerializer().serializeToString(out));
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.fillStyle = getComputedStyle(dialog).getPropertyValue("--bg").trim();
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return new Promise((ok) => c.toBlob(ok));
  }
  function close() {
    showOptions(false);
    if (active() && dialog.open) board.focus({ preventScroll: true });
    cancel();
    textEditor?.blur();
    selected.clear();
    gridIds.clear();
    space = false;
    surface.hidden = bar.hidden = true;
    dialog.classList.remove("drawing");
    handles();
    controls();
  }
  async function toggle() {
    if (active()) return close();
    await open();
    if (!dialog.open) return;
    surface.hidden = bar.hidden = false;
    dialog.classList.add("drawing");
    pick(selected.size || gridIds.size ? "select" : tool);
  }
  bar.onpointerdown = (e) => e.stopPropagation();
  bar.onchange = (e) => {
    const k = e.target.dataset.prop;
    if (k) restyle({ [k]: e.target.value });
    if (e.target.type === "color") restyle({ color: e.target.value });
    surface.focus({ preventScroll: true });
  };
  bar.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { tool: id, cmd, colorInk } = b.dataset;
    if (cmd === "style") return showOptions(options.hidden);
    if (!options.contains(b)) showOptions(false);
    const { style: prop, value } = b.dataset;
    if (prop) restyle({ [prop]: prop === "size" ? Number(value) : value });
    if (id) pick(id);
    if (colorInk) restyle({ color: colorInk });
    if (cmd === "swap") restyle({ startHead: style.endHead, endHead: style.startHead });
    if (cmd === "undo") history(undo, redo);
    if (cmd === "redo") history(redo, undo);
    if (cmd === "group") group();
    if (cmd === "front" || cmd === "back") reorder(cmd === "front");
    if (cmd === "delete") {
      showOptions(false);
      remove();
      surface.focus({ preventScroll: true });
    }
    if (cmd === "lock") {
      locked = !locked;
      controls();
    }
    if (cmd === "done") close();
    if (cmd === "share") share(b, png, extent(selected.size ? chosen() : items), close);
  };
  function key(e) {
    if (active() && !options.hidden && e.key === "Escape") {
      showOptions(false);
      styleButton.focus({ preventScroll: true });
      return true;
    }
    if (!active() || textEditor || e.target.closest("input,textarea,select,.ctx")) return false;
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    if (gesture && k !== "escape") return true;
    if (k === "escape") {
      if (gesture) cancel();
      else if (clearSelection()) {
        pick("select");
      } else close();
    } else if (mod && e.altKey && e.code === "KeyC" && selected.size) {
      copiedStyle = styleOf(chosen().at(-1));
      notify("Drawing style copied");
    } else if (mod && e.altKey && e.code === "KeyV" && copiedStyle) {
      restyle(copiedStyle);
    } else if (mod && k === "z") {
      if (e.shiftKey) history(redo, undo);
      else history(undo, redo);
    } else if (mod && k === "d") duplicate();
    else if (mod && k === "g") group();
    else if (mod && (k === "[" || k === "]")) reorder(k === "]");
    else if (mod && k === "a") {
      gridIds.clear();
      selected = new Set(items.map((s) => s.id));
      pick("select");
    } else if (mod) return false;
    else if (k === "q") {
      locked = !locked;
      controls();
    } else if (k === "backspace" || k === "delete") remove();
    else if (k === " ") {
      space = true;
      controls();
    } else if (k.startsWith("arrow") && selected.size) {
      const step = e.shiftKey ? 10 : 1;
      const dx = k === "arrowleft" ? -step : k === "arrowright" ? step : 0;
      const dy = k === "arrowup" ? -step : k === "arrowdown" ? step : 0;
      change(items.map((s) => (selected.has(s.id) ? translate(resolve(s), dx, dy) : s)));
    } else {
      const id =
        (/^[0-9]$/.test(k) ? Object.keys(tools)["1234567890".indexOf(k)] : null) ||
        Object.keys(tools).find((t) => tools[t][1].toLowerCase() === k);
      if (!id) return false;
      pick(id);
    }
    return true;
  }
  function release() {
    if (space) {
      space = false;
      controls();
    }
  }
  window.addEventListener("keyup", (e) => {
    if (e.key === " ") release();
  });
  window.addEventListener("blur", () => {
    release();
    cancel();
  });
  return {
    open,
    toggle,
    close,
    active,
    key,
    placeLabel,
    viewport,
    boardGesture,
    clearSelection,
    panning: () => space,
    selectedGridAt(e) {
      if (!gridIds.size) return;
      const p = point(e);
      return targets().findLast((b) => gridIds.has(b.id) && inside(b, p))?.id;
    },
    async drop(files, event) {
      const at = point(event);
      await open();
      if (!dialog.open) return;
      if (!active()) await toggle();
      await images(files, at);
    },
    focus: () => (textEditor || surface).focus({ preventScroll: true }),
    bounds: () => extent(items),
    has: () => items.length > 0,
    skipped: () => skipped,
    layout() {
      if (connectors.length && items.length >= 500) queue();
      else for (const s of connectors) sync(s);
      if (active() || gridIds.size || selected.size) handles();
    },
    zoom() {
      if (gridIds.size || selected.size) handles();
    },
  };
}

// Target an explicit composer draft, even when other inline chats are mounted.
// Match T3's screenshot attachments and leave sending to the user.
export async function attachDrawing(api, target, blob) {
  if (!target || !blob?.size) throw Error("No drawing or draft available.");
  const drafts = api.composerDrafts();
  const file = new File([blob], "Drawing.png", { type: "image/png" });
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const info = {
    id: crypto.randomUUID(),
    name: file.name,
    sizeBytes: file.size,
    mimeType: file.type,
  };
  const image = { ...info, type: "image", previewUrl: dataUrl, file };
  if (!drafts.addImages(target, [image]).includes(image.id))
    throw Error("The draft rejected this drawing. Check for duplicates or a full draft.");
  await drafts.appendPersistedAttachments(target, [image], [{ ...info, dataUrl }]);
}
