// Every way a stroke could once be lost. Each case draws, is interrupted, and
// must leave its ink on the canvas and in storage.
const assert = require("node:assert/strict");
const { launch, inkPage } = require("./ink-page.cjs");

const begin = async (p, y = 300) => {
  await p.mouse.move(300, y);
  await p.mouse.down();
  await p.mouse.move(500, y + 40, { steps: 8 });
};
// Pointer events a real mouse can't be made to send, like a missing release.
const send = (p, events) =>
  p.evaluate((events) => {
    const s = document.querySelector(".ink-input");
    for (const [type, x, y] of events)
      s.dispatchEvent(
        new PointerEvent(type, {
          clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true,
          buttons: type === "pointerup" ? 0 : 1,
        }),
      );
  }, events);
const failSaves = (count) => `(() => {
  const put = IDBObjectStore.prototype.put;
  let left = ${count};
  IDBObjectStore.prototype.put = function (...a) {
    const request = put.apply(this, a);
    if (left > 0) { left--; this.transaction.abort(); }
    return request;
  };
})()`;

// name: [expected objects, what happens]
const cases = {
  "a plain stroke": [1, async (p) => { await begin(p); await p.mouse.up(); }],
  "a tap": [1, async (p) => { await p.mouse.move(300, 300); await p.mouse.down(); await p.mouse.up(); }],
  "a 2px tick": [1, async (p) => { await p.drag(300, 300, 302, 301, 1); }],
  "a flick with no move between": [1, (p) => send(p, [["pointerdown", 300, 300], ["pointerup", 380, 300]])],
  "the window losing focus": [1, async (p) => {
    await begin(p);
    await p.evaluate(() => window.dispatchEvent(new Event("blur")));
    await p.mouse.move(600, 360);
    await p.mouse.up();
  }],
  "a cancelled pointer": [1, async (p) => { await begin(p); await send(p, [["pointercancel", 0, 0]]); await p.mouse.up(); }],
  "Done": [1, async (p) => { await begin(p); await p.evaluate(() => ink.close()); await p.mouse.up(); }],
  "a right click": [1, async (p) => {
    await begin(p);
    assert.equal(await p.evaluate(() => ink.context({ clientX: 500, clientY: 340 })), null);
    await p.mouse.move(600, 360);
    await p.mouse.up();
  }],
  "a tool key": [1, async (p) => { await begin(p); await p.keyboard.press("v"); await p.keyboard.press("Backspace"); await p.mouse.up(); }],
  "a release that never arrives": [2, async (p) => {
    await begin(p);
    await send(p, [["pointerdown", 300, 500], ["pointermove", 380, 500], ["pointermove", 460, 500], ["pointerup", 460, 500]]);
    await p.mouse.up();
  }],
  "an image that finishes importing": [2, async (p) => {
    await begin(p);
    await p.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = c.height = 40;
      const file = new File([await new Promise((ok) => c.toBlob(ok))], "a.png", { type: "image/png" });
      await ink.drop([file], { clientX: 700, clientY: 500 });
    });
    await p.mouse.move(560, 350);
    await p.mouse.up();
  }],
  "a reload": [1, async (p) => {
    await begin(p);
    await p.reload();
    await p.start();
    await p.mouse.up();
  }],
  "a closed database": [2, async (p) => {
    await p.evaluate(() => {
      const open = IDBDatabase.prototype.transaction;
      let once = true;
      IDBDatabase.prototype.transaction = function (...a) {
        if (once && a[1] === "readwrite") { once = false; this.close(); }
        return open.apply(this, a);
      };
    });
    await begin(p);
    await p.mouse.up();
    await begin(p, 420);
    await p.mouse.up();
  }],
  "saves that keep failing": [2, async (p) => {
    await p.evaluate(failSaves(4));
    await begin(p);
    await p.mouse.up();
    // Fleet says so, and stops saying so once it is saved.
    const chip = p.locator("[data-cmd=retry]");
    await chip.waitFor();
    await begin(p, 420);
    await p.mouse.up();
    await chip.waitFor({ state: "hidden" });
  }],
  "a scribble of 20,000 points": [4, async (p) => {
    // Long strokes continue as another in the same group.
    await p.evaluate(async () => {
      const s = document.querySelector(".ink-input");
      const fire = (type, i) => s.dispatchEvent(new PointerEvent(type, {
        clientX: 640 + Math.cos(i / 40) * (100 + i / 100), clientY: 400 + Math.sin(i / 40) * (100 + i / 100),
        pointerId: 1, bubbles: true, buttons: type === "pointerup" ? 0 : 1,
      }));
      fire("pointerdown", 0);
      for (let i = 1; i < 20000; i++) fire("pointermove", i);
      fire("pointerup", 20000);
    });
    const list = await p.drawn();
    assert.equal(new Set(list.map((s) => s.group)).size, 1);
    assert.ok(list.reduce((n, s) => n + s.points.length, 0) >= 20000);
  }],
};
(async () => {
  const browser = await launch();
  const problems = [];
  const names = Object.keys(cases);
  // A few pages at a time: enough to be quick without starving any of them.
  const worker = async () => {
    for (let name; (name = names.shift()); ) {
      const [count, run] = cases[name],
        page = await inkPage(browser);
      try {
        await run(page);
        await page.evaluate(() => frame());
        const ids = (await page.drawn()).map((s) => s.id).sort();
        assert.equal(ids.length, count, "objects on the canvas");
        let stored;
        for (const end = Date.now() + 8000; Date.now() < end; await page.waitForTimeout(60)) {
          stored = (await page.evaluate(() => saved())).map((s) => s.id).sort();
          if (stored.length === count) break;
        }
        assert.deepEqual(stored, ids, "objects in storage");
        for (const s of await page.drawn()) {
          if (s.kind !== "pen") continue;
          const q = s.points[s.points.length >> 1];
          assert.ok(await page.evaluate(({ x, y }) => inkAt(x, y), q), "ink is painted");
        }
        assert.deepEqual(page.errors, []);
      } catch (error) {
        problems.push(name + ": " + error.message);
      }
      await page.context().close();
    }
  };
  const total = names.length;
  await Promise.all(Array.from({ length: 5 }, worker));
  await browser.close();
  assert.deepEqual(problems, []);
  console.log(`Ink survives ${total} interruptions`);
})();
