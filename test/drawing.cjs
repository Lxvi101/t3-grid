const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const src = path.resolve(__dirname, "..");
const harness = fs.readFileSync(path.join(__dirname, "interaction.cjs"), "utf8");
const shell = harness
  .split("const shell = `")[1]
  .split("`;\n(async")[0]
  .replace(
    "install({",
    `install({
  composerDrafts:()=>({addImages(target,[image]){window.attachedInk={target,bytes:image.file.size};return [image.id]},appendPersistedAttachments(){}}),`,
  );
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  try {
    page.setDefaultTimeout(3500);
    const errors = [],
      sdk = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url()),
        p = url.pathname;
      if (url.hostname !== "desktop.test") return route.fulfill({ json: {} });
      if (p.startsWith("/whiteboard/")) sdk.push(p);
      return p === "/"
        ? route.fulfill({ body: shell, contentType: "text/html" })
        : route.fulfill({ path: path.join(src, p) });
    });
    async function open() {
      await page.goto("https://desktop.test/");
      await page.getByLabel("Fleet", { exact: true }).click();
      await page.locator(".node").first().waitFor();
    }
    const drag = async (x, y, x2, y2, steps = 10) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x2, y2, { steps });
      await page.mouse.up();
    };
    const mode = page.getByLabel("Draw on canvas", { exact: true }),
      bar = page.locator(".ink-bar"),
      dock = page.locator(".ink-dock"),
      styles = page.locator(".ink-styles"),
      input = page.getByLabel("Drawing text");
    // The finished canvas lists what it shows, in window coordinates.
    const drawn = (kind) =>
      page.evaluate((kind) => document.querySelector(".ink-art").drawn.filter((s) => !kind || s.kind === kind), kind);
    const only = async (kind) => {
      const list = await drawn(kind);
      assert.equal(list.length, 1, kind + ": " + list.length);
      return list[0];
    };
    const count = async (kind, n) => assert.equal((await drawn(kind)).length, n, kind);
    const chosen = () => page.evaluate(() => document.querySelector(".ink-overlay").chosen);
    const handles = () => page.evaluate(() => document.querySelector(".ink-overlay").handles);
    const near = (a, b, by = 2, why = "") => assert.ok(Math.abs(a - b) < by, `${why} ${a} is not ${b}`);
    const shot = (name) => process.env.FLEET_SCREENSHOTS && page.screenshot({ path: `/tmp/ink-${name}.png` });

    await open();
    await page.getByLabel("Back to T3 Code").click();
    await page.getByLabel("Fleet", { exact: true }).click();
    await page.keyboard.press("d");
    await bar.waitFor();
    assert.equal(await page.getByLabel("Draw", { exact: true }).getAttribute("aria-pressed"), "true");

    // Ink reaches the top of the window: the header neither covers it nor
    // makes the strip a handle for moving the window.
    const header = await page.locator("#t3-fleet header").evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.backgroundImage, s.webkitAppRegion || s.getPropertyValue("app-region") || s.getPropertyValue("-webkit-app-region")];
    });
    assert.equal(header[0], "none");
    assert.notEqual(header[1], "drag");

    // Ink: what is saved is what was drawn, and the pen stays selected.
    await drag(1035, 640, 1245, 649);
    const ink = await only("pen");
    near(ink.rect.x, 1035); near(ink.rect.x + ink.rect.width, 1245);
    assert.ok(ink.points.length >= 8);
    assert.equal((await chosen()).drawings.length, 0);
    // Shift draws straight, whatever the hand does.
    await page.mouse.move(1035, 680);
    await page.mouse.down();
    await page.keyboard.down("Shift");
    await page.mouse.move(1150, 690, { steps: 5 });
    await page.mouse.move(1240, 684, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    const straight = (await drawn("pen"))[1];
    assert.ok(straight.rect.height < 1 && straight.rect.width > 190, JSON.stringify(straight.rect));
    await page.keyboard.press("Meta+z");
    await count("pen", 1);
    await page.keyboard.press("Meta+Shift+z");
    await count("pen", 2);
    // Escape is the one way to throw a stroke away.
    await page.mouse.move(1035, 720);
    await page.mouse.down();
    await page.mouse.move(1150, 730, { steps: 4 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await count("pen", 2);
    // The eraser takes what it crosses in one undo, even on a fast sweep.
    await page.keyboard.press("e");
    await drag(1140, 600, 1141, 720, 1);
    await count("pen", 0);
    await page.keyboard.press("Meta+z");
    await count("pen", 2);

    // Shapes, their labels and their style.
    await page.keyboard.press("r");
    await drag(1030, 305, 1290, 475);
    let rect = await only("rect");
    near(rect.rect.width, 260); near(rect.rect.height, 170);
    assert.equal((await chosen()).drawings[0], rect.id);
    assert.equal(await page.getByLabel("Select", { exact: true }).getAttribute("aria-pressed"), "true");
    await styles.getByLabel("Pattern fill").click();
    assert.equal((await only("rect")).fill, "hachure");
    await styles.getByLabel("No fill").click();
    await styles.getByLabel("Blue", { exact: true }).click();
    await styles.getByLabel("Opacity").fill("50");
    await page.keyboard.press("Meta+Alt+c");
    await styles.getByLabel("Red", { exact: true }).click();
    await page.keyboard.press("Meta+Alt+v");
    rect = await only("rect");
    assert.deepEqual([rect.color, rect.opacity], ["#4263eb", 0.5]);
    await styles.getByLabel("Opacity").fill("100");
    await page.keyboard.press("Enter");
    await input.waitFor();
    await page.keyboard.type("Release plan");
    await page.keyboard.press("Enter");
    assert.equal((await only("rect")).text, "Release plan");
    await page.keyboard.press("Meta+d");
    await count("rect", 2);
    await page.keyboard.press("Meta+z");
    await count("rect", 1);
    // Resize from a corner, turn from the handle above.
    await page.mouse.click(1031, 400);
    const corner = (await handles()).find((h) => h.corner === 2);
    await drag(corner.x, corner.y, corner.x + 20, corner.y - 30);
    rect = await only("rect");
    near(rect.rect.width, 280); near(rect.rect.height, 140);
    const top = (await handles()).find((h) => h.turn);
    await page.keyboard.down("Shift");
    await drag(top.x, top.y, top.x + 90, top.y + 60);
    await page.keyboard.up("Shift");
    assert.ok(Math.abs((((await only("rect")).angle * 12) / Math.PI) % 1) < 1e-6, "turns in steps of 15°");
    await page.keyboard.press("Meta+z");
    await page.keyboard.press("Meta+z");
    near((await only("rect")).rect.height, 170);
    await page.keyboard.press("Escape");

    // Text on its own: Enter and Escape both keep it.
    await page.keyboard.press("t");
    await page.mouse.click(1060, 540);
    const initial = await input.boundingBox();
    assert.ok(initial.width < 50 && initial.height < 50);
    await page.keyboard.type("Draft the release");
    assert.ok((await input.boundingBox()).width > initial.width);
    const grip = await page.locator(".ink-scale-text").boundingBox();
    await drag(grip.x + 5, grip.y + 5, grip.x + 48, grip.y + 16);
    assert.ok((await input.boundingBox()).height > initial.height);
    await styles.getByLabel("Serif", { exact: true }).click();
    assert.ok(await input.isVisible(), "styling keeps the editor open");
    await shot("text");
    await page.keyboard.press("Enter");
    let text = await only("text");
    assert.ok(text.font > 24 && text.family === "serif");
    await page.mouse.dblclick(text.rect.x + 20, text.rect.y + 12);
    await input.waitFor();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await page.keyboard.press("Escape");
    assert.equal((await only("text")).text, "Draft the release!");
    await page.keyboard.press("Meta+z");
    assert.equal((await only("text")).text, "Draft the release");

    // Groups move and select together.
    await page.keyboard.press("Meta+a");
    await page.keyboard.press("Meta+g");
    assert.equal(new Set((await drawn()).map((s) => s.group)).size, 1);
    await page.keyboard.press("Escape");
    text = await only("text");
    await page.mouse.click(text.rect.x + 20, text.rect.y + 12);
    assert.equal((await chosen()).drawings.length, 4);
    await page.keyboard.press("Meta+g");
    // A click on one of several selected objects keeps only that one.
    await page.mouse.click(text.rect.x + 20, text.rect.y + 12);
    assert.deepEqual((await chosen()).drawings, [text.id]);
    await page.keyboard.press("Escape");

    // Arrows attach to cards and bend.
    const card = page.locator(".node").first(),
      r = await card.boundingBox();
    await page.keyboard.press("a");
    await drag(r.x + r.width / 2, r.y + r.height / 2, 1034, 380);
    const start = await only("arrow");
    assert.ok(start.start && start.end === rect.id);
    near(start.rect.x, r.x + r.width + 6, 4, "starts at the card's edge");
    const bend = async (index, dy) => {
      const g = (await handles()).filter((h) => h.insert != null)[index];
      await drag(g.x, g.y, g.x, g.y + dy);
      return { x: g.x, y: g.y + dy };
    };
    await bend(0, 170);
    assert.equal((await only("arrow")).bends.length, 1);
    const second = await bend(1, -80);
    assert.equal((await only("arrow")).bends.length, 2);
    await page.mouse.dblclick(second.x, second.y);
    assert.equal((await only("arrow")).bends.length, 1);
    await styles.getByLabel("Elbow").click();
    assert.equal((await handles()).length, 2);
    await styles.getByLabel("Rounded", { exact: true }).click();
    assert.equal((await handles()).length, 5);
    await styles.getByLabel("Start arrowhead").click();
    await styles.getByLabel("Dot head").click();
    await styles.getByLabel("Swap arrowheads").click();
    assert.deepEqual([(await only("arrow")).startHead, (await only("arrow")).endHead], ["arrow", "dot"]);
    await shot("arrows");
    await bar.getByText("Done").click();
    await bar.waitFor({ state: "hidden" });
    // Done leaves the drawing up, and arrows follow their card.
    await drag(r.x + 28, r.y + 15, r.x + 98, r.y + 65);
    near((await only("arrow")).a.y - start.a.y > 20 ? 0 : 9, 0, 1, "the arrow follows its card");

    // The main canvas selects across both layers at the current zoom.
    await page.evaluate(() => document.activeElement?.blur());
    const beforeCard = await card.boundingBox();
    rect = await only("rect");
    const transform = () => page.locator(".board").evaluate((el) => el.style.transform);
    const camera = await transform();
    await drag(1340, 585, beforeCard.x + 10, beforeCard.y + 20);
    assert.equal(await transform(), camera);
    assert.ok((await chosen()).cards.length > 0);
    assert.ok((await chosen()).drawings.includes(rect.id));
    await drag(1150, 420, 1190, 446);
    const shifted = async (dx, dy) => {
      const b = await card.boundingBox(),
        s = (await only("rect")).rect;
      near(b.x - beforeCard.x, dx); near(b.y - beforeCard.y, dy);
      near(s.x - rect.rect.x, dx); near(s.y - rect.rect.y, dy);
    };
    await shifted(40, 26);
    await page.keyboard.down("Space");
    await drag(1340, 590, 1290, 540);
    await page.keyboard.up("Space");
    assert.notEqual(await transform(), camera);
    await shifted(-10, -24);
    await page.keyboard.press("Escape");
    assert.deepEqual(await chosen(), { drawings: [], cards: [] });

    // The same from inside drawing mode, and the hand tool pans.
    await page.keyboard.press("d");
    await bar.waitFor();
    await page.keyboard.press("v");
    await drag(1340, 585, beforeCard.x + 10, beforeCard.y + 20);
    assert.ok((await chosen()).cards.length > 0);
    await drag(beforeCard.x + 20, beforeCard.y + 20, beforeCard.x + 50, beforeCard.y + 50);
    await shifted(20, 6);
    // Undo takes back the arrowheads, not the drawings' half of the move.
    await page.keyboard.press("Meta+z");
    assert.equal((await only("arrow")).endHead, "arrow");
    await shifted(20, 6);
    await page.keyboard.press("Meta+Shift+z");
    assert.equal((await only("arrow")).endHead, "dot");
    await page.keyboard.press("h");
    await drag(1340, 560, 1330, 550);
    await shifted(10, -4);
    await drag(1330, 550, 1340, 560);

    // More shapes, from the menu. An empty one is picked with a click inside.
    await dock.getByLabel("More tools").click();
    await dock.getByLabel("Ellipse").click();
    await drag(275, 590, 440, 720);
    await count("ellipse", 1);
    await page.keyboard.down("Alt");
    await drag(357, 655, 507, 700);
    await page.keyboard.up("Alt");
    await count("ellipse", 2);
    await page.keyboard.press("Backspace");
    await count("ellipse", 1);
    await page.mouse.click(1340, 800);
    await page.mouse.click(357, 655);
    await page.keyboard.press("Backspace");
    await count("ellipse", 0);
    await page.keyboard.press("Meta+z");
    await count("ellipse", 1);
    // A sticky note opens ready to type.
    await page.keyboard.press("n");
    await page.mouse.click(120, 300);
    await page.keyboard.type("Ask about the rollout");
    await page.keyboard.press("Enter");
    assert.equal((await only("note")).text, "Ask about the rollout");
    // Right click opens Fleet's menu for the drawing and stays in the mode.
    const note = (await only("note")).rect;
    await page.mouse.click(note.x + 30, note.y + 30, { button: "right" });
    await page.getByRole("menuitem", { name: /^Delete/ }).click();
    await count("note", 0);
    assert.ok(await bar.isVisible());
    await page.keyboard.press("Meta+z");
    // Copy and paste.
    await page.mouse.click(note.x + 30, note.y + 30);
    await page.keyboard.press("Meta+c");
    await page.mouse.move(150, 600);
    await page.locator(".ink-input").evaluate((el) =>
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true })));
    await count("note", 2);
    await shot("mode");
    await bar.getByText("Done").click();

    // An image dropped on the canvas becomes a drawing object.
    await page.locator(".board").evaluate(async (el) => {
      const c = document.createElement("canvas"),
        t = new DataTransfer();
      t.items.add(new File([await new Promise((ok) => c.toBlob(ok))], "sample.png", { type: "image/png" }));
      el.dispatchEvent(new DragEvent("drop", { dataTransfer: t, clientX: 720, clientY: 490, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(() => document.querySelector(".ink-art").drawn.some((s) => s.kind === "image"));
    await page.keyboard.press("[");
    assert.equal((await drawn())[0].kind, "image", "sent to the back");
    await page.keyboard.press("Meta+a");
    await bar.getByText("To agent").click();
    await page.getByRole("menuitem", { name: "Existing thread" }).click();
    await page.getByRole("menuitem", { name: /Improve the card layout/ }).click();
    await page.waitForFunction(() => window.attachedInk?.bytes > 1000);

    // A retired object and a partial connector must not break fit or editing.
    const last = (await drawn()).length;
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("fleet.drawing");
          req.onsuccess = () => {
            const tx = req.result.transaction("objects", "readwrite");
            tx.objectStore("objects").put({ id: "old", kind: "retired", order: 100 });
            tx.objectStore("objects").put({ id: "broken", kind: "arrow", order: 101 });
            tx.oncomplete = resolve;
            tx.onabort = reject;
          };
        }),
    );
    await open();
    await page.getByText("2 unsupported").waitFor();
    await page.waitForFunction((n) => document.querySelector(".ink-art").drawn.length === n, last);
    assert.equal((await only("arrow")).endHead, "dot");
    assert.equal((await only("arrow")).bends.length, 1);
    await mode.click();
    await bar.waitFor();

    // In a narrow window everything still fits, and styles open on demand.
    await page.setViewportSize({ width: 375, height: 560 });
    assert.ok(await styles.isHidden());
    await bar.getByLabel("Drawing style").click();
    await styles.waitFor();
    for (const panel of [bar, dock.locator(".ink-tools"), styles]) {
      const b = await panel.boundingBox();
      assert.ok(b.x >= 0 && b.x + b.width <= 375 && b.y + b.height <= 560, JSON.stringify(b));
    }
    await styles.getByLabel("Light blue").click();
    assert.equal(await bar.locator("[data-cmd=panel] span").evaluate((el) => el.style.background), "rgb(77, 171, 247)");
    await page.keyboard.press("Escape");
    assert.ok(await styles.isHidden());
    assert.ok(await bar.isVisible());
    assert.deepEqual(sdk, []);
    assert.deepEqual(errors, []);
    console.log(
      "Ink, shapes, text, arrows on live cards, mixed selections, undo, menu, images, draft export and restore passed",
    );
  } finally {
    await browser.close();
  }
})();
