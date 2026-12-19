import {
  layout,
  layoutProjects,
  live,
  key,
  H,
  HUB_HEIGHT,
  FRAME_PAD,
  FRAME_HEAD,
} from "./graph.js";

export const storageKey = "fleet.canvas.v1";
export const newBoard = () => ({
  layout: 2,
  projects: false,
  pins: {},
  positions: {},
  grouped: {},
  frames: {},
  collapsed: {},
  tiles: {},
  previews: {},
  pending: {},
  seen: {},
  hidden: {},
  hubs: {},
  groupedHubs: {},
});
export function kept(state) {
  const ids = new Set(Object.keys(state.pins));
  for (const tile of Object.values(state.tiles))
    if (tile.owner) ids.add(tile.owner);
  // A native agent's detail projection belongs to the parent thread.
  for (const id of ids) {
    const [env, ref] = JSON.parse(id);
    if (Array.isArray(ref)) ids.add(key(env, ref[0]));
  }
  return ids;
}
export function geometry({ x, y, w, h }, origin = { x: 0, y: 0 }) {
  return { x: x - origin.x, y: y - origin.y, w, h };
}
const overlaps = (a, b) =>
  a.x < b.x + b.w + 12 &&
  b.x < a.x + a.w + 12 &&
  a.y < b.y + b.h + 12 &&
  b.y < a.y + a.h + 12;
// Boxes in a grid of cells, for overlap queries on large boards. `first`
// returns the earliest added box that overlaps, the same box a scan of the
// list in order would find. Boxes must not move once added.
const CELL = 512;
export class Space {
  constructor(items = []) {
    this.cells = new Map();
    this.list = [];
    // Boxes too large (or not finite) for cells are checked every time.
    this.big = [];
    for (const b of items) this.add(b);
  }
  // Calls fn for each cell the box covers. Returns false, calling nothing,
  // when the box is too large to index by cell.
  span(b, fn) {
    // Overlap counts boxes within 12 units, so cover that margin too.
    const x0 = Math.floor((b.x - 12) / CELL),
      x1 = Math.floor((b.x + b.w + 12) / CELL),
      y0 = Math.floor((b.y - 12) / CELL),
      y1 = Math.floor((b.y + b.h + 12) / CELL);
    if (!((x1 - x0 + 1) * (y1 - y0 + 1) <= 4096)) return false;
    for (let i = x0; i <= x1; i++)
      // Colliding keys only add candidates; overlap is always checked.
      for (let j = y0; j <= y1; j++) fn(i * 1048576 + j);
    return true;
  }
  add(b) {
    const index = this.list.length;
    this.list.push(b);
    const indexed = this.span(b, (cell) => {
      const list = this.cells.get(cell);
      if (list) list.push(index);
      else this.cells.set(cell, [index]);
    });
    if (!indexed) this.big.push(index);
    return this;
  }
  // Return each intersecting object once, in insertion order.
  query(box) {
    const indices = new Set();
    const check = (i) => {
      if (overlaps(box, this.list[i])) indices.add(i);
    };
    for (const i of this.big) check(i);
    if (!this.span(box, (cell) => {
      for (const i of this.cells.get(cell) || []) check(i);
    })) return this.list.filter((item) => overlaps(box, item));
    return [...indices].sort((a, b) => a - b).map(i => this.list[i]);
  }
  first(box) {
    let best = Infinity;
    const check = (i) => {
      if (i < best && overlaps(box, this.list[i])) best = i;
    };
    for (const i of this.big) check(i);
    const indexed = this.span(box, (cell) => {
      for (const i of this.cells.get(cell) || []) check(i);
    });
    // A query too large for cells checks every box, like the list scan.
    if (!indexed) this.list.forEach((_, i) => check(i));
    return this.list[best];
  }
}
export function clearBelow(box, used) {
  let other;
  const find =
    used instanceof Space
      ? () => used.first(box)
      : () => used.find((b) => overlaps(box, b));
  while ((other = find())) box.y = other.y + other.h + 20;
}
export function bounds(items) {
  if (!items.length) return { left: 0, top: 0, width: 1, height: 1 };
  // A loop, not Math.min(...list): spreading thousands of cards as
  // arguments is slow and has a size limit.
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const b of items) {
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.w);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return { left, top, width: right - left, height: bottom - top };
}
export const sizes = {
  note: [300, 232],
  shell: [580, 360],
  git: [350, 244],
  terminal: [424, 280],
  preview: [510, 370],
  browser: [540, 370],
  device: [300, 510],
};
// Keep records we can't interpret out of the layout, but round-trip their
// original data on every save. A compatible build can still restore them.
export function restoreTiles(saved) {
  const tiles = [],
    skipped = [];
  const point = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  function supported(id, t) {
    if (
      !id ||
      t?.id !== id ||
      typeof t.type !== "string" ||
      !Object.hasOwn(sizes, t.type)
    )
      return false;
    if (t.owner) {
      try {
        const owner = JSON.parse(t.owner);
        if (!Array.isArray(owner) || owner.length < 2) return false;
      } catch {
        return false;
      }
    }
    // Only thread popovers have a migration for old, non-floating panels.
    if (t.owner && !t.floating && t.type === "shell")
      return false;
    if (!t.owner && ["git", "terminal", "browser", "device"].includes(t.type))
      return false;
    if (
      t.type === "note" &&
      ((t.text != null && typeof t.text !== "string") ||
        (t.tasks != null &&
          (!Array.isArray(t.tasks) ||
            t.tasks.some((v) => !v || typeof v !== "object"))) ||
        (t.photos != null && !Array.isArray(t.photos)))
    )
      return false;
    if (t.type === "shell" && !(t.env && t.threadId && t.terminalId))
      return false;
    // Unpinned thread notes live in popovers and need no canvas geometry.
    if (t.owner && !t.floating && !t.last) return true;
    if (t.last && !point(t.last)) return false;
    return (
      (point(t) || (t.owner && !t.floating && t.last)) &&
      Number.isFinite(t.w) &&
      t.w > 0 &&
      Number.isFinite(t.h) &&
      t.h > 0
    );
  }
  for (const entry of Object.entries(saved ?? {}))
    (supported(...entry) ? tiles : skipped).push(entry);
  return { tiles: Object.fromEntries(tiles), skipped };
}

