const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const shell = fs
  .readFileSync(path.join(__dirname, "interaction.cjs"), "utf8")
  .split("const shell = `")[1]
  .split("`;\n(async")[0];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    page.setDefaultTimeout(3000);
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "desktop.test") return route.fulfill({ json: {} });
      return url.pathname === "/"
        ? route.fulfill({ body: shell, contentType: "text/html" })
        : route.fulfill({ path: path.join(__dirname, "..", url.pathname) });
    });
    await page.goto("https://desktop.test/");
    await page.evaluate(() => {
      const positions = {};
      for (const [i, id] of ["0", "2"].entries())
        positions[JSON.stringify(["A", id])] = {
          x: 100 + i * 550,
          y: 120,
          w: 500,
          h: 460,
          free: true,
        };
      localStorage.setItem("fleet.canvas.v1", JSON.stringify({ layout: 2, positions }));
      // T3's capture-phase type/paste-to-compose fallback can mutate a
      // draft directly without ever focusing its input.
      function forward(e) {
        if (
          e.defaultPrevented ||
          e.target.closest(
            "input,textarea,select,button,[contenteditable=true],[role=application]",
          )
        )
          return;
        if (e.type === "keydown" && (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey))
          return;
        const draft =
          document.querySelector(".fleet-chat textarea") ||
          document.querySelector("#root textarea");
        draft.value += e.key || e.clipboardData.getData("text/plain");
        e.preventDefault();
        e.stopPropagation();
      }
      window.addEventListener("keydown", forward, true);
      window.addEventListener("paste", forward, true);
    });
    await page.getByLabel("Fleet", { exact: true }).click();
    const editors = page.locator(".fleet-chat textarea");
    await editors.nth(1).waitFor();
    const first = editors.first(),
      second = editors.nth(1);
    await first.click();
    await page.keyboard.type("first");
    await second.click();
    await first.focus();
    await page.keyboard.type("second");
    await page.mouse.click(15, 480);
    await page.keyboard.type("xyz");
    const drafts = () => editors.evaluateAll((els) => els.map((el) => el.value));
    assert.deepEqual(await drafts(), ["first", "second"]);
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData("text/plain", "paste");
      document.activeElement.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    await page.keyboard.press("d");
    await page.locator(".ink-tools").waitFor();
    await page.keyboard.press("r");
    assert.equal(await page.locator(".ink-slot [data-tool=rect]").getAttribute("aria-pressed"), "true");
    await page.locator(".ink-bar [data-cmd=done]").click();
    await page.keyboard.type("xyz");
    assert.deepEqual(await drafts(), ["first", "second"]);
    await first.click();
    await page.keyboard.type("d");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    assert.ok(await first.evaluate((el) => el === document.activeElement));
    await first.evaluate((el) => el.blur());
    await page.keyboard.type("xyz");
    assert.deepEqual(await drafts(), ["firstd", "second"]);
    await page.getByLabel("Back to T3 Code").click();
    await page.getByLabel("Composer", { exact: true }).fill("main");
    await page.keyboard.type("d");
    assert.equal(await page.getByLabel("Composer", { exact: true }).inputValue(), "maind");
    console.log(
      "Two inline chats, defocus, capture-phase typing and paste, drawing shortcuts and main chat passed",
    );
  } finally {
    await browser.close();
  }
})();
