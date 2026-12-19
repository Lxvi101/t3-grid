const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const src = path.resolve(__dirname, "..");
const shell = fs
  .readFileSync(path.join(__dirname, "interaction.cjs"), "utf8")
  .split("const shell = `")[1]
  .split("`;\n(async")[0]
  .replace(
    "loadTerminal:async()=>",
    'loadTerminal:()=>{if(!window.attempts++)throw Error("old renderer");return window.renderer()},rendererStub:window.renderer=async()=>',
  )
  .replace("window.calls=[]", "window.attempts=0;window.calls=[]");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.text().startsWith("Fleet graph")) errors.push(m.text());
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== "desktop.test") return route.fulfill({ json: {} });
      return url.pathname === "/"
        ? route.fulfill({ body: shell, contentType: "text/html" })
        : route.fulfill({ path: path.join(src, url.pathname) });
    });
    await page.goto("https://desktop.test/");
    const unsupported = {
      old: { id: "old", type: "retired", owner: '["A","0"]', data: { original: true } },
      incomplete: { id: "incomplete", type: "shell", x: 0, y: 0, w: 300, h: 200 },
      invalid: null,
    };
    await page.evaluate((tiles) => {
      localStorage.setItem(
        "fleet.canvas.v1",
        JSON.stringify({
          layout: 2,
          tiles: {
            ...tiles,
            terminal: {
              id: "terminal",
              type: "shell",
              env: "A",
              threadId: "saved",
              terminalId: "fleet",
              label: "Dev",
              x: 1060,
              y: 100,
              w: 400,
              h: 300,
            },
            note: { id: "note", type: "note", text: "Original", x: 1060, y: 450, w: 300, h: 240 },
          },
        }),
      );
    }, unsupported);
    const open = () => page.getByLabel("Fleet", { exact: true }).click();
    await open();
    const retry = page.locator(".tile-unavailable button");
    await retry.waitFor();
    await page.getByText("3 unsupported").waitFor();
    await page.getByLabel("Note text").fill("Updated");
    await page.getByRole("button", { name: "Live", exact: true }).click();
    assert.equal(await page.evaluate(() => window.attempts), 1);
    assert.ok(await page.locator(".node").first().isVisible());
    assert.ok(await page.locator("#t3-fleet > .empty").isHidden());
    await retry.click();
    await page.locator(".tile.shell").getByText("fleet$").waitFor();
    await page.getByLabel("Back to T3 Code").click();
    await open();
    await page.locator(".tile.shell").getByText("fleet$").waitFor();
    assert.equal(await page.getByLabel("Note text").inputValue(), "Updated");
    const saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem("fleet.canvas.v1")).tiles,
    );
    for (const [id, value] of Object.entries(unsupported)) assert.deepEqual(saved[id], value);
    assert.equal(await page.evaluate(() => shellCloses()), 0);
    assert.deepEqual(errors, []);
    console.log(
      "Unsupported records retained, partial terminal mount isolated, retry and reopen passed",
    );
  } finally {
    await browser.close();
  }
})();