export function newTile(type, owner, surface, center) {
  const [w, h] = sizes[type];
  const box = {
    x: owner ? owner.x + owner.w + 34 : center.x - w / 2,
    y: owner ? owner.y : center.y - h / 2,
    w,
    h,
  };
  const used = [...surface.cards, ...surface.tiles, ...surface.hubs];
  const options = owner
    ? [
        box,
        { ...box, x: owner.x, y: owner.y + owner.h + 32 },
        { ...box, x: owner.x - w - 34 },
        { ...box, x: owner.x, y: owner.y - h - 32 },
      ]
    : [box];
  // Automatic cards can make room below. Don't push a panel past an
  // entire column of agents when all four adjacent slots are occupied.
  const fixed = [
    ...surface.tiles,
    ...surface.hubs,
    ...surface.cards.filter((n) => n.fixed),
  ];
  const target =
    options.find((b) => !used.some((a) => overlaps(a, b))) ||
    options.find((b) => !fixed.some((a) => overlaps(a, b))) ||
    box;
  if (owner) clearBelow(target, fixed);
  else while (used.some((a) => overlaps(a, target))) target.x += w + 20;
  return {
    id: crypto.randomUUID(),
    type,
    owner: owner?.id,
    ...geometry(target, owner),
  };
}
function edge(a, b, active, remote = false) {
  const ax = a.x + a.w / 2,
    bx = b.x + b.w / 2,
    ay = a.y + a.h / 2,
    by = b.y + b.h / 2;
  const dx = Math.sign(bx - ax),
    dy = Math.sign(by - ay);
  const midX = (ax + (dx * a.w) / 2 + bx - (dx * b.w) / 2) / 2,
    midY = (ay + (dy * a.h) / 2 + by - (dy * b.h) / 2) / 2;
  return {
    color: a.color,
    active,
    remote,
    d:
      Math.abs(ay - by) >= (a.h + b.h) / 2
        ? `M${ax} ${ay + (dy * a.h) / 2} C${ax} ${midY} ${bx} ${midY} ${bx} ${by - (dy * b.h) / 2}`
        : `M${ax + (dx * a.w) / 2} ${ay} C${midX} ${ay} ${midX} ${by} ${bx - (dx * b.w) / 2} ${by}`,
  };
}

