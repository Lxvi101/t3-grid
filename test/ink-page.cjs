// A bare drawing layer in a real browser, for the tests that need no Fleet.
const { chromium } = require("playwright-core");
const path = require("node:path");
const root = path.join(__dirname, "..");
const html =
  '<!doctype html><link rel="stylesheet" href="/fleet.css"><dialog id="t3-fleet" data-theme="dark"><button data-action="ink"></button><div class="board"></div></dialog>';
exports.launch = () => chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
exports.inkPage = async (browser, { before, viewport = { width: 1280, height: 800 } } = {}) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !m.location().url.endsWith("favicon.ico")) page.errors.push(m.text());
  });
  await page.route("https://desktop.test/**", (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/favicon.ico") return r.fulfill({ status: 204 });
    return p === "/"
      ? r.fulfill({ contentType: "text/html", body: html })
      : r.fulfill({ path: path.join(root, p) });
  });
  await page.goto("https://desktop.test/");
  if (before) await page.evaluate(before);
  page.start = () =>
    page.evaluate(async () => {
      const { drawing } = await import("/drawing.js");
      const dialog = document.querySelector("dialog"),
        board = dialog.querySelector(".board");
      dialog.showModal();
      const noop = () => {};
      window.cam = { x: 0, y: 0, z: 1 };
      window.cards = [];
      window.notes = [];
      window.move = () => {
        ink.viewport();
        board.style.transformOrigin = "0 0";
        board.style.transform = `translate3d(${cam.x}px,${cam.y}px,0) scale(${cam.z})`;
      };
      window.ink = drawing({
        dialog,
        board,
        view: () => cam,
        pan: (dx, dy) => {
          cam.x += dx;
          cam.y += dy;
          move();
        },
        targets: () => cards,
        boxOf: (id) => cards.find((c) => c.id === id),
        notify: (m) => notes.push(m),
        share: noop,
        hideEmpty: noop,
        onLoad: noop,
      });
      window.drawn = () => document.querySelector(".ink-art").drawn;
      window.frame = () =>
        new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      window.saved = () =>
        new Promise((ok) => {
          const open = indexedDB.open("fleet.drawing");
          open.onsuccess = () => {
            const read = open.result.transaction("objects").objectStore("objects").getAll();
            read.onsuccess = () => {
              open.result.close();
              ok(read.result);
            };
          };
        });
      // How much ink the finished canvas has near a point of the window.
      window.inkAt = (x, y, r = 4) => {
        const c = document.querySelector(".ink-art"),
          b = c.getBoundingClientRect(),
          k = c.width / b.width;
        if (c.width < 2) return 0;
        const { data } = c
          .getContext("2d")
          .getImageData(Math.round((x - r - b.x) * k), Math.round((y - r - b.y) * k), Math.ceil(2 * r * k), Math.ceil(2 * r * k));
        let n = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 40) n++;
        return n;
      };
      await ink.toggle();
    });
  await page.start();
  page.drag = async (x, y, x2, y2, steps = 8) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps });
    await page.mouse.up();
  };
  page.drawn = () => page.evaluate(() => drawn());
  return page;
};
