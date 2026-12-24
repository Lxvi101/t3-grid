// Drawing on the Fleet canvas: tools, gestures, text and the toolbar, modeled
// on Slay's whiteboard. Objects live in a Scene (ink.js) in board coordinates.
//
// Two rules keep ink from being lost:
// - Only Escape throws away what is being drawn. Every other way a gesture
//   can end (focus, a cancelled pointer, Done, a reload) keeps it.
// - What is on screen is painted from the scene, never from the save. A save
//   that fails is retried by inkstore.js until it works.
import { inkStore } from "./inkstore.js";
import {
  alignOf,
  arranged,
  around,
  box,
  center,
  decode,
  encode,
  FAMILIES,
  familyOf,
  fitted,
  flipped,
  fontOf,
  HEADS,
  inked,
  inside,
  isShape,
  labelSize,
  labelWidth,
  layout,
  length,
  linear,
  lineHeight,
  middle,
  overlaps,
  Painter,
  remeasure,
  rotated,
  route,
  scaled,
  Scene,
  shapes,
  shift,
  snapEdges,
  tone,
  turn,
  union,
  weightOf,
} from "./ink.js";

// Toolbar icons from Lucide (ISC License, Copyright (c) Lucide Icons and
// Contributors), as in Slay.
const ICONS = {
  select: '<path d="M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  pen: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  erase: '<path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"/><path d="m5.082 11.09 8.828 8.828"/>',
  arrow: '<path d="M7 7h10v10M7 17 17 7"/>',
  text: '<path d="M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6"/>',
  note: '<path d="M21 9a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 15 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z"/><path d="M15 3v5a1 1 0 0 0 1 1h5"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  rect: '<rect width="18" height="18" x="3" y="3" rx="2"/>',
  ellipse: '<circle cx="12" cy="12" r="10"/>',
  triangle: '<path d="M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>',
  diamond: '<path d="M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0Z"/>',
  hexagon: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"/>',
  line: '<path d="M5 19 19 5"/>',
  highlight: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  laser: '<path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  lock: '<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>',
  unlock: '<circle cx="12" cy="16" r="1"/><rect x="3" y="10" width="18" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 9.33-2.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  trash: '<path d="M10 11v6M14 11v6M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  swap: '<path d="M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4"/>',
  left: '<path d="M21 5H3M15 12H3M17 19H3"/>',
  center: '<path d="M21 5H3M17 12H7M19 19H5"/>',
  right: '<path d="M21 5H3M21 12H9M21 19H7"/>',
};
const icon = (body, attrs = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${attrs}>${ICONS[body] || body}</svg>`;

const TOOLS = {
  select: ["Select", "V"],
  hand: ["Hand", "H"],
  pen: ["Draw", "D"],
  erase: ["Eraser", "E"],
  arrow: ["Arrow", "A"],
  text: ["Text", "T"],
  note: ["Note", "N"],
  image: ["Insert image", "I"],
  rect: ["Rectangle", "R"],
  ellipse: ["Ellipse", "O"],
  triangle: ["Triangle", ""],
  diamond: ["Diamond", ""],
  hexagon: ["Hexagon", ""],
  star: ["Star", ""],
  line: ["Line", "L"],
  highlight: ["Highlighter", "⇧D"],
  laser: ["Laser pointer", "K"],
};
const DOCK = ["select", "hand", "pen", "erase", "arrow", "text", "note", "image"];
const MORE = Object.keys(TOOLS).filter((t) => !DOCK.includes(t));
const KEYS = { p: "pen", b: "pen", x: "pen" };
for (const [id, [, key]] of Object.entries(TOOLS)) if (key.length === 1) KEYS[key.toLowerCase()] = id;
const COLORS = {
  "#1d1d1d": "Black",
  "#9fa8b2": "Grey",
  "#e085f4": "Light violet",
  "#ae3ec9": "Violet",
  "#4263eb": "Blue",
  "#4dabf7": "Light blue",
  "#f5aa46": "Yellow",
  "#e86815": "Orange",
  "#099268": "Green",
  "#4cb05e": "Light green",
  "#ff7373": "Light red",
  "#e03131": "Red",
};
const SIZES = [2, 3.5, 5, 7];
const HANDLE = "#2f80ed";
const uid = () => crypto.randomUUID();
const PREFS = "fleet.ink.style";

const pair = (outer, inner = "") =>
  `<rect x="7" y="3" width="14" height="14" rx="1"/><rect x="3" y="7" width="14" height="14" rx="1" ${outer}/>${inner}`;
const ring = (dash, width = 2.4) =>
  `<circle cx="12" cy="12" r="8" stroke-width="${width}" stroke-dasharray="${dash}"/>`;
const marker = (head) =>
  '<path d="M3 12H20"/>' +
  {
    none: "",
    arrow: '<path d="M13 6L20 12 13 18"/>',
    triangle: '<path d="M12 6L20 12 12 18Z" fill="currentColor"/>',
    dot: '<circle cx="16" cy="12" r="4.5" fill="currentColor"/>',
    diamond: '<path d="M20 12L14 6 8 12 14 18Z" fill="currentColor"/>',
    bar: '<path d="M20 6V18"/>',
    square: '<path d="M10 7H20V17H10Z" fill="currentColor"/>',
    inverted: '<path d="M20 6L13 12 20 18"/>',
  }[head];
const button = (attrs, label, body, tip = label) =>
  `<button type="button" ${attrs} aria-label="${label}" title="${tip}">${body}</button>`;
const choice = (prop, name, list) =>
  `<div class="ink-row" role="group" aria-label="${name}" data-choice="${prop}">${list
    .map(([value, label, body]) => button(`data-style="${prop}" data-value="${value}"`, label, body))
    .join("")}</div>`;
const toolButton = (id) => {
  const [label, key] = TOOLS[id];
  return button(`data-tool="${id}"`, label, icon(id), key ? `${label} (${key})` : label);
};
const MARKUP = `
  <div class="ink-panel ink-bar" role="toolbar" aria-label="Drawing">
    ${button('data-cmd="undo"', "Undo drawing", icon("undo"), "Undo (⌘Z)")}
    ${button('data-cmd="redo"', "Redo drawing", icon("redo"), "Redo (⇧⌘Z)")}
    ${button('data-cmd="delete"', "Delete selected", icon("trash"), "Delete (⌫)")}
    ${button('data-cmd="duplicate"', "Duplicate", icon("copy"), "Duplicate (⌘D)")}
    ${button('data-cmd="panel" aria-expanded="false" aria-controls="ink-styles"', "Drawing style", '<span class="ink-swatch"></span>')}
    <i></i>
    <button type="button" data-cmd="retry" class="ink-unsaved" title="Fleet keeps trying. Click to try now." hidden>Not saved yet</button>
    <button type="button" data-cmd="share" title="Attach the selected drawing to a draft">To agent</button>
    <button type="button" data-cmd="done" title="Exit drawing mode (Esc)">Done</button>
  </div>
  <div class="ink-panel ink-styles" id="ink-styles" role="group" aria-label="Styles">
    <div class="ink-row" role="group" aria-label="Color" data-choice="color">${Object.entries(COLORS)
      .map(([color, name]) =>
        button(`data-style="color" data-value="${color}"`, name, `<span class="ink-swatch" data-swatch="${color}"></span>`),
      )
      .join("")}</div>
    <div class="ink-mixer">
      <input type="color" aria-label="Custom color" title="Custom color">
      <input type="range" min="10" max="100" step="5" aria-label="Opacity" title="Opacity">
    </div>
    <hr>
    <div data-choice="connector">
      <div class="ink-row" role="group" aria-label="Path">
        ${[
          ["round", "Rounded", "M3 18Q10 -2 21 14"],
          ["sharp", "Sharp", "M3 18L11 6L21 14"],
          ["elbow", "Elbow", "M3 18V13Q3 10 6 10H18Q21 10 21 7V5"],
        ]
          .map(([value, label, d]) => button(`data-style="route" data-value="${value}"`, label, icon(`<path d="${d}"/>`)))
          .join("")}
        ${button('data-cmd="swap"', "Swap arrowheads", icon("swap"))}
      </div>
      <div class="ink-ends">
        ${button('data-end="startHead" aria-expanded="false"', "Start arrowhead", "")}
        ${button('data-end="endHead" aria-expanded="false"', "End arrowhead", "")}
      </div>
      <div class="ink-row ink-heads" role="group" aria-label="Arrowheads" hidden>
        ${HEADS.map((head) => button(`data-head="${head}"`, head[0].toUpperCase() + head.slice(1) + " head", icon(marker(head)))).join("")}
      </div>
    </div>
    ${choice("fill", "Fill", [
      ["none", "No fill", icon(pair(""))],
      ["paper", "Background fill", icon(pair('fill="currentColor" fill-opacity=".14"'))],
      ["solid", "Semi-solid fill", icon(pair('fill="currentColor" fill-opacity=".5"'))],
      ["hachure", "Pattern fill", icon(pair("", '<path d="M4 13l5-5m-5 10 10-10m-7 12 9-9m-4 9 4-4" stroke-width="1.3"/>'))],
    ])}
    ${choice("stroke", "Stroke", [
      ["rough", "Hand-drawn", icon(ring("", 2.6) + '<ellipse cx="11" cy="11.5" rx="8.2" ry="7.5" stroke-width="1.6"/>')],
      ["dash", "Dashed", icon(ring("4 4.38"))],
      ["dot", "Dotted", icon(ring(".35 4.22"))],
      ["clean", "Clean", icon(ring(""))],
    ])}
    ${choice("size", "Size", SIZES.map((v, i) => [v, ["Small", "Medium", "Large", "Extra large"][i], `<b>${["S", "M", "L", "XL"][i]}</b>`]))}
    ${choice("corners", "Corners", [
      ["round", "Rounded corners", icon('<path d="M4 20V12a8 8 0 0 1 8-8h8"/>')],
      ["sharp", "Sharp corners", icon('<path d="M4 20V4h16"/>')],
    ])}
    <div data-choice="text">
      <hr>
      ${choice("family", "Font", [
        ["draw", "Handwritten"],
        ["sans", "Sans-serif"],
        ["serif", "Serif"],
        ["mono", "Monospace"],
      ].map(([value, label]) => [value, label, `<b style='font-family:${FAMILIES[value]}'>Aa</b>`]))}
      ${choice("align", "Align text", [
        ["left", "Align left", icon("left")],
        ["center", "Align center", icon("center")],
        ["right", "Align right", icon("right")],
      ])}
    </div>
  </div>
  <div class="ink-dock">
    ${button('data-cmd="lock" class="ink-panel ink-lock" aria-pressed="false"', "Lock tool", icon("unlock"), "Keep drawing with this tool (Q)")}
    <div class="ink-panel ink-tools" role="toolbar" aria-label="Drawing tools">
      ${DOCK.map(toolButton).join("")}
      <span class="ink-slot"></span>
      ${button('data-cmd="more" aria-expanded="false" aria-controls="ink-more"', "More tools", icon("up"))}
    </div>
    <div class="ink-panel ink-more" id="ink-more" hidden>${MORE.map(toolButton).join("")}</div>
  </div>`;

export function drawing({
  dialog,
  board,
  view,
  pan = () => {},
  targets,
  boxOf,
  notify,
  share,
  hideEmpty,
  onLoad,
}) {
  // Finished objects are painted once on a canvas inside the board, a little
  // larger than the window, so panning only moves it. Whatever changes under
  // the pointer is on a second canvas over the window.
  const layer = (name) => {
    const c = document.createElement("canvas");
    c.className = name;
    c.width = c.height = 1;
    c.setAttribute("aria-hidden", "true");
    return c;
  };
  const art = layer("ink-art"),
    overlay = layer("ink-overlay");
  board.append(art);
  const surface = document.createElement("div");
  surface.className = "ink-input";
  surface.hidden = true;
  surface.tabIndex = -1;
  surface.setAttribute("role", "application");
  surface.setAttribute("aria-label", "Drawing canvas");
  board.after(overlay, surface);
  const ui = document.createElement("div");
  ui.className = "ink-ui";
  ui.hidden = true;
  ui.innerHTML = MARKUP;
  dialog.append(ui);
  const $ = (selector) => ui.querySelector(selector),
    $$ = (selector) => ui.querySelectorAll(selector);
  const trigger = dialog.querySelector("[data-action=ink]");
  const file = document.createElement("input");
  file.type = "file";
  file.multiple = true;
  file.accept = "image/png,image/jpeg,image/webp";

  const scene = new Scene((id) => boxOf(id));
  const painter = new Painter(scene, () => queue());
  const store = inkStore({
    onStatus(status) {
      const failing = status === "failing";
      $("[data-cmd=retry]").hidden = !failing;
      if (failing) notify("Drawings aren’t saving yet. Fleet keeps trying, so leave this window open.");
    },
  });
  let selected = new Set(),
    // Cards selected together with drawings.
    gridIds = new Set(),
    tool = "pen",
    slot = "rect",
    locked = false,
    space = false,
    gesture = null,
    editor = null,
    laser = [],
    guides = [],
    clipboard = null,
    copiedStyle = null,
    pointer = null,
    choosing = null,
    undo = [],
    redo = [],
    top = 0,
    skipped = 0;
  const style = {
    color: "#1d1d1d",
    size: 3.5,
    stroke: "rough",
    fill: "none",
    opacity: 1,
    corners: "round",
    route: "round",
    startHead: "none",
    endHead: "arrow",
    // Text on its own is set in the system font, labels in the drawn one.
    family: "draw",
    align: "center",
    textFamily: "sans",
    textAlign: "left",
    font: 24,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS) || "{}");
    for (const k in style) if (typeof saved[k] === typeof style[k]) style[k] = saved[k];
  } catch {}
  const active = () => !ui.hidden;
  const zoom = () => view().z;
  const at = (e) => {
    const { x, y, z } = view();
    return { x: (e.clientX - x) / z, y: (e.clientY - y) / z };
  };
  const mid = () => at({ clientX: W / 2, clientY: H / 2 });
  const light = () => dialog.dataset.theme === "light";
  const chosen = () =>
    Array.from(selected, (id) => scene.get(id))
      .filter(Boolean)
      .sort((a, b) => a.order - b.order);
  const frozen = { has: (id) => !!scene.get(id)?.locked };
  const members = (s) => (s.group ? scene.list().filter((o) => o.group === s.group) : [s]);

  // Painting.
  const PAD = 192;
  let W = 0,
    H = 0,
    frame = 0,
    stale = true,
    added = [],
    painted = null,
    blank = true,
    rest = 0,
    cost = 0;
  const ratio = () => window.devicePixelRatio || 1;
  function queue(everything = true) {
    if (everything) stale = true;
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function tick() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (stale || !covers()) paintArt();
    else if (added.length) {
      // New objects are on top of the rest: add them to what is there.
      painter.paint(art.getContext("2d"), added, look());
      added = [];
    }
    paintOverlay();
  }
  const look = () => ({
    z: zoom(),
    light: light(),
    faded: gesture?.erased,
    hidden: editor && !editor.fresh ? editor.s.id : null,
  });
  function covers() {
    const { x, y, z } = view(),
      p = painted;
    if (!p) return !scene.size;
    // Repaint shortly before the window reaches the canvas's edge.
    return (
      p.z === z && p.w === W && p.h === H && p.dpr === ratio() &&
      Math.abs(x - p.x) < PAD - 40 && Math.abs(y - p.y) < PAD - 40
    );
  }
  // Does the canvas still fill the window, if at another zoom?
  function reaches() {
    const { x, y, z } = view(),
      a = painted?.area;
    return a && -x / z > a.x && -y / z > a.y && (W - x) / z < a.x + a.w && (H - y) / z < a.y + a.h;
  }
  function paintArt() {
    if (!W || !H) return;
    const start = performance.now();
    stale = false;
    added = [];
    if (!scene.size) {
      if (painted) art.width = art.height = 1;
      painted = null;
      return;
    }
    const { x, y, z } = view(),
      w = W + 2 * PAD,
      h = H + 2 * PAD,
      // Stay well inside the size a canvas can have, on any display.
      scale = Math.min(ratio(), Math.sqrt(48e6 / (w * h))),
      pw = Math.round(w * scale),
      ph = Math.round(h * scale);
    if (art.width !== pw || art.height !== ph) {
      art.width = pw;
      art.height = ph;
      art.style.width = w + "px";
      art.style.height = h + "px";
    }
    const area = { x: (-x - PAD) / z, y: (-y - PAD) / z, w: w / z, h: h / z };
    art.style.transform = `translate(${area.x}px,${area.y}px) scale(${1 / z})`;
    const c = art.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, pw, ph);
    c.setTransform(scale * z, 0, 0, scale * z, -area.x * scale * z, -area.y * scale * z);
    painter.paint(c, scene.query(area), look());
    painted = { x, y, z, w: W, h: H, dpr: ratio(), area };
    cost = performance.now() - start;
  }
  // A canvas that lost its pixels, after a GPU reset for example, is repainted.
  for (const c of [art, overlay]) c.addEventListener("contextrestored", () => queue());
  new MutationObserver(() => {
    queue();
    controls();
  }).observe(dialog, { attributeFilter: ["data-theme"] });
  function measure() {
    W = dialog.clientWidth;
    H = dialog.clientHeight;
  }
  new ResizeObserver(() => {
    measure();
    if (W && H) queue();
  }).observe(dialog);
  // The camera moved. The overlay is repainted now, to move with the board.
  function viewport() {
    if (!W) measure();
    if (!covers()) {
      // The canvas zooms with the board. With thousands of objects in view,
      // sharpen it once the zoom pauses instead of on every step.
      clearTimeout(rest);
      if (cost > 7 && !stale && reaches()) rest = setTimeout(queue, 90);
      else queue();
    } else if (painted) {
      // Settle on whole pixels once the board stops, so ink stays sharp.
      const { x, y } = view(),
        off = (v) => Math.abs(v * ratio() - Math.round(v * ratio())) > 0.02;
      clearTimeout(rest);
      if (off(x - painted.x) || off(y - painted.y)) rest = setTimeout(queue, 160);
    }
    paintOverlay();
  }
  function paintOverlay() {
    const d = gesture;
    if (
      !W || !(d?.draft || d?.marquee || d?.target || selected.size || gridIds.size || laser.length || guides.length)
    ) {
      // Give the memory back outside drawing mode.
      if (!active()) {
        if (overlay.width > 1) overlay.width = overlay.height = 1;
      } else if (!blank) {
        const c = overlay.getContext("2d");
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, overlay.width, overlay.height);
      }
      blank = true;
      return;
    }
    blank = false;
    const { x, y, z } = view(),
      dpr = ratio(),
      pw = Math.round(W * dpr),
      ph = Math.round(H * dpr),
      c = overlay.getContext("2d");
    if (overlay.width !== pw || overlay.height !== ph) {
      overlay.width = pw;
      overlay.height = ph;
    } else {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, pw, ph);
    }
    c.setTransform(dpr * z, 0, 0, dpr * z, dpr * x, dpr * y);
    if (d?.draft) painter.paint(c, [d.draft], look());
    paintLaser(c, z);
    c.lineWidth = 1.25 / z;
    c.strokeStyle = HANDLE;
    c.fillStyle = HANDLE + "1c";
    const outline = (b, pad = 0, fill) => {
      if (fill) c.fillRect(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad);
      c.strokeRect(b.x - pad, b.y - pad, b.w + 2 * pad, b.h + 2 * pad);
    };
    if (d?.target) outline(d.target, 4 / z, true);
    if (d?.marquee) outline(d.marquee, 0, true);
    if (gridIds.size) {
      const boxes = targets().filter((b) => gridIds.has(b.id));
      if (boxes.length > 100) outline(union(boxes), 5 / z);
      else for (const b of boxes) outline(b, 5 / z);
    }
    paintSelection(c, z, outline);
    if (guides.length) {
      c.strokeStyle = "#e34979";
      c.lineWidth = 1 / z;
      c.beginPath();
      if (guides[0] != null) {
        c.moveTo(guides[0], -y / z);
        c.lineTo(guides[0], (H - y) / z);
      }
      if (guides[1] != null) {
        c.moveTo(-x / z, guides[1]);
        c.lineTo((W - x) / z, guides[1]);
      }
      c.stroke();
    }
  }
  function paintSelection(c, z, outline) {
    const list = chosen();
    if (!list.length || editor) return;
    const f = framed(list);
    c.save();
    if (f.angle) {
      const m = center(f);
      c.translate(m.x, m.y);
      c.rotate(f.angle);
      c.translate(-m.x, -m.y);
    }
    if (list.some((s) => s.locked)) c.setLineDash([5 / z, 4 / z]);
    if (list.length > 1 && list.length <= 100) {
      c.save();
      c.globalAlpha = 0.55;
      for (const s of list) outline(scene.box(s));
      c.restore();
    }
    const one = list.length === 1 && linear(list[0]);
    if (!one || !active() || gridIds.size) outline(f, one ? 4 / z : 0);
    c.restore();
    c.setLineDash([]);
    for (const h of handles()) {
      c.fillStyle = h.insert != null ? HANDLE : "white";
      c.beginPath();
      if (h.corner != null) {
        c.save();
        c.translate(h.x, h.y);
        c.rotate(f.angle || 0);
        c.rect(-4 / z, -4 / z, 8 / z, 8 / z);
        c.restore();
      } else c.arc(h.x, h.y, (h.insert != null ? 4 : h.turn ? 4.5 : 5) / z, 0, 2 * Math.PI);
      c.fill();
      c.stroke();
    }
  }
  const FADE = 650;
  function paintLaser(c, z) {
    if (!laser.length) return;
    const now = performance.now();
    laser = laser.filter((p) => now - p.t < FADE);
    c.save();
    c.lineCap = c.lineJoin = "round";
    c.strokeStyle = "#ff3b4e";
    for (let i = 1; i < laser.length; i++) {
      const a = laser[i - 1],
        b = laser[i];
      if (a.run !== b.run) continue;
      const left = 1 - (now - b.t) / FADE;
      c.globalAlpha = 0.9 * left;
      c.lineWidth = (2 + 3 * left) / z;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
    c.restore();
    if (laser.length) queue(false);
  }

  // Changes. Undo keeps only the objects a change touched, so it can't bring
  // back an old version of anything else on the board.
  const LIMIT = 200;
  function inverse(set, remove) {
    const back = { set: [], remove: [] };
    for (const id of new Set([...set.map((s) => s.id), ...remove])) {
      const s = scene.get(id);
      if (s) back.set.push(s);
      else back.remove.push(id);
    }
    return back;
  }
  function write({ set, remove }) {
    const above = !remove.length && set.every((s) => !scene.has(s.id) && s.order >= top);
    for (const s of set) top = Math.max(top, s.order);
    scene.apply({ set, remove });
    if (above && !stale) added.push(...set);
    else stale = true;
    queue(false);
    store.write(set.map(encode), remove);
    for (const id of selected) if (!scene.has(id)) selected.delete(id);
    if (set.length) hideEmpty(true);
    controls();
  }
  function commit(set, remove = [], record = true) {
    remove = remove.filter((id) => scene.has(id));
    // Arrows stay when what they point at is deleted, ending where they did.
    const gone = new Set(remove),
      all = new Map(set.map((s) => [s.id, s]));
    for (const id of gone)
      for (const link of scene.links.get(id) || []) {
        if (gone.has(link)) continue;
        const s = scene.resolve(all.get(link) ?? scene.get(link));
        all.set(link, {
          ...s,
          start: gone.has(s.start) ? null : s.start,
          end: gone.has(s.end) ? null : s.end,
        });
      }
    set = [...all.values()];
    if (!set.length && !remove.length) return;
    if (record) {
      undo.push(inverse(set, remove));
      if (undo.length > LIMIT) undo.shift();
    }
    redo = [];
    write({ set, remove });
  }
  function history(from, to) {
    settle();
    const change = from.pop();
    if (!change) return;
    to.push(inverse(change.set, change.remove));
    write(change);
  }
  function fresh(kind) {
    const { textFamily, textAlign, font, family, align, ...look } = style;
    const s = { ...look, kind, id: uid(), order: Math.floor(top) + 1, seed: 1 + Math.floor(Math.random() * 2 ** 31) };
    if (kind === "text") Object.assign(s, { text: "", font, family: textFamily, align: textAlign });
    else if (isShape(s)) Object.assign(s, { family, align });
    return s;
  }
  function select(list) {
    selected = new Set(list.map((s) => s.id));
    gridIds = new Set();
    queue(false);
    controls();
  }
  // Put new objects on the board, selected and ready to move.
  function add(list) {
    commit(list);
    if (!locked) tool = "select";
    select(list);
    surface.focus({ preventScroll: true });
  }
  const loose = () => chosen().filter((s) => !s.locked);
  const remove = () => commit([], loose().map((s) => s.id));
  function clearSelection() {
    if (!gridIds.size && !selected.size) return false;
    gridIds = new Set();
    selected = new Set();
    queue(false);
    controls();
    return true;
  }
  const grouped = () => {
    const list = chosen();
    return list.length > 1 && !!list[0].group && list.every((s) => s.group === list[0].group);
  };
  function group(apart = grouped()) {
    if (selected.size < 2 && !apart) return;
    const id = apart ? null : uid();
    commit(chosen().map((s) => ({ ...s, group: id })));
  }
  function reorder(front, step) {
    const list = chosen();
    if (!list.length) return;
    const others = scene.list().filter((s) => !selected.has(s.id));
    let low, high;
    if (step) {
      // Past the next object that overlaps the selection.
      const b = scene.extent(list),
        near = others.filter((s) => overlaps(scene.box(s), b));
      const next = front
        ? near.find((s) => s.order > list.at(-1).order)
        : near.findLast((s) => s.order < list[0].order);
      if (!next) return;
      const i = others.indexOf(next);
      low = front ? next.order : (others[i - 1]?.order ?? next.order - 2);
      high = front ? (others[i + 1]?.order ?? next.order + 2) : next.order;
    } else {
      low = front ? (others.at(-1)?.order ?? 0) : (others[0]?.order ?? 0) - list.length - 1;
      high = low + list.length + 1;
    }
    commit(list.map((s, i) => ({ ...s, order: low + ((high - low) * (i + 1)) / (list.length + 1) })));
  }
  function copies(list, dx, dy) {
    const ids = new Map(list.map((s) => [s.id, uid()])),
      groups = new Map();
    let order = Math.floor(top);
    return list.map((s) => {
      if (s.group && !groups.has(s.group)) groups.set(s.group, uid());
      // An arrow keeps its attachment to what is copied with it, or to cards.
      const end = (id) => (id ? (ids.get(id) ?? (scene.has(id) ? null : id)) : null);
      const next = { ...shift(scene.resolve(s), dx, dy), id: ids.get(s.id), order: ++order };
      if (s.group) next.group = groups.get(s.group);
      if (linear(s)) Object.assign(next, { start: end(s.start), end: end(s.end) });
      delete next.locked;
      return next;
    });
  }
  const duplicate = (list = chosen(), dx = 22, dy = 22) => {
    if (list.length) add(copies(list, dx, dy));
  };
  function transformAll(change) {
    const list = loose();
    if (!list.length) return;
    commit(list.map((s) => change(s, center(scene.extent(list)))));
  }
  function align(axis, mode, factor) {
    const sets = new Map();
    for (const s of loose()) {
      const key = s.group || s.id;
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(s);
    }
    if (sets.size < 2) return;
    const items = [...sets.values()].map((list) => ({ members: list, box: scene.extent(list) }));
    commit(arranged(items, axis, mode, factor));
  }

  // Style.
  const TEXTUAL = ["text", "note"];
  const kinds = () =>
    selected.size ? [...new Set(chosen().map((s) => (s.highlight ? "highlight" : s.kind)))] : [tool];
  const nearest = (size) => SIZES.reduce((a, b) => (Math.abs(size - a) <= Math.abs(size - b) ? a : b));
  function current() {
    const s = editor?.s ?? chosen()[0];
    if (!s) return tool === "text" ? { ...style, family: style.textFamily, align: style.textAlign, size: sizeOf(style.font) } : style;
    return {
      ...style,
      ...s,
      fill: s.fill === "cross-hatch" ? "hachure" : s.fill,
      family: familyOf(s),
      align: alignOf(s),
      size: s.kind === "text" ? sizeOf(s.font) : s.size,
      corners: s.corners ?? "sharp",
      route: s.route ?? "sharp",
      startHead: s.startHead ?? "none",
      endHead: s.endHead ?? "arrow",
    };
  }
  const sizeOf = (font) => SIZES.reduce((a, b) => (Math.abs(font - fontOf(a)) <= Math.abs(font - fontOf(b)) ? a : b));
  // The parts of a style change that mean something for this object.
  function styled(s, patch) {
    const next = { ...s };
    for (const [k, v] of Object.entries(patch)) {
      if (k === "size" && s.kind === "text") next.font = fontOf(v);
      else if (k === "fill" && (!isShape(s) || s.kind === "note")) continue;
      else if (k === "corners" && s.kind !== "rect") continue;
      else if (["route", "startHead", "endHead"].includes(k) && !linear(s)) continue;
      else if (["family", "align"].includes(k) && !isShape(s) && s.kind !== "text") continue;
      else next[k] = v;
    }
    return s.kind === "text" ? refit(next, s) : next;
  }
  function restyle(patch) {
    Object.assign(style, patch);
    if (patch.family) style.textFamily = patch.family;
    if (patch.align) style.textAlign = patch.align;
    if (patch.size && (tool === "text" || kinds().includes("text"))) style.font = fontOf(patch.size);
    try {
      localStorage.setItem(PREFS, JSON.stringify(style));
    } catch {}
    if (editor) {
      editor.s = styled(editor.s, patch);
      placeText();
    } else if (selected.size) commit(loose().map((s) => styled(s, patch)));
    controls();
  }
  function controls() {
    if (!active()) return;
    const s = current(),
      list = kinds(),
      some = (test) => list.some(test),
      all = tool === "select" && !selected.size;
    const show = (name, on) => ($(`[data-choice=${name}]`).hidden = !on);
    show("connector", some((k) => k === "arrow" || k === "line"));
    show("fill", all || some((k) => shapes.includes(k) && k !== "note"));
    show("stroke", all || some((k) => !["text", "note", "image", "highlight", "laser", "erase", "hand"].includes(k)));
    show("size", !(list.length === 1 && ["image", "laser", "erase", "hand"].includes(list[0])));
    show("corners", some((k) => k === "rect"));
    show("text", !!editor || some((k) => TEXTUAL.includes(k)) || chosen().some((o) => o.text));
    $("[data-end=startHead]").hidden = $("[data-end=endHead]").hidden = $("[data-cmd=swap]").disabled = !some((k) => k === "arrow");
    if (!some((k) => k === "arrow")) choosing = null;
    $(".ink-heads").hidden = !choosing;
    for (const b of $$("[data-end]")) {
      const key = b.dataset.end;
      b.innerHTML = icon(marker(s[key]), key === "startHead" ? 'style="transform:scaleX(-1)"' : "");
      b.setAttribute("aria-expanded", choosing === key);
    }
    for (const b of $$("[data-head]")) b.setAttribute("aria-pressed", !!choosing && s[choosing] === b.dataset.head);
    for (const b of $$("[data-style]")) {
      const { style: prop, value } = b.dataset;
      b.setAttribute("aria-pressed", prop === "size" ? nearest(s.size) === Number(value) : String(s[prop]) === value);
    }
    for (const b of $$("[data-swatch]")) b.style.background = tone(b.dataset.swatch, light());
    $("[data-cmd=panel] .ink-swatch").style.background = tone(s.color, light());
    $("[type=color]").value = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#1d1d1d";
    const range = $("[type=range]");
    range.value = Math.round(s.opacity * 100);
    range.style.setProperty("--at", s.opacity);
    // The last shape picked from the menu stays in the dock.
    const spot = $(".ink-slot");
    if (spot.dataset.shows !== slot) {
      spot.dataset.shows = slot;
      spot.innerHTML = toolButton(slot);
    }
    for (const b of $$("[data-tool]")) b.setAttribute("aria-pressed", b.dataset.tool === tool);
    const lock = $("[data-cmd=lock]");
    lock.setAttribute("aria-pressed", locked);
    lock.innerHTML = icon(locked ? "lock" : "unlock");
    lock.hidden = tool === "select" || tool === "hand";
    const idle = !loose().length;
    for (const [cmd, off] of Object.entries({
      undo: !undo.length,
      redo: !redo.length,
      delete: idle,
      duplicate: !selected.size,
      share: !scene.size,
    }))
      $(`[data-cmd=${cmd}]`).disabled = off;
    trigger.setAttribute("aria-pressed", "true");
    if (!gesture) cursor(pointer);
  }
  function pick(id) {
    settle();
    settleText();
    menu(false);
    if (id === "image") return file.click();
    if (MORE.includes(id)) slot = id;
    tool = id;
    clearSelection();
    controls();
    surface.focus({ preventScroll: true });
  }
  function menu(open) {
    $(".ink-more").hidden = !open;
    $("[data-cmd=more]").setAttribute("aria-expanded", open);
  }
  function panel(open) {
    $(".ink-styles").classList.toggle("open", open);
    $("[data-cmd=panel]").setAttribute("aria-expanded", open);
  }

  // Selection frame and handles.
  function framed(list) {
    const s = list.length === 1 && list[0];
    if (s && s.angle && !linear(s) && s.kind !== "pen") return { x: s.x, y: s.y, w: s.w, h: s.h, angle: s.angle };
    return scene.extent(list);
  }
  const SPOTS = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
  function handles() {
    const list = chosen();
    if (!active() || tool !== "select" || editor || gridIds.size || !list.length || list.some((s) => s.locked)) return [];
    const z = zoom();
    if (list.length === 1 && linear(list[0])) {
      const s = scene.resolve(list[0]);
      const ends = [{ ...s.a, end: "a" }, { ...s.b, end: "b" }];
      if (s.route === "elbow") return ends;
      return [
        ...ends,
        ...(s.bends || []).map((p, bend) => ({ ...p, bend })),
        ...route(s).inserts.map((p, insert) => ({ ...p, insert })),
      ];
    }
    const f = framed(list),
      m = center(f),
      // On something tiny, one handle leaves room to grab the object.
      tiny = Math.max(f.w, f.h) * z < 18;
    const place = (u, v, more) => ({
      ...turn({ x: f.x + u * f.w, y: f.y + v * f.h + (more.turn ? -22 / z : 0) }, m, f.angle),
      ...more,
    });
    if (tiny) return [place(1, 1, { corner: 2 })];
    return [
      ...SPOTS.slice(0, 4).map(([u, v], corner) => place(u, v, { corner })),
      place(0.5, 0, { turn: true }),
    ];
  }
  function handleAt(p) {
    const z = zoom(),
      list = handles(),
      near = list.find((h) => length(h, p) * z < 9);
    if (near || !list.length || list[0].end || list.length === 1) return near;
    // The sides of the frame resize too.
    const f = framed(chosen()),
      q = turn(p, center(f), -(f.angle || 0)),
      reach = 5 / z;
    if (Math.min(f.w, f.h) * z < 24) return null;
    if (q.x > f.x && q.x < f.x + f.w) {
      if (Math.abs(q.y - f.y) < reach) return { corner: 4 };
      if (Math.abs(q.y - f.y - f.h) < reach) return { corner: 6 };
    }
    if (q.y > f.y && q.y < f.y + f.h) {
      if (Math.abs(q.x - f.x - f.w) < reach) return { corner: 5 };
      if (Math.abs(q.x - f.x) < reach) return { corner: 7 };
    }
    return null;
  }
  // The object under the pointer that a drag would move.
  const grab = (p) =>
    scene.hit(p, 6 / zoom(), { skip: frozen, hollow: (s) => selected.has(s.id) });
  function cursor(e) {
    let value = "crosshair";
    if (panning()) value = "grab";
    else if (tool === "text") value = "text";
    else if (tool === "select") {
      const p = e && at(e),
        h = p && handleAt(p);
      if (h?.corner != null) {
        // The arrows turn with a turned object.
        const lean = framed(chosen()).angle || 0,
          base = [45, 135, 45, 135, 90, 0, 90, 0][h.corner],
          turns = Math.round((((base + (lean * 180) / Math.PI) % 180) + 180) / 45) % 4;
        value = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][turns];
      } else if (h) value = "grab";
      else value = p && grab(p) ? "move" : "default";
    }
    if (surface.style.cursor !== value) surface.style.cursor = value;
  }

  // Gestures. `gesture` holds one pointer from down to up. finish() keeps the
  // result; only abort() drops it.
  const panning = () => space || (active() && tool === "hand");
  const capture = (id) => {
    try {
      surface.setPointerCapture(id);
    } catch {}
  };
  surface.onpointerdown = (e) => {
    // A second finger or pen doesn't interrupt the first. The same pointer
    // going down again means its release never arrived: keep what it drew.
    if (gesture && !gesture.board && gesture.id !== e.pointerId) return;
    settle();
    if (e.button !== 0 || panning()) return;
    menu(false);
    const p = at(e),
      z = zoom(),
      typing = !!editor;
    settleText();
    const d = { id: e.pointerId, a: p, b: p, last: e, z, before: [], added: [], prior: new Set(selected), moved: false };
    if (tool === "select") {
      const h = handleAt(p),
        s = h ? null : grab(p);
      // Fleet handles a drag that can span cards: a selection box, or moving
      // a selection that includes cards.
      if (!h && (!s || (gridIds.size && selected.has(s.id)))) return;
      gridIds = new Set();
      if (h) startHandle(d, h);
      else if (!startMove(d, s, e)) {
        e.stopPropagation();
        e.preventDefault();
        return;
      }
    } else if (tool === "text" && typing) {
      // Clicking away from text finishes it. The next click starts another.
      e.stopPropagation();
      e.preventDefault();
      surface.focus({ preventScroll: true });
      return;
    } else {
      gridIds = new Set();
      startTool(d, p, e);
    }
    e.stopPropagation();
    e.preventDefault();
    surface.focus({ preventScroll: true });
    capture(e.pointerId);
    gesture = d;
    queue(false);
    if (d.mode === "erase" && d.erased.size) queue();
    controls();
  };
  function startHandle(d, h) {
    d.handle = h;
    d.before = loose();
    d.frame = framed(d.before);
    d.mode = h.turn ? "turn" : h.corner != null ? "resize" : "point";
  }
  function startMove(d, s, e) {
    const all = members(s);
    if (e.shiftKey && selected.has(s.id)) {
      for (const o of all) selected.delete(o.id);
      queue(false);
      controls();
      return false;
    }
    if (!selected.has(s.id)) {
      if (!e.shiftKey) selected = new Set();
      for (const o of all) selected.add(o.id);
    }
    d.mode = "move";
    d.clicked = !e.shiftKey && s;
    d.before = loose();
    d.frame = scene.extent(d.before);
    return true;
  }
  function startTool(d, p, e) {
    if (tool === "pen" || tool === "highlight") {
      d.mode = "ink";
      d.path = [p];
      d.base = { ...fresh("pen"), ...(tool === "highlight" ? { highlight: true } : {}) };
      d.draft = inked(d.base, d.path);
    } else if (tool === "erase") {
      d.mode = "erase";
      d.erased = new Set();
      sweep(p, p, d.erased);
    } else if (tool === "laser") {
      d.mode = "laser";
      laser.push({ ...p, t: performance.now(), run: d });
    } else if (tool === "arrow" || tool === "line") {
      d.mode = "line";
      const start = tool === "arrow" && !e.metaKey && !e.ctrlKey && attachable(p);
      d.draft = { ...fresh(tool), a: p, b: p, start: start?.id ?? null, end: null };
      d.target = start || null;
    } else {
      // Text is a box too: a click starts a line, a drag sets the width.
      d.mode = "shape";
      d.draft = { ...fresh(tool), ...p, w: 0, h: 0 };
      if (tool === "text") {
        const s = scene.hit(p, 4 / d.z, { skip: frozen });
        d.existing = s?.kind === "text" ? s : null;
      }
    }
  }
  // The smallest object at the end of an arrow, so a frame drawn around
  // cards doesn't take an arrow meant for one of them.
  function attachable(p, exclude) {
    const r = 10 / zoom(),
      ink = scene.near(p, r).filter((s) => !linear(s) && s.kind !== "pen").reverse();
    let best = null;
    for (const s of [...ink, ...targets()])
      if (s.id !== exclude && inside(s, p, r) && !(best && best.w * best.h <= s.w * s.h)) best = s;
    return best;
  }
  function sweep(from, to, ids) {
    const z = zoom(),
      steps = Math.max(1, Math.ceil((length(from, to) * z) / 4));
    const skip = { has: (id) => ids.has(id) || frozen.has(id) };
    let grew = false;
    for (let i = from === to ? 1 : 0; i <= steps; i++) {
      const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
      for (let s; (s = scene.hit(p, 5 / z, { skip })); grew = true)
        for (const o of members(s)) ids.add(o.id);
    }
    return grew;
  }
  surface.onpointermove = (e) => {
    pointer = e;
    const d = gesture;
    if (!d) return editor ? undefined : cursor(e);
    if (d.board || d.id !== e.pointerId) return;
    // The button is up, but its release never arrived.
    if (e.buttons === 0) {
      settle();
      return cursor(e);
    }
    step(e);
  };
  function step(e) {
    const d = gesture,
      p = at(e);
    d.last = e;
    if (d.mode === "ink") {
      draw(d, e);
      return queue(false);
    }
    if (!d.moved && length(p, d.a) * d.z < (d.mode === "erase" || d.mode === "laser" ? 0 : 3)) return;
    d.moved = true;
    const from = d.b;
    d.b = p;
    guides = [];
    if (d.mode === "erase") {
      if (sweep(from, p, d.erased)) queue();
      return;
    }
    if (d.mode === "laser") laser.push({ ...p, t: performance.now(), run: d });
    else if (d.mode === "shape") sizeShape(d, p, e);
    else if (d.mode === "line") pullLine(d, p, e);
    else {
      if (d.mode === "move") live(d, moving(d, p, e));
      else if (d.mode === "turn") live(d, turning(d, p, e));
      else if (d.mode === "resize") live(d, resizing(d, p, e));
      else if (d.mode === "point") live(d, [bending(d, p, e)]);
      edge(d, e);
      return queue();
    }
    edge(d, e);
    queue(false);
  }
  const live = (d, set) => scene.apply({ set });
  // Near the window's edge the board keeps moving under a still pointer.
  let sliding = 0;
  function edge(d, e) {
    if (sliding || d.mode === "laser") return;
    const pull = (v, size) => Math.max(-1, Math.min(1, (Math.max(0, v - size + 26) - Math.max(0, 26 - v)) / 26));
    const dx = pull(e.clientX, W),
      dy = pull(e.clientY, H);
    if (!dx && !dy) return;
    const then = performance.now();
    sliding = requestAnimationFrame((now) => {
      sliding = 0;
      if (gesture !== d) return;
      const by = 0.7 * Math.min(32, Math.max(1, now - then));
      pan(-dx * by, -dy * by);
      step(d.last);
    });
  }
  function draw(d, e) {
    const events = e.getCoalescedEvents?.();
    for (const event of events?.length ? events : [e]) {
      const p = at(event);
      if (e.shiftKey || (e.type === "pointerup" && d.from != null)) {
        // Hold Shift for a straight stretch, in steps of 15°. Points along
        // it keep the pen's smoothing from pulling its ends.
        d.from ??= d.path.length - 1;
        const o = d.path[d.from],
          far = length(o, p),
          angle = (Math.round((Math.atan2(p.y - o.y, p.x - o.x) * 12) / Math.PI) * Math.PI) / 12,
          n = Math.min(400, Math.max(1, Math.ceil((far * d.z) / 8)));
        d.path.length = d.from + 1;
        for (let i = 1; i <= n; i++)
          d.path.push({ x: o.x + (Math.cos(angle) * far * i) / n, y: o.y + (Math.sin(angle) * far * i) / n });
        continue;
      }
      d.from = null;
      if (length(d.path.at(-1), p) * d.z >= 0.75) d.path.push(p);
    }
    d.moved = true;
    d.draft = inked(d.base, d.path);
    // A very long scribble continues as another stroke in the same group, so
    // drawing never slows down and never stops at a limit.
    if (d.path.length > 6000 && d.from == null) {
      const group = (d.base.group ??= uid()),
        end = d.path.at(-1);
      commit([{ ...d.draft, group }]);
      d.base = { ...d.base, id: uid(), order: Math.floor(top) + 1 };
      d.path = [end];
      d.draft = inked(d.base, d.path);
    }
  }
  function sizeShape(d, p, e) {
    let q = p;
    if (e.metaKey || e.ctrlKey) {
      const snap = snapEdges({ ...q, w: 0, h: 0 }, neighbors(), 7 / zoom());
      q = { x: q.x + snap.dx, y: q.y + snap.dy };
      guides = snap.guides;
    }
    let dx = q.x - d.a.x,
      dy = q.y - d.a.y;
    if (e.shiftKey) {
      const r = Math.max(Math.abs(dx), Math.abs(dy));
      dx = dx < 0 ? -r : r;
      dy = dy < 0 ? -r : r;
    }
    const from = e.altKey ? { x: d.a.x - dx, y: d.a.y - dy } : d.a;
    d.draft = { ...d.draft, ...box(from, { x: d.a.x + dx, y: d.a.y + dy }) };
    if (d.draft.kind === "text") d.marquee = { ...d.draft };
  }
  function constrain(o, p) {
    const angle = (Math.round((Math.atan2(p.y - o.y, p.x - o.x) * 12) / Math.PI) * Math.PI) / 12,
      r = length(o, p);
    return { x: o.x + r * Math.cos(angle), y: o.y + r * Math.sin(angle) };
  }
  function pullLine(d, p, e) {
    const s = d.draft;
    if (e.shiftKey) p = constrain(d.a, p);
    d.target = (s.kind === "arrow" && !e.metaKey && !e.ctrlKey && attachable(p, s.start)) || null;
    d.draft = { ...s, b: p, end: d.target?.id ?? null };
  }
  // What a drag can line up with: shapes in view, and cards.
  function neighbors() {
    const { x, y, z } = view(),
      area = { x: -x / z, y: -y / z, w: W / z, h: H / z };
    return [
      ...scene.query(area).filter((s) => !selected.has(s.id) && !linear(s) && s.kind !== "pen").map((s) => scene.box(s)),
      ...targets().filter((b) => overlaps(b, area)),
    ];
  }
  function moving(d, p, e) {
    let dx = p.x - d.a.x,
      dy = p.y - d.a.y;
    const axes = [0, 1].filter((i) => !e.shiftKey || (i ? Math.abs(dy) > Math.abs(dx) : Math.abs(dx) >= Math.abs(dy)));
    if (!axes.includes(0)) dx = 0;
    if (!axes.includes(1)) dy = 0;
    // Option drags a copy and leaves the original.
    if (e.altKey && !d.added.length) {
      scene.apply({ set: d.before });
      d.copies = copies(d.before, 0, 0);
      d.added = d.copies.map((s) => s.id);
      selected = new Set(d.added);
    } else if (!e.altKey && d.added.length) {
      scene.apply({ remove: d.added });
      d.copies = null;
      d.added = [];
      selected = new Set(d.before.map((s) => s.id));
    }
    if (e.metaKey || e.ctrlKey) {
      const f = d.frame,
        snap = snapEdges({ ...f, x: f.x + dx, y: f.y + dy }, neighbors(), 7 / zoom(), axes);
      dx += snap.dx;
      dy += snap.dy;
      guides = snap.guides;
    }
    // An arrow dragged on its own lets go of what it pointed at.
    const ids = new Set((d.copies || d.before).map((s) => s.id));
    return (d.copies || d.before).map((s) => {
      if (!linear(s)) return shift(s, dx, dy);
      const next = shift(d.copies ? s : scene.resolve(s), dx, dy);
      if (!ids.has(s.start)) next.start = null;
      if (!ids.has(s.end)) next.end = null;
      return next;
    });
  }
  function turning(d, p, e) {
    const m = center(d.frame);
    let angle = Math.atan2(p.y - m.y, p.x - m.x) - Math.atan2(d.a.y - m.y, d.a.x - m.x);
    if (e.shiftKey) {
      const own = d.frame.angle || 0;
      angle = (Math.round(((angle + own) * 12) / Math.PI) * Math.PI) / 12 - own;
    }
    return d.before.map((s) => rotated(s, m, angle));
  }
  function resizing(d, p, e) {
    const f = d.frame,
      i = d.handle.corner,
      [u, v] = SPOTS[i],
      m = center(f),
      angle = f.angle || 0;
    // Measure along the frame's own sides, from where the drag began.
    const from = turn(d.a, m, -angle),
      now = turn(p, m, -angle),
      grip = { x: f.x + u * f.w, y: f.y + v * f.h };
    let to = { x: grip.x + now.x - from.x, y: grip.y + now.y - from.y };
    if ((e.metaKey || e.ctrlKey) && !angle) {
      const axes = [0, 1].filter((a) => (a ? v : u) !== 0.5),
        snap = snapEdges({ ...to, w: 0, h: 0 }, neighbors(), 7 / zoom(), axes);
      to = { x: to.x + snap.dx, y: to.y + snap.dy };
      guides = snap.guides;
    }
    const anchor = e.altKey ? m : { x: f.x + (1 - u) * f.w, y: f.y + (1 - v) * f.h };
    const factor = (a, b, c, size) =>
      Math.abs(b - c) < 1e-6 ? 1 : Math.max((a - c) / (b - c), Math.min(1, 8 / (size || 1)));
    let kx = u === 0.5 ? 1 : factor(to.x, grip.x, anchor.x, f.w),
      ky = v === 0.5 ? 1 : factor(to.y, grip.y, anchor.y, f.h);
    const one = d.before.length === 1 && d.before[0];
    const seat = (s) => {
      if (!angle) return s;
      const c = turn(center(s), m, angle);
      return { ...s, x: c.x - s.w / 2, y: c.y - s.h / 2 };
    };
    if (one?.kind === "text" && (i === 5 || i === 7)) {
      // The sides of text set where its lines break.
      const next = fitted({ ...one, wrap: true, w: Math.max(one.font, one.w * kx) });
      return [seat({ ...next, x: i === 7 ? one.x + one.w - next.w : one.x })];
    }
    if (e.shiftKey || d.before.some((s) => s.kind === "text" || s.kind === "image" || s.angle && !one)) {
      const k = u === 0.5 ? ky : v === 0.5 ? kx : (kx * f.w * f.w + ky * f.h * f.h) / (f.w * f.w + f.h * f.h || 1);
      kx = ky = k;
    }
    return d.before.map((s) => {
      let next = scaled(s, anchor, kx, ky);
      if (s.kind === "text") next = { ...fitted(next), x: next.x, y: next.y };
      return linear(s) || s.kind === "pen" ? next : seat(next);
    });
  }
  // Drag an end of a connector, one of its bends, or a midpoint to add one.
  function bending(d, p, e) {
    const s = d.before[0],
      { end, bend, insert } = d.handle,
      now = scene.resolve(s);
    if (!end) {
      const bends = [...(s.bends || [])],
        i = insert ?? bend;
      if (e.shiftKey) p = constrain(bends[i - 1] || now.a, p);
      bends.splice(i, insert != null ? 0 : 1, p);
      return { ...s, bends };
    }
    const first = end === "a";
    if (e.shiftKey)
      p = constrain((s.route !== "elbow" && (first ? s.bends?.[0] : s.bends?.at(-1))) || now[first ? "b" : "a"], p);
    d.target = (!e.metaKey && !e.ctrlKey && attachable(p, first ? s.end : s.start)) || null;
    return { ...s, [end]: p, [first ? "start" : "end"]: d.target?.id ?? null };
  }
  surface.onpointerup = (e) => {
    if (!gesture || gesture.board || gesture.id !== e.pointerId) return;
    // The release has a position too. A quick flick may have no other.
    step(e);
    finish();
  };
  surface.onpointercancel = surface.onlostpointercapture = (e) => {
    if (gesture?.id === e.pointerId) settle();
  };
  // End whatever is in progress and keep it.
  function settle() {
    if (gesture && !gesture.board) finish();
  }
  function release() {
    const d = gesture;
    gesture = null;
    guides = [];
    cancelAnimationFrame(sliding);
    sliding = 0;
    return d;
  }
  function finish() {
    const d = release();
    if (d.mode === "ink") commit([d.draft]);
    else if (d.mode === "erase") {
      commit([], [...d.erased]);
      queue();
    } else if (d.mode === "shape") placeShape(d);
    else if (d.mode === "line") {
      if (d.moved) place(d.draft);
    } else if (d.moved && d.before.length) {
      const next = (d.copies || d.before).map((s) => scene.get(s.id)).filter(Boolean);
      // Commit from where the drag began, so one undo takes it all back.
      scene.apply({ set: d.before, remove: d.added });
      commit(next);
    } else if (d.clicked) {
      // A click, not a drag: of several selected objects, keep this one.
      selected = new Set(members(d.clicked).map((s) => s.id));
    }
    queue(false);
    controls();
  }
  function place(s) {
    if (locked) commit([s]);
    else add([s]);
  }
  function placeShape(d) {
    const s = d.draft;
    if (s.kind === "text") {
      if (d.existing && !d.moved) return edit(d.existing);
      const wide = d.moved && s.w > s.font * 2;
      return edit(
        wide ? fitted({ ...s, wrap: true }) : fitted({ ...s, ...d.a, y: d.a.y - (s.font * lineHeight) / 2 }),
        true,
      );
    }
    const small = Math.max(s.w, s.h) * d.z < 6;
    // A click places a shape at a normal size.
    const size = s.kind === "note" ? 200 : 120;
    const next = small ? { ...s, x: d.a.x - size / 2, y: d.a.y - size / 2, w: size, h: size } : s;
    place(next);
    if (s.kind === "note" && !locked) edit(next);
  }
  function abort() {
    const d = gesture;
    if (!d || d.board) return;
    release();
    if (d.before.length || d.added.length) scene.apply({ set: d.before, remove: d.added });
    selected = d.prior;
    queue();
    controls();
  }

  // Fleet's own drag over cards and drawings together, in and out of drawing
  // mode: a selection box, or moving the whole selection.
  function boardGesture(e, gridId) {
    const p = at(e),
      ink = grab(p);
    const together = gridIds.has(gridId) || (!gridId && ink && selected.has(ink.id));
    if (gridId && !together) {
      clearSelection();
      return null;
    }
    const prior = selected,
      priorGrid = gridIds,
      ids = new Set([...selected, ...gridIds]),
      before = together ? loose() : [];
    let moved = false,
      by = { x: 0, y: 0 };
    const own = (gesture = { id: e.pointerId, board: true, drop: () => finish(true) });
    if (!together && !e.shiftKey) {
      selected = new Set();
      gridIds = new Set();
    }
    queue(false);
    function finish(cancelled) {
      if (gesture === own) gesture = null;
      if (cancelled) {
        if (before.length) scene.apply({ set: before });
        selected = prior;
        gridIds = priorGrid;
        queue();
      } else if (moved && before.length) {
        const next = before.map((s) => scene.get(s.id)).filter(Boolean);
        scene.apply({ set: before });
        // Fleet's layout keeps the cards' half of a mixed move, so undo
        // here can't take back only the drawings. Earlier steps move along,
        // or undoing one of them would.
        if (priorGrid.size) {
          const moving = new Set(before.map((s) => s.id));
          for (const change of undo)
            change.set = change.set.map((s) => (moving.has(s.id) ? shift(s, by.x, by.y) : s));
        }
        commit(next, [], !priorGrid.size);
        queue();
      } else if (!moved && !together && active()) {
        // A click inside an empty shape selects it.
        const s = scene.hit(p, 6 / zoom(), { skip: frozen, hollow: () => true });
        if (s) selected = new Set([...selected, ...members(s).map((o) => o.id)]);
      }
      queue(false);
      controls();
    }
    return {
      moving: together,
      get gridIds() {
        return gridIds;
      },
      move(dx, dy) {
        moved = true;
        by = { x: dx, y: dy };
        if (together) {
          if (!before.length) return;
          scene.apply({
            set: before.map((s) => {
              const next = shift(linear(s) ? scene.resolve(s) : s, dx, dy);
              if (linear(s)) {
                // Follow whatever moves along, let go of what stays.
                if (!ids.has(s.start)) next.start = null;
                if (!ids.has(s.end)) next.end = null;
              }
              return next;
            }),
          });
          return queue();
        }
        const area = (own.marquee = box(p, { x: p.x + dx, y: p.y + dy }));
        selected = new Set(e.shiftKey ? prior : []);
        gridIds = new Set(e.shiftKey ? priorGrid : []);
        for (const b of targets()) if (overlaps(b, area)) gridIds.add(b.id);
        for (const s of scene.query(area))
          if (!s.locked && !selected.has(s.id) && scene.meets(s, area))
            for (const o of members(s)) if (!o.locked) selected.add(o.id);
        queue(false);
      },
      finish,
    };
  }

  // Text, on its own or as the label of a shape or connector.
  function refit(next, old) {
    const s = fitted(next),
      by = old.w - s.w,
      side = alignOf(s);
    return s.wrap || side === "left" ? s : { ...s, x: old.x + (side === "center" ? by / 2 : by) };
  }
  function edit(s, isNew = false) {
    settleText();
    const el = document.createElement("textarea");
    el.className = "ink-label";
    el.setAttribute("aria-label", "Drawing text");
    el.spellcheck = false;
    el.maxLength = 8000;
    el.value = s.text || "";
    editor = { el, s, original: s, fresh: isNew };
    if (!isNew) tool = locked ? tool : "select";
    selected = new Set(isNew ? [] : [s.id]);
    el.oninput = () => {
      const next = { ...editor.s, text: el.value };
      if (next.kind === "text") editor.s = refit(next, editor.s);
      else {
        // A note grows with what is written on it.
        if (next.kind === "note") next.h = Math.max(s.h, layout(next).h + 28);
        editor.s = next;
      }
      placeText();
    };
    el.onpointerdown = el.ondblclick = (e) => e.stopPropagation();
    el.onkeydown = (e) => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        settleText();
        surface.focus({ preventScroll: true });
      }
    };
    // Switching to another app and back keeps the editor open.
    el.onblur = (e) => {
      if (editor?.el === el && document.hasFocus() && !ui.contains(e.relatedTarget)) settleText();
    };
    surface.append(el);
    if (s.kind === "text") {
      const grip = (editor.grip = document.createElement("div"));
      grip.className = "ink-scale-text";
      grip.title = "Drag to scale text";
      grip.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const start = editor.s,
          o = { x: start.x, y: start.y },
          far = length(o, at(e)) || 1;
        grip.setPointerCapture(e.pointerId);
        grip.onpointermove = (event) => {
          editor.s = fitted({ ...start, text: el.value, font: Math.max(6, (start.font * length(o, at(event))) / far) });
          placeText();
        };
      };
      grip.onmousedown = (e) => e.preventDefault();
      grip.onlostpointercapture = () => (grip.onpointermove = null);
      surface.append(grip);
    }
    placeText();
    el.focus({ preventScroll: true });
    el.select();
    queue();
    controls();
  }
  function placeText() {
    if (!editor) return;
    const { el, s, grip } = editor,
      { x, y, z } = view(),
      text = layout(s);
    const own = s.kind === "text",
      c = linear(s) ? middle(scene.resolve(s)) : center(s),
      w = own ? s.w : linear(s) ? Math.max(text.w, 48) : labelWidth(s),
      h = own ? s.h : text.h;
    Object.assign(el.style, {
      width: w + "px",
      height: h + "px",
      fontFamily: FAMILIES[familyOf(s)],
      fontWeight: weightOf(s),
      fontSize: labelSize(s) + "px",
      lineHeight,
      textAlign: linear(s) ? "center" : alignOf(s),
      whiteSpace: own && !s.wrap ? "pre" : "pre-wrap",
      color: s.kind === "note" ? "#1d1d1d" : tone(own || linear(s) ? s.color : "#1d1d1d", light()),
      opacity: s.opacity,
      transform: `translate(${x + c.x * z}px,${y + c.y * z}px) translate(-50%,-50%) rotate(${s.angle || 0}rad) scale(${z})`,
    });
    if (grip) {
      const q = turn({ x: s.x + s.w, y: s.y + s.h }, c, s.angle);
      grip.style.left = x + q.x * z + 4 + "px";
      grip.style.top = y + q.y * z + 4 + "px";
    }
  }
  function settleText() {
    if (!editor) return;
    const { el, s, original, fresh: isNew, grip } = editor;
    editor = null;
    el.remove();
    grip?.remove();
    if (s.kind === "text" && !s.text.trim()) commit([], [s.id]);
    else if (isNew || s !== original) {
      commit([s]);
      if (!locked) {
        tool = "select";
        selected = new Set([s.id]);
      }
    }
    queue();
    controls();
  }
  surface.ondblclick = (e) => {
    if (tool !== "select" || editor) return;
    const p = at(e),
      z = zoom(),
      one = selected.size === 1 && chosen()[0];
    if (one && linear(one) && one.route !== "elbow") {
      const i = one.bends?.findIndex((q) => length(q, p) * z < 10);
      if (i >= 0) return commit([{ ...one, bends: one.bends.filter((_, j) => j !== i) }]);
    }
    const s = scene.hit(p, 6 / z, { skip: frozen, hollow: () => true });
    if (s?.kind === "text" || (s && (isShape(s) || linear(s)))) edit(s);
    else if (!s) {
      const t = fresh("text");
      edit(fitted({ ...t, ...p, y: p.y - (t.font * lineHeight) / 2 }), true);
    }
  };

  // Images.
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
        const k = Math.min(1, (W * 0.55) / c.width, (H * 0.55) / c.height) / zoom();
        const w = c.width * k,
          h = c.height * k,
          offset = (list.length * 28) / zoom();
        list.push({ ...fresh("image"), order: Math.floor(top) + 1 + list.length, src, x: p.x - w / 2 + offset, y: p.y - h / 2 + offset, w, h });
      } catch {
        notify("Couldn’t open " + file.name);
      }
    }
    if (!list.length) return;
    // Importing takes a moment. A stroke begun meanwhile carries on.
    if (gesture) commit(list.map((s, i) => ({ ...s, order: Math.floor(top) + 1 + i })));
    else add(list.map((s, i) => ({ ...s, order: Math.floor(top) + 1 + i })));
  }
  file.onchange = () => {
    images([...file.files]);
    file.value = "";
  };
  surface.ondragover = (e) => e.preventDefault();
  surface.ondrop = (e) => {
    e.preventDefault();
    images([...e.dataTransfer.files], at(e));
  };

  // Clipboard. Objects stay in Fleet; their text goes to the system too.
  function copy(cut) {
    const list = chosen();
    if (!list.length) return;
    const text = list.map((s) => s.text).filter(Boolean).join("\n") || "Fleet drawing";
    const entry = (clipboard = { list: list.map((s) => ({ ...scene.resolve(s) })), text });
    // If the system clipboard is unavailable, paste what was copied here.
    Promise.resolve(navigator.clipboard?.writeText(text)).catch(() => (entry.text = null));
    if (cut) remove();
  }
  function paste(p = pointer ? at(pointer) : mid()) {
    if (!clipboard) return;
    const c = center(around(clipboard.list.flatMap((s) => {
      const b = scene.box(s);
      return [b, { x: b.x + b.w, y: b.y + b.h }];
    })));
    add(copies(clipboard.list, p.x - c.x, p.y - c.y));
  }
  dialog.addEventListener("paste", (e) => {
    if (!active() || editor || e.target.closest("input,textarea")) return;
    const { files } = e.clipboardData,
      text = e.clipboardData.getData("text/plain");
    if (!files.length && !text && !clipboard) return;
    e.preventDefault();
    e.stopPropagation();
    settle();
    if (files.length) images([...files]);
    else if (clipboard && (!text || clipboard.text == null || text === clipboard.text)) paste();
    else {
      const s = { ...fresh("text"), ...(pointer ? at(pointer) : mid()), text: text.slice(0, 8000) };
      const free = fitted(s);
      add([free.w > 640 ? fitted({ ...free, wrap: true, w: 640 }) : free]);
    }
  });
  async function png() {
    const list = selected.size ? chosen() : scene.list(),
      b = scene.extent(list),
      pad = 24 + Math.max(...list.map((s) => s.size * (s.highlight ? 3 : 1)));
    const w = b.w + 2 * pad,
      h = b.h + 2 * pad,
      scale = Math.min(2, 1920 / Math.max(w, h));
    const loading = list.filter((s) => s.kind === "image").map((s) => painter.picture(s).decode().catch(() => {}));
    await Promise.all(loading);
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * scale);
    c.height = Math.ceil(h * scale);
    const ctx = c.getContext("2d");
    ctx.fillStyle = getComputedStyle(dialog).getPropertyValue("--bg").trim() || "#101110";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(scale, scale);
    ctx.translate(pad - b.x, pad - b.y);
    painter.paint(ctx, list, { z: scale, light: light() });
    return new Promise((ok) => c.toBlob(ok));
  }

  // The right-click menu, in the format of Fleet's own.
  function context(e) {
    if (gesture) {
      // A second button pressed while drawing is not a request for a menu.
      if (gesture.moved || gesture.board) return null;
      abort();
    }
    settleText();
    const p = at(e),
      s = scene.hit(p, 6 / zoom(), { hollow: () => true });
    if (s && !selected.has(s.id)) {
      tool = "select";
      select(members(s));
    } else if (!s && !gridIds.size) clearSelection();
    const list = chosen(),
      some = list.length > 0,
      many = list.length > 1,
      held = list.some((o) => o.locked);
    const run = (fn) => () => {
      surface.focus({ preventScroll: true });
      fn();
    };
    const item = (label, hint, fn, more) => ({ label, hint, icon: "ink", run: run(fn), ...more });
    const all = item("Select all", "⌘A", selectAll, { icon: "groups", disabled: !scene.size });
    const paste_ = item("Paste", "⌘V", () => paste(p), { icon: "note", disabled: !clipboard });
    if (!some) return [paste_, all, "-", item("Done drawing", "Esc", close, { icon: "check" })];
    const lock = item(held ? "Unlock" : "Lock", "⇧L", toggleLock, { icon: "pin" });
    if (held) return [lock, item("Copy", "⌘C", () => copy(), { icon: "copy" }), "-", paste_, all];
    return [
      ...(list.length === 1 && (list[0].kind === "text" || isShape(list[0]) || linear(list[0]))
        ? [item(list[0].text ? "Edit text" : "Add text", "↵", () => edit(list[0]), { icon: "note" })]
        : []),
      item("Cut", "⌘X", () => copy(true), { icon: "copy" }),
      item("Copy", "⌘C", () => copy(), { icon: "copy" }),
      paste_,
      item("Duplicate", "⌘D", () => duplicate(), { icon: "plus" }),
      "-",
      ...(many
        ? [
            item(grouped() ? "Ungroup" : "Group", "⌘G", () => group(), { icon: "groups" }),
            {
              label: "Align",
              icon: "arrange",
              items: [
                item("Left", "", () => align("x", "align", 0), { icon: "arrange" }),
                item("Center", "", () => align("x", "align", 0.5), { icon: "arrange" }),
                item("Right", "", () => align("x", "align", 1), { icon: "arrange" }),
                "-",
                item("Top", "", () => align("y", "align", 0), { icon: "arrange" }),
                item("Middle", "", () => align("y", "align", 0.5), { icon: "arrange" }),
                item("Bottom", "", () => align("y", "align", 1), { icon: "arrange" }),
                "-",
                item("Space across", "", () => align("x", "spread"), { icon: "arrange" }),
                item("Space down", "", () => align("y", "spread"), { icon: "arrange" }),
              ],
            },
          ]
        : []),
      {
        label: "Arrange",
        icon: "shelf",
        items: [
          item("Bring to front", "]", () => reorder(true), { icon: "shelf" }),
          item("Bring forward", "⌥]", () => reorder(true, true), { icon: "shelf" }),
          item("Send backward", "⌥[", () => reorder(false, true), { icon: "shelf" }),
          item("Send to back", "[", () => reorder(false), { icon: "shelf" }),
          "-",
          item("Flip horizontal", "⇧H", () => transformAll((o, c) => flipped(o, c, "x")), { icon: "expand" }),
          item("Flip vertical", "⇧V", () => transformAll((o, c) => flipped(o, c, "y")), { icon: "expand" }),
        ],
      },
      lock,
      "-",
      item("Delete", "⌫", remove, { icon: "close" }),
    ];
  }
  function toggleLock() {
    const on = chosen().some((s) => !s.locked);
    commit(chosen().map((s) => ({ ...s, locked: on })));
  }
  function selectAll() {
    tool = "select";
    select(scene.list().filter((s) => !s.locked));
  }

  // Storage.
  let opening = null,
    again = 0;
  function open() {
    fonts();
    if (opening) {
      queue();
      return opening;
    }
    // A slow or failing database never keeps anyone from drawing. What is
    // saved joins the board when it can be read.
    opening = Promise.race([load(), new Promise((ok) => setTimeout(ok, 4000))]);
    return opening;
  }
  async function load() {
    try {
      const records = await store.load(),
        set = [];
      skipped = 0;
      for (const raw of records) {
        const s = decode(raw);
        if (!s) skipped++;
        else if (!scene.has(s.id)) set.push(s);
      }
      for (const s of set) top = Math.max(top, s.order);
      scene.apply({ set });
      hideEmpty(scene.size > 0);
      queue();
      controls();
      onLoad();
    } catch {
      if (!again) notify("Couldn’t read your drawings yet. Trying again.");
      setTimeout(load, Math.min(10000, 500 * 2 ** again++));
    }
  }
  // Labels use the handwritten font. Lay them out again when it is ready.
  let fonted = false;
  function fonts() {
    if (fonted) return;
    fonted = true;
    document.fonts
      ?.load('500 24px "Shantell Sans"')
      .then(() => {
        remeasure();
        queue();
      })
      .catch(() => {});
  }
  // Fleet reloads when T3 or Fleet updates. Keep what is being drawn.
  window.addEventListener("pagehide", () => {
    settle();
    settleText();
    store.journal();
  });

  function close() {
    // Fleet closed during a drag of its own, which won't be finished now.
    gesture?.drop?.();
    if (!active()) return clearSelection();
    settle();
    settleText();
    if (dialog.open) board.focus({ preventScroll: true });
    selected = new Set();
    gridIds = new Set();
    space = false;
    choosing = null;
    menu(false);
    panel(false);
    surface.hidden = ui.hidden = true;
    dialog.classList.remove("drawing");
    trigger.setAttribute("aria-pressed", "false");
    queue(false);
  }
  async function toggle() {
    if (active()) return close();
    await open();
    if (!dialog.open || active()) return;
    surface.hidden = ui.hidden = false;
    dialog.classList.add("drawing");
    if (selected.size || gridIds.size) tool = "select";
    controls();
    surface.focus({ preventScroll: true });
  }

  ui.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (!e.target.closest(".ink-more,[data-cmd=more]")) menu(false);
  });
  // Buttons leave the focus on the canvas, or in the text being styled.
  ui.addEventListener("mousedown", (e) => {
    if (!e.target.closest("input")) e.preventDefault();
  });
  ui.addEventListener("input", (e) => {
    if (e.target.type === "range") e.target.style.setProperty("--at", e.target.value / 100);
  });
  ui.addEventListener("change", (e) => {
    if (e.target.type === "color") restyle({ color: e.target.value });
    if (e.target.type === "range") restyle({ opacity: e.target.value / 100 });
    (editor?.el ?? surface).focus({ preventScroll: true });
  });
  const commands = {
    undo: () => history(undo, redo),
    redo: () => history(redo, undo),
    delete: remove,
    duplicate: () => duplicate(),
    retry: () => store.retry(),
    more: () => menu($(".ink-more").hidden),
    panel: () => panel(!$(".ink-styles").classList.contains("open")),
    lock() {
      locked = !locked;
      controls();
    },
    swap() {
      const s = current();
      restyle({ startHead: s.endHead, endHead: s.startHead });
    },
    share(b) {
      settle();
      settleText();
      share(b, png, scene.extent(selected.size ? chosen() : scene.list()), close);
    },
    done: close,
  };
  ui.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { cmd, tool: id, style: prop, value, end, head } = b.dataset;
    if (id) pick(id);
    else if (prop) restyle({ [prop]: prop === "size" ? Number(value) : value });
    else if (end) {
      choosing = choosing === end ? null : end;
      controls();
    } else if (head) {
      const key = choosing;
      choosing = null;
      restyle({ [key]: head });
    } else commands[cmd]?.(b);
    if (active() && !editor && cmd !== "share" && ui.contains(document.activeElement) && e.detail)
      surface.focus({ preventScroll: true });
  });

  // Returns whether the key was a drawing shortcut.
  function key(e) {
    if (!active() || editor || e.target.closest("input,textarea,select,.ctx")) return false;
    const k = e.key.toLowerCase(),
      cmd = e.ctrlKey || e.metaKey,
      code = e.code;
    if (e.target.closest("button") && (k === "enter" || k === " " || k === "tab")) return false;
    if (gesture) {
      if (k === "escape") abort();
      // Shift, Option and Command change a drag at once, without moving.
      else if (["shift", "alt", "meta", "control"].includes(k)) nudge(e);
      return true;
    }
    if (k === "escape") {
      if (!$(".ink-more").hidden) menu(false);
      else if ($(".ink-styles").classList.contains("open")) panel(false);
      else if (clearSelection() || tool !== "select") pick("select");
      else close();
    } else if (cmd && e.altKey && code === "KeyC" && selected.size) {
      const { color, size, stroke, fill, opacity, corners, route, startHead, endHead, family, align } = current();
      copiedStyle = { color, size, stroke, fill, opacity, corners, route, startHead, endHead, family, align };
      notify("Drawing style copied");
    } else if (cmd && e.altKey && code === "KeyV" && copiedStyle) restyle(copiedStyle);
    else if (cmd && k === "z") history(...(e.shiftKey ? [redo, undo] : [undo, redo]));
    else if (cmd && k === "y") history(redo, undo);
    else if (cmd && k === "d") duplicate();
    else if (cmd && k === "g") group(e.shiftKey || undefined);
    else if (cmd && k === "a") selectAll();
    else if (cmd && (k === "c" || k === "x") && selected.size) copy(k === "x");
    else if (code === "BracketLeft" || code === "BracketRight") reorder(code === "BracketRight", e.altKey);
    else if (cmd) return false;
    else if (k === "backspace" || k === "delete") remove();
    else if (k === " ") {
      space = true;
      cursor(pointer);
    } else if (k === "enter" && selected.size === 1) {
      const s = chosen()[0];
      if (s.locked || s.kind === "pen" || s.kind === "image") return false;
      edit(s);
    } else if (k.startsWith("arrow") && selected.size) {
      const by = e.shiftKey ? 10 : 1,
        dx = k === "arrowleft" ? -by : k === "arrowright" ? by : 0,
        dy = k === "arrowup" ? -by : k === "arrowdown" ? by : 0;
      commit(loose().map((s) => shift(s, dx, dy)));
    } else if (e.shiftKey && code === "KeyD") pick("highlight");
    else if (e.shiftKey && code === "KeyL" && selected.size) toggleLock();
    else if (e.shiftKey && (code === "KeyH" || code === "KeyV") && selected.size)
      transformAll((s, c) => flipped(s, c, code === "KeyH" ? "x" : "y"));
    else if (e.shiftKey && (code === "Period" || code === "Comma") && selected.size)
      transformAll((s, c) => rotated(s, c, ((code === "Period" ? 1 : -1) * Math.PI) / 12));
    else if (e.altKey) return false;
    else if (k === "q") commands.lock();
    else if (k === "g") pick(slot);
    else {
      const id = /^[1-9]$/.test(k) ? [...DOCK, slot][k - 1] : KEYS[k];
      if (!id) return false;
      pick(id);
    }
    return true;
  }
  function nudge(e) {
    const d = gesture;
    if (!d.moved || d.board || d.mode === "ink" || d.mode === "erase" || d.mode === "laser") return;
    const { clientX, clientY } = d.last,
      { shiftKey, altKey, metaKey, ctrlKey } = e;
    step({ clientX, clientY, shiftKey, altKey, metaKey, ctrlKey });
  }
  window.addEventListener("keyup", (e) => {
    if (gesture && ["Shift", "Alt", "Meta", "Control"].includes(e.key)) nudge(e);
    if (e.key === " ") unspace();
  });
  function unspace() {
    if (!space) return;
    space = false;
    cursor(pointer);
  }
  // Losing focus ends a held Space, but never a stroke: the pointer is still
  // down, and its release still arrives.
  window.addEventListener("blur", unspace);

  // What the canvas shows, for tests and debugging, bottom to top.
  Object.defineProperty(art, "drawn", {
    get: () => {
      const { x, y, z } = view();
      return scene.list().map((s) => {
        const b = scene.box(s);
        return {
          ...encode(linear(s) ? scene.resolve(s) : s),
          rect: { x: b.x * z + x, y: b.y * z + y, width: b.w * z, height: b.h * z },
        };
      });
    },
  });
  Object.defineProperty(overlay, "handles", {
    get: () => {
      const { x, y, z } = view();
      return handles().map((h) => ({ ...h, x: h.x * z + x, y: h.y * z + y }));
    },
  });
  Object.defineProperty(overlay, "chosen", {
    get: () => ({ drawings: [...selected], cards: [...gridIds] }),
  });

  return {
    open,
    toggle,
    close,
    active,
    key,
    context,
    viewport() {
      placeText();
      viewport();
    },
    boardGesture,
    clearSelection,
    panning,
    selectedGridAt(e) {
      if (!gridIds.size) return;
      const p = at(e);
      return targets().findLast((b) => gridIds.has(b.id) && inside(b, p))?.id;
    },
    async drop(files, event) {
      const p = at(event);
      await open();
      if (!dialog.open) return;
      if (!active()) await toggle();
      await images(files, p);
    },
    focus: () => (editor?.el || surface).focus({ preventScroll: true }),
    bounds: () => scene.extent(scene.list()),
    has: () => scene.size > 0,
    skipped: () => skipped,
    // Cards moved: attached arrows follow in the same frame.
    layout() {
      const { changed, left } = scene.relink();
      if (left.length) store.write(left.map(encode));
      if (changed) {
        stale = true;
        tick();
      } else if (gridIds.size) paintOverlay();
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
