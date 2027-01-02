import { test } from "node:test";
import assert from "node:assert/strict";
import { newer, progress, latest, install } from "../update.js";
import installCommand from "../install-command.cjs";

test("only a newer release counts", () => {
  assert.equal(newer("v1.2.0", "v1.1.0"), true);
  assert.equal(newer("v1.10.0", "v1.9.3"), true);
  assert.equal(newer("v2.0.0", "v1.99.99"), true);
  assert.equal(newer("v1.1.0", "v1.1.0"), false);
  assert.equal(newer("v1.0.9", "v1.1.0"), false);
  assert.equal(newer("v1.2", "v1.1.0"), true);
  assert.equal(newer("nightly", "v1.1.0"), false);
  assert.equal(newer("v1.2.0", ""), false);
});
test("installer progress, errors and the exit marker", () => {
  const echo = " " + install + '; echo FLEET_""DONE=$?\r\n';
  assert.deepEqual(progress(echo), { step: null, error: null, done: false, ok: false });
  const running = progress(echo + "\x1b[1m==>\x1b[0m Checking requirements\r\n==> Updating Fleet to v1.2.0\r\n");
  assert.equal(running.step, "Updating Fleet to v1.2.0");
  assert.equal(running.done, false);
  assert.deepEqual(progress("==> Building Fleet\r\nFLEET_DONE=0\r\n"), { step: "Building Fleet", error: null, done: true, ok: true });
  const failed = progress("\x1b[31mError:\x1b[0m The build failed (see above).\r\nFLEET_DONE=1\r\n");
  assert.equal(failed.ok, false);
  assert.equal(failed.error, "The build failed (see above).");
});
test("the latest release is cached between checks", async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  let asked = 0;
  const fetchImpl = async () => {
    asked++;
    return { ok: true, json: async () => ({ tag_name: "v1.2.0", html_url: "https://example.test/r" }) };
  };
  assert.equal((await latest(fetchImpl, 1000)).tag, "v1.2.0");
  assert.equal((await latest(fetchImpl, 2000)).tag, "v1.2.0");
  assert.equal(asked, 1);
  await latest(fetchImpl, 1000 + 7 * 3600 * 1000);
  assert.equal(asked, 2);
  delete globalThis.localStorage;
});
test("T3 Code updates with the documented command, a fork with its own settings", () => {
  const home = "/Users/me", app = "/Applications/T3 Code (Beta).app";
  assert.equal(installCommand(install, {}, home), install);
  assert.equal(installCommand(install, { T3_APP: app, T3_HOME: home + "/.t3" }, home), install);
  assert.equal(
    installCommand(install, { T3_APP: "/Applications/My 'T3' Fork.app", T3_HOME: home + "/.fork", T3_SIGNATURE: 'identifier "com.me.fork"' }, home),
    install.replace(/sh$/, "") + `T3_APP='/Applications/My '\\''T3'\\'' Fork.app' T3_HOME='/Users/me/.fork' T3_SIGNATURE='identifier "com.me.fork"' sh`,
  );
});
