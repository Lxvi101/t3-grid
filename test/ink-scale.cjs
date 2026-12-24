// Drawing, panning and zooming with thousands of strokes on the board.
const assert = require("node:assert/strict");
const { launch, inkPage } = require("./ink-page.cjs");
const count = Number(process.env.STROKES || 10000);
(async () => {
  const browser = await launch();
  try {
    const page = await inkPage(browser);
    await page.evaluate(
      (count) =>
        new Promise((ok, fail) => {
          const open = indexedDB.open("fleet.drawing", 1);
          open.onsuccess = () => {
            const tx = open.result.transaction("objects", "readwrite"),
              store = tx.objectStore("objects");
            // Records as earlier Fleet versions wrote them.
            for (let i = 0; i < count; i++) {
              const x = (i % 200) * 64,
                y = Math.floor(i / 200) * 48;
              store.put({
                id: String(i), order: i, kind: "pen", x, y, w: 42, h: 20,
                size: 3, color: "#ff965b", stroke: "rough", fill: "none", opacity: "1",
                points: Array.from({ length: 8 }, (_, j) => ({ x: x + j * 6, y: y + (j % 3) * 10 })),
              });
            }
            tx.oncomplete = ok;
            tx.onabort = fail;
          };
        }),
      count,
    );
    await page.reload();
    const t0 = Date.now();
    await page.start();
    const loadMs = Date.now() - t0;
    const stats = await page.evaluate(async () => {
      const now = () => performance.now(),
        next = () => new Promise((ok) => requestAnimationFrame(ok));
      await frame();
      const total = drawn().length,
        surface = document.querySelector(".ink-input");
      const send = (type, x) =>
        surface.dispatchEvent(
          new PointerEvent(type, {
            clientX: x, clientY: 500 + Math.sin(x / 20) * 20, pointerId: 1, bubbles: true,
            buttons: type === "pointerup" ? 0 : 1,
          }),
        );
      // Time spent in each frame's own work, and the frames themselves.
      const sample = async (n, work) => {
        const busy = [], gaps = [];
        for (let i = 0; i < n; i++) {
          const t = now();
          work(i);
          await next();
          const from = now();
          await new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = ok; c.port2.postMessage(0); });
          busy.push(now() - from);
          gaps.push(now() - t);
        }
        const p95 = (list) => +list.sort((a, b) => a - b)[Math.floor(list.length * 0.95)].toFixed(1);
        return { p95Work: p95(busy), p95Frame: p95(gaps) };
      };
      send("pointerdown", 150);
      const drawing = await sample(60, (i) => send("pointermove", 150 + i * 10));
      let t = now();
      send("pointerup", 750);
      await frame();
      const commitMs = Math.round(now() - t);
      const painted = inkAt(400, 500 + Math.sin(20) * 20, 6);
      const pan = await sample(60, (i) => { cam.x = -i * 40; cam.y = -i * 7; move(); });
      const zoom = await sample(40, (i) => { cam.z = 1 - i * 0.02; move(); });
      Object.assign(cam, { x: 0, y: 0, z: 0.1 });
      t = now();
      move();
      await frame();
      const overviewMs = Math.round(now() - t);
      // Every sampled stroke is still visible from far out.
      let seen = 0, checked = 0;
      for (const s of drawn().slice(0, 400)) {
        if (s.rect.x > 1200 || s.rect.y > 700) continue;
        checked++;
        if (inkAt(s.rect.x + s.rect.width / 2, s.rect.y + s.rect.height / 2, 3)) seen++;
      }
      return { total, drawing, commitMs, painted, pan, zoom, overviewMs, seen, checked };
    });
    console.log({ count, loadMs, ...stats });
    assert.equal(stats.total, count);
    assert.ok(stats.painted > 0, "the new stroke is painted");
    assert.ok(stats.checked > 100 && stats.seen === stats.checked, "strokes stay visible from far out");
    assert.ok(stats.drawing.p95Work < 12, "drawing stays under a frame");
    assert.deepEqual(page.errors, []);
  } finally {
    await browser.close();
  }
})();