// Free canvas objects: standalone notes, web previews and terminals, plus a
// note whose thread no longer exists, shown where it was last placed. None of
// them take part in layout, so adding or moving one never shifts a card.
// Objects added inside a project frame belong to it. Where that frame is on
// the board (open or folded), the frame places them. Elsewhere, as in the
// normal view, they stay where they were last seen.
function freeTiles(state, allNodes, query, framed = new Set()) {
  const tiles = [],
    q = query.toLowerCase();
  for (const tile of Object.values(state.tiles)) {
    if (tile.floating) continue;
    if (tile.frame) {
      if (framed.has(tile.frame) || !tile.last) continue;
      if (q && tile.type === "note" && !tile.text?.toLowerCase().includes(q))
        continue;
      tiles.push({ ...tile, color: 3, ...tile.last });
      continue;
    }
    if (tile.owner) {
      if (tile.type !== "note" || allNodes.has(tile.owner) || !tile.last)
        continue;
    }
    if (q && tile.type === "note" && !tile.text?.toLowerCase().includes(q))
      continue;
    tiles.push({ ...tile, color: 3, ...(tile.owner ? tile.last : null) });
  }
  return tiles;
}
// Panels pinned from a popover follow their thread but stay out of layout.
function pinnedTiles(state, allNodes, index) {
  const tiles = [];
  for (const tile of Object.values(state.tiles)) {
    if (!tile.floating) continue;
    const owner = index.get(tile.owner);
    if (owner)
      tiles.push({
        ...tile,
        x: owner.x + tile.x,
        y: owner.y + tile.y,
        color: owner.color,
      });
    else if (!allNodes.has(tile.owner) && tile.last)
      tiles.push({ ...tile, ...tile.last, color: 3 });
  }
  return tiles;
}
function finish(cards, hubs, frames, tiles, paths) {
  const index = new Map(cards.map((n) => [n.id, n]));
  for (const t of tiles) {
    const owner = index.get(t.owner);
    if (owner) paths.push(edge(owner, t, true));
  }
  return {
    cards,
    hubs,
    frames,
    tiles,
    paths,
    ...bounds([...cards, ...hubs, ...frames, ...tiles]),
  };
}
const hubBox = (g) => ({ ...g, x: g.x - 147, w: 294, h: HUB_HEIGHT });
// A machine dragged elsewhere takes its threads and project frames with it.
// Its slot in the row stays, so no other machine moves. Returns whether any
// machine moved.
function moveHubs(hubs, spots = {}, items) {
  let any = false;
  for (const h of hubs) {
    const spot = spots[h.id];
    if (!spot) continue;
    const dx = spot.x - h.x,
      dy = spot.y - h.y;
    Object.assign(h, { x: spot.x, y: spot.y });
    for (const b of items)
      if (b.env === h.id) {
        b.x += dx;
        b.y += dy;
        for (const n of b.members || []) {
          n.x += dx;
          n.y += dy;
        }
      }
    any = true;
  }
  return any;
}
// Threads dropped from the shelf, new sessions and frames they started.
function freeIds(spots, frames = {}) {
  const ids = new Set();
  for (const [id, s] of Object.entries(spots)) if (s?.free) ids.add(id);
  for (const [id, f] of Object.entries(frames)) if (f?.free) ids.add(id);
  return ids;
}
// A dropped thread's subagents follow it unless they were placed themselves.
function carry(n, dx, dy, spots) {
  if (!dx && !dy) return;
  for (const c of n.children || []) {
    if (spots[c.id]) continue;
    c.x += dx;
    c.y += dy;
    carry(c, dx, dy, spots);
  }
}

