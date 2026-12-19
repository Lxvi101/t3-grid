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
    const drag = async (x, y, x2, y2) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x2, y2, { steps: 10 });
      await page.mouse.up();
    };
    const mode = page.getByLabel("Draw on canvas", { exact: true }),
      bar = page.locator(".ink-tools");
    const shape = (k) => page.locator('[data-drawing="' + k + '"]');
    await open();
    await page.getByLabel("Back to T3 Code").click();
    const composer = page.getByLabel("Composer", { exact: true });
    await composer.fill("unfinished draft");
    await page.getByLabel("Fleet", { exact: true }).click();
    await page.keyboard.press("d");
    assert.equal(await composer.inputValue(), "unfinished draft");
    await bar.waitFor();
    const styleButton = bar.getByLabel("Drawing style", { exact: true });
    const options = bar.locator(".ink-style");
    assert.ok(await options.isHidden());
    await styleButton.click();
    assert.ok(await options.isVisible());
    await page.keyboard.press("Escape");
    assert.ok(await options.isHidden());
    assert.ok(await bar.isVisible());
    await page.keyboard.press("r");
    await drag(1030, 305, 1290, 475);
    await shape("rect").waitFor();
    assert.equal(await shape("rect").locator("path").count(), 2);
    assert.ok((await shape("rect").locator("path").first().getAttribute("d")).endsWith("Z"));
    await styleButton.click();
    if (process.env.FLEET_SCREENSHOTS) await page.screenshot({ path: "/tmp/ink-styles.png" });
    await bar.getByLabel("Hatch", { exact: true }).click();
    assert.ok((await shape("rect").locator("path").count()) > 2);
    await bar.getByLabel("No fill").click();
    await bar.getByLabel("50%", { exact: true }).click();
    await page.keyboard.press("Meta+Alt+c");
    await bar.getByLabel("100%", { exact: true }).click();
    await page.keyboard.press("Meta+Alt+v");
    assert.equal(await shape("rect").getAttribute("opacity"), "0.5");
    await bar.getByLabel("100%", { exact: true }).click();
    await page.keyboard.press("Meta+d");
    assert.equal(await shape("rect").count(), 2);
    await page.keyboard.press("Meta+z");
    assert.equal(await shape("rect").count(), 1);
    await page.keyboard.press("t");
    await page.mouse.click(1060, 355);
    const input = page.getByLabel("Drawing text");
    const initial = await input.boundingBox();
    assert.ok(initial.width < 50 && initial.height < 50);
    await page.keyboard.type("Draft the release");
    assert.ok((await input.boundingBox()).width > initial.width);
    const handle = await page.locator(".ink-scale-text").boundingBox();
    await drag(handle.x + 5, handle.y + 5, handle.x + 48, handle.y + 16);
    assert.ok((await input.boundingBox()).height > initial.height);
    if (process.env.FLEET_SCREENSHOTS) await page.screenshot({ path: "/tmp/ink-text.png" });
    await page.keyboard.press("Enter");
    await shape("text").waitFor();
    assert.ok(Number(await shape("text").locator("text").getAttribute("font-size")) > 24);
    await page.mouse.dblclick(1070, 365);
    await input.waitFor();
    assert.ok(await shape("text").isHidden());
    await page.keyboard.press("Escape");
    assert.ok(await shape("text").isVisible());
    await page.keyboard.press("Meta+a");
    await page.keyboard.press("Meta+g");
    await styleButton.click();
    await bar.getByText("Ungroup", { exact: true }).waitFor();
    await page.mouse.click(1000, 620);
    await page.mouse.click(1070, 365);
    await styleButton.click();
    await bar.getByText("Ungroup", { exact: true }).waitFor();
    await bar.getByText("Ungroup", { exact: true }).click();
    const card = page.locator(".node").first(),
      r = await card.boundingBox();
    await page.keyboard.press("a");
    await drag(r.x + r.width / 2, r.y + r.height / 2, 1040, 380);
    await shape("arrow").waitFor();
    const arrow = () => shape("arrow").locator("path").first().getAttribute("d");
    const grip = (type) => page.locator('[data-grip="' + type + '"]');
    async function bend(index, dy) {
      const g = await grip("insert").nth(index).boundingBox();
      const x = g.x + g.width / 2,
        y = g.y + g.height / 2;
      await drag(x, y, x, y + dy);
      return { x, y: y + dy };
    }
    const straight = await arrow();
    await bend(0, 170);
    const curved = await arrow();
    assert.notEqual(curved, straight);
    assert.equal(await grip("insert").count(), 2);
    const second = await bend(1, -80);
    assert.equal(await grip("bend").count(), 2);
    await page.mouse.dblclick(second.x, second.y);
    assert.equal(await arrow(), curved);
    await styleButton.click();
    await bar.getByLabel("Connector path").selectOption("sharp");
    assert.notEqual(await arrow(), curved);
    await bar.getByLabel("Connector path").selectOption("elbow");
    assert.equal(await grip("bend").count(), 0);
    assert.notEqual(await arrow(), straight);
    await bar.getByLabel("Connector path").selectOption("round");
    assert.equal(await arrow(), curved);
    await bar.getByLabel("Start marker").selectOption("dot");
    await bar.getByLabel("Swap arrowheads").click();
    assert.equal(await bar.getByLabel("End marker").inputValue(), "dot");
    assert.equal(await shape("arrow").locator("circle").count(), 1);
    if (process.env.FLEET_SCREENSHOTS) await page.screenshot({ path: "/tmp/ink-arrows.png" });
    const old = await arrow();
    await page.keyboard.press("p");
    await drag(1035, 500, 1245, 509);
    await shape("pen").waitFor();
    if (process.env.FLEET_SCREENSHOTS) await page.screenshot({ path: "/tmp/ink-mode.png" });
    await bar.getByText("Done").click();
    await drag(r.x + 28, r.y + 15, r.x + 98, r.y + 65);
    assert.notEqual(await arrow(), old);
    // The main canvas selects across both layers at the current zoom.
    assert.equal(await page.getByLabel("Add a whiteboard").count(), 0);
    const beforeCard = await card.boundingBox(),
      beforeRect = await shape("rect").boundingBox();
    const transform = () => page.locator(".board").evaluate((el) => el.style.transform);
    const camera = await transform();
    await drag(1340, 550, beforeCard.x + 10, beforeCard.y + 20);
    assert.equal(await transform(), camera);
    assert.ok((await page.locator("[data-grid-selected]").count()) > 0);
    await drag(1150, 420, 1190, 446);
    const shifted = async (locator, original, dx, dy) => {
      const b = await locator.boundingBox();
      assert.ok(
        Math.abs(b.x - original.x - dx) < 2 && Math.abs(b.y - original.y - dy) < 2,
        JSON.stringify({ b, original, dx, dy }),
      );
    };
    await shifted(card, beforeCard, 40, 26);
    await shifted(shape("rect"), beforeRect, 40, 26);
    await page.keyboard.down("Space");
    await drag(1340, 590, 1290, 540);
    await page.keyboard.up("Space");
    assert.notEqual(await transform(), camera);
    await shifted(card, beforeCard, -10, -24);
    await shifted(shape("rect"), beforeRect, -10, -24);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("[data-grid-selected]").count(), 0);

    await page.keyboard.press("d");
    await bar.waitFor();
    await page.keyboard.press("v");
    await drag(1340, 550, beforeCard.x + 10, beforeCard.y + 20);
    assert.ok((await page.locator("[data-grid-selected]").count()) > 0);
    await drag(beforeCard.x + 20, beforeCard.y + 20, beforeCard.x + 50, beforeCard.y + 50);
    await shifted(card, beforeCard, 20, 6);
    await shifted(shape("rect"), beforeRect, 20, 6);
    await page.keyboard.press("4");
    await drag(275, 590, 440, 720);
    await shape("ellipse").waitFor();
    assert.equal(await grip("resize").count(), 4);
    await page.keyboard.down("Alt");
    await drag(360, 650, 510, 695);
    await page.keyboard.up("Alt");
    assert.equal(await shape("ellipse").count(), 2);
    await page.keyboard.press("Backspace");
    assert.equal(await shape("ellipse").count(), 1);
    await page.mouse.click(360, 650);
    await page.keyboard.press("Backspace");
    assert.equal(await shape("ellipse").count(), 0);
    await page.keyboard.press("Meta+z");
    assert.equal(await shape("ellipse").count(), 1);
    await bar.getByText("Done").click();
    await page.locator(".board").evaluate(async (el) => {
      const c = document.createElement("canvas"),
        t = new DataTransfer();
      t.items.add(
        new File([await new Promise((ok) => c.toBlob(ok))], "sample.png", { type: "image/png" }),
      );
      el.dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: t,
          clientX: 720,
          clientY: 490,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await shape("image").waitFor();
    await styleButton.click();
    await bar.getByLabel("Send to back").click();
    assert.equal(
      await page.locator("[data-drawing]").first().getAttribute("data-drawing"),
      "image",
    );
    await page.keyboard.press("Meta+a");
    await bar.getByText("To agent").click();
    await page.getByRole("menuitem", { name: "Existing thread" }).click();
    await page.getByRole("menuitem", { name: /Improve the card layout/ }).click();
    await page.waitForFunction(() => window.attachedInk?.bytes > 1000);
    // A retired object and a partial connector must not break fit or editing.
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
    await shape("image").waitFor();
    assert.equal(await page.locator("[data-drawing]").count(), 6);
    assert.equal(await shape("arrow").locator("circle").count(), 1);
    await mode.click();
    await bar.waitFor();
    await page.keyboard.press("v");
    const point = await shape("arrow")
      .locator("path")
      .first()
      .evaluate((path) => {
        const p = path
          .getPointAtLength(path.getTotalLength() * 0.4)
          .matrixTransform(path.getScreenCTM());
        return { x: p.x, y: p.y };
      });
    await page.mouse.click(point.x, point.y);
    assert.equal(await grip("bend").count(), 1);
    await page.setViewportSize({ width: 375, height: 500 });
    await styleButton.click();
    await options.waitFor();
    for (const panel of [bar.locator(".ink-main"), options]) {
      const box = await panel.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 375 && box.y + box.height <= 500);
      assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    }
    await options.getByLabel("Stroke #71afff").click();
    assert.equal(
      await styleButton.locator("span").evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(113, 175, 255)",
    );
    await page.mouse.click(360, 465);
    assert.ok(await options.isHidden());
    assert.deepEqual(sdk, []);
    assert.deepEqual(errors, []);
    console.log(
      "Native drawing, selections, live arrow binding, undo, images, draft export and restore passed",
    );
  } finally {
    await browser.close();
  }
})();
