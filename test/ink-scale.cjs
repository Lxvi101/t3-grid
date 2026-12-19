const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.route("https://desktop.test/**", (r) => {
      const p = new URL(r.request().url()).pathname;
      return p === "/"
        ? r.fulfill({
            contentType: "text/html",
            body: '<!doctype html><link rel="stylesheet" href="/fleet.css"><dialog id="t3-fleet"><button data-action="ink"></button><div class="board"></div></dialog>',
          })
        : r.fulfill({ path: path.join(__dirname, "..", p) });
    });
    await page.goto("https://desktop.test/");
    const stats = await page.evaluate(
      async (count) => {
        const { drawing } = await import("/drawing.js");
        const dialog = document.querySelector("dialog"),
          board = dialog.querySelector(".board");
        dialog.showModal();
        const camera = { x: 0, y: 0, z: 1 };
        const noop = () => {};
        const ink = drawing({
          dialog,
          board,
          view: () => camera,
          targets: () => [],
          boxOf: noop,
          notify: console.error,
          hideEmpty: noop,
          onLoad: noop,
        });
        await new Promise((ok, fail) => {
          const req = indexedDB.open("fleet.drawing", 1);
          req.onupgradeneeded = () => req.result.createObjectStore("objects", { keyPath: "id" });
          req.onsuccess = () => {
            const tx = req.result.transaction("objects", "readwrite"),
              store = tx.objectStore("objects");
            for (let i = 0; i < count; i++) {
              const x = (i % 200) * 64,
                y = Math.floor(i / 200) * 48;
              store.put({
                id: String(i),
                order: i,
                kind: "pen",
                x,
                y,
                w: 42,
                h: 20,
                size: 3,
                color: "#ff965b",
                stroke: "rough",
                fill: "none",
                points: Array.from({ length: 8 }, (_, j) => ({
                  x: x + j * 6,
                  y: y + (j % 3) * 10,
                })),
              });
            }
            tx.oncomplete = ok;
            tx.onabort = fail;
          };
        });
        const now = () => performance.now(),
          frame = () => new Promise((ok) => requestAnimationFrame(ok));
        const start = now();
        await ink.toggle();
        await frame();
        await frame();
        const loadMs = Math.round(now() - start),
          mounted = board.querySelectorAll("[data-drawing]").length;
        const surface = dialog.querySelector(".ink-input");
        surface.setPointerCapture = noop;
        const send = (type, x) =>
          surface.dispatchEvent(
            new PointerEvent(type, {
              clientX: x,
              clientY: 500 + Math.sin(x) * 20,
              pointerId: 1,
              bubbles: true,
            }),
          );
        send("pointerdown", 150);
        const times = [];
        for (let i = 0; i < 32; i++) {
          const t = now();
          send("pointermove", 150 + i * 20);
          await frame();
          times.push(now() - t);
        }
        const end = now();
        send("pointerup", 790);
        const commitMs = Math.round(now() - end);
        times.sort((a, b) => a - b);
        camera.x = -9600;
        board.style.transform = "translateX(-9600px)";
        ink.viewport?.();
        await frame();
        await frame();
        const first = board.querySelector("[data-drawing] path").getAttribute("d");
        camera.x = 0;
        camera.z = 0.05;
        board.style.transform = "scale(0.05)";
        const zoomStart = now();
        ink.viewport();
        await frame();
        await frame();
        const overviewMs = Math.round(now() - zoomStart);
        const overviewNodes = board.querySelectorAll("[data-drawing]").length;
        const overviewStrokes = [...board.querySelectorAll("[data-drawing] path")].reduce(
          (n, p) => n + p.getAttribute("d").split("M").length - 1,
          0,
        );
        return {
          count,
          overviewMs,
          overviewNodes,
          overviewStrokes,
          loadMs,
          mounted,
          commitMs,
          medianFrameMs: +times[16].toFixed(1),
          p95FrameMs: +times[30].toFixed(1),
          first,
        };
      },
      Number(process.env.STROKES || 10000),
    );
    const { first, ...metrics } = stats;
    console.log(metrics);
    assert.ok(
      stats.overviewStrokes >= Math.min(60000, stats.count) && stats.overviewNodes < 1000,
    );
    assert.ok(stats.mounted > 0 && stats.mounted < 1500);
    assert.ok(parseFloat(first.slice(1)) > 8000);
  } finally {
    await browser.close();
  }
})();