export function arrange(graph, state, allNodes, query = "") {
  if (state.projects) return arrangeProjects(graph, state, allNodes, query);
  const loose = freeIds(state.positions),
    base = layout(graph, loose),
    cards = [],
    paths = [];
  const hubs = base.hubs.map(hubBox);
  const free = freeTiles(state, allNodes, query);
  // Arranging the same graph again, as a drag does, starts from scratch.
  for (const n of base.cards) n.fixed = false;
  const moved = moveHubs(hubs, state.hubs, base.cards);
  let changed = moved || base.cards.some((n) => loose.has(n.id));
  const occupied = new Space(hubs);
  function place(n, saved) {
    n.h = H;
    if (saved) {
      if (saved.free) carry(n, saved.x - n.x, saved.y - n.y, state.positions);
      if (
        n.x !== saved.x ||
        n.y !== saved.y ||
        n.w !== saved.w ||
        n.h !== saved.h
      )
        changed = true;
      Object.assign(n, saved);
      n.fixed = true;
    } else if (changed) {
      // Automatic cards make room for cards the user placed by hand.
      const initial = n.y;
      clearBelow(n, occupied);
      if (initial !== n.y) changed = true;
    }
    occupied.add(n);
    cards.push(n);
  }
  for (const n of base.cards)
    if (state.positions[n.id]) place(n, state.positions[n.id]);
  for (const n of base.cards) if (!state.positions[n.id]) place(n);
  const index = new Map(cards.map((n) => [n.id, n]));
  const hosts = new Map(hubs.map((h) => [h.id, h]));
  if (!changed) paths.push(...base.paths);
  else
    for (const n of cards) {
      const parent = index.get(n.parent) || hosts.get(n.env);
      if (parent && parent !== n) {
        n.topPort = parent.y + parent.h <= n.y;
        paths.push(
          edge(parent, n, live(n.state), !!parent.env && parent.env !== n.env),
        );
      }
    }
  const tiles = [...free, ...pinnedTiles(state, allNodes, index)];
  return finish(cards, hubs, [], tiles, paths);
}

// Project mode keeps the machine hubs and wraps each machine's threads in
// project frames. Frames can be dragged. Cards dragged inside a frame keep
// coordinates local to it, so switching modes never overwrites either layout.
function arrangeProjects(graph, state, allNodes, query) {
  const base = layoutProjects(
    graph,
    query ? {} : state.collapsed,
    freeIds(state.grouped, state.frames),
  );
  for (const n of base.cards) n.fixed = false;
  const hubs = base.hubs.map(hubBox);
  moveHubs(hubs, state.groupedHubs, base.frames);
  const cards = [],
    frames = [],
    paths = [];
  const taken = new Space(hubs),
    owned = [];
  const order = [...base.frames].sort(
    (a, b) => Number(!!state.frames[b.id]) - Number(!!state.frames[a.id]),
  );
  for (const f of order) {
    // Loose (scratch) cards keep absolute positions, like the normal view.
    const manual = !f.loose && state.frames[f.id];
    const origin = f.loose ? { x: 0, y: 0 } : manual ? { ...manual } : { x: f.x, y: f.y };
    for (const n of f.members) {
      // A saved spot only counts in the frame it was saved in. Spots saved in
      // another frame (or before frames were recorded) would place the card
      // far from its project, so the card falls back to its automatic spot.
      const spot = state.grouped[n.id],
        saved = spot && spot.frame === (f.loose ? null : f.id) ? spot : null;
      if (saved) {
        const at = { x: origin.x + saved.x, y: origin.y + saved.y };
        // Subagents of a dropped thread move with it. Inside a frame the
        // automatic spot still needs the frame's own offset.
        if (saved.free)
          carry(
            n,
            at.x - n.x - (f.loose ? 0 : origin.x - f.x),
            at.y - n.y - (f.loose ? 0 : origin.y - f.y),
            state.grouped,
          );
        Object.assign(n, {
          x: origin.x + saved.x,
          y: origin.y + saved.y,
          w: saved.w,
          h: saved.h,
        });
        n.fixed = true;
      } else if (!f.loose) {
        n.x += origin.x - f.x;
        n.y += origin.y - f.y;
      }
    }
    const rect = { x: f.x, y: f.y, w: f.w, h: f.h };
    if (f.loose) {
      // No frame: just keep the automatic cards clear of earlier blocks.
      const auto = f.members.filter((n) => !n.fixed);
      if (auto.length) {
        const area = bounds(auto),
          box = { x: area.left, y: area.top, w: area.width, h: area.height },
          before = box.y;
        clearBelow(box, taken);
        for (const n of auto) n.y += box.y - before;
      }
      for (const n of f.members) taken.add(n);
      cards.push(...f.members);
      continue;
    }
    // Terminals, notes and previews added to this project, unless folded.
    const q = query.toLowerCase();
    const own = f.folded
      ? []
      : Object.values(state.tiles)
          .filter(
            (t) =>
              t.frame === f.id &&
              !t.floating &&
              !(q && t.type === "note" && !t.text?.toLowerCase().includes(q)),
          )
          .map((t) => ({
            ...t,
            color: f.color,
            x: origin.x + t.x,
            y: origin.y + t.y,
          }));
    Object.assign(rect, { x: origin.x, y: origin.y });
    // A folded frame stays where it was when it was folded, even when its
    // cards were placed away from the frame's origin.
    const fold = state.collapsed[f.id];
    if (f.folded && fold?.x != null) Object.assign(rect, { x: fold.x, y: fold.y });
    if (f.members.length || own.length) {
      // A frame always fits snugly around its cards and objects, never
      // leaving empty space.
      const a = bounds([...f.members, ...own]);
      rect.x = a.left - FRAME_PAD;
      rect.y = a.top - FRAME_HEAD;
      rect.w = Math.max(348, a.width + 2 * FRAME_PAD);
      rect.h = a.height + FRAME_HEAD + FRAME_PAD;
    }
    if (!manual) {
      // A frame that grew pushes later automatic frames down, never sideways.
      const before = rect.y;
      clearBelow(rect, taken);
      const dy = rect.y - before;
      origin.y += dy;
      for (const n of [...f.members, ...own]) n.y += dy;
    }
    taken.add(rect);
    frames.push({ ...f, members: undefined, origin, ...rect });
    cards.push(...f.members);
    owned.push(...own);
  }
  const index = new Map(cards.map((n) => [n.id, n]));
  const hosts = new Map(hubs.map((h) => [h.id, h]));
  for (const f of frames) {
    const hub = hosts.get(f.env);
    if (hub) paths.push({ ...edge(hub, f, f.active), color: hub.color });
  }
  for (const n of cards) {
    // A loose root connects straight to its machine.
    const parent = index.get(n.parent) || (!n.frame && hosts.get(n.env));
    if (parent && parent !== n) {
      n.topPort = parent.y + parent.h <= n.y;
      paths.push(
        edge(parent, n, live(n.state), !!parent.env && parent.env !== n.env),
      );
    }
  }
  const tiles = [
    ...freeTiles(state, allNodes, query, new Set(base.frames.map((f) => f.id))),
    ...owned,
    ...pinnedTiles(state, allNodes, index),
  ];
  return finish(cards, hubs, frames, tiles, paths);
}

// Live hides everything that isn't running, in place: the board keeps the
// layout of `surface` (Home's) and only the cards in `keep`, their frames and
// their panels stay. Wires are drawn again between what is left, so nothing
// that stays on the board moves.
export function subset(surface, keep) {
  const cards = surface.cards.filter((n) => keep.has(n.id));
  const index = new Map(cards.map((n) => [n.id, n]));
  const hosts = new Map(surface.hubs.map((h) => [h.id, h]));
  const used = new Set(cards.map((n) => n.frame).filter(Boolean));
  const frames = surface.frames.filter((f) => used.has(f.id));
  const tiles = surface.tiles.filter((t) =>
    t.owner && surface.cards.some((n) => n.id === t.owner)
      ? index.has(t.owner)
      : !t.frame || used.has(t.frame),
  );
  const paths = [];
  for (const f of frames) {
    const hub = hosts.get(f.env);
    if (hub) paths.push({ ...edge(hub, f, f.active), color: hub.color });
  }
  for (const n of cards) {
    const parent = index.get(n.parent) || (!n.frame && hosts.get(n.env));
    if (parent && parent !== n) {
      n.topPort = parent.y + parent.h <= n.y;
      paths.push(
        edge(parent, n, live(n.state), !!parent.env && parent.env !== n.env),
      );
    }
  }
  for (const t of tiles) {
    const owner = index.get(t.owner);
    if (owner) paths.push(edge(owner, t, true));
  }
  return { ...surface, cards, frames, tiles, paths };
}
