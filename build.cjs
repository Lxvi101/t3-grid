const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const os = require("node:os");
const installCommand = require("./install-command.cjs");

const [archive, identity] = process.argv.slice(2);
const [expectedVersion, expectedBuild] = identity.split("/");
const info = path.join(path.dirname(archive), "../Info.plist");
function checkSource() {
  const read = (tool, args) =>
    execFileSync(tool, args, { encoding: "utf8" }).trim();
  const field = (name) =>
    read("/usr/bin/plutil", ["-extract", name, "raw", "-o", "-", info]);
  if (
    field("CFBundleShortVersionString") !== expectedVersion ||
    field("CFBundleVersion") !== expectedBuild ||
    read("/usr/bin/stat", ["-f", "%d:%i:%z:%m", archive]) !==
      identity.split("/")[2]
  ) {
    throw Error(
      "T3 Code changed during the build. Retry after installation finishes.",
    );
  }
}
const version = JSON.parse(
  fs.readFileSync(path.join(archive, "package.json")),
).version;
if (version !== expectedVersion)
  throw Error("Inconsistent T3 desktop and client versions");
const client = path.join(archive, "apps/server/dist/client");
const root = path.join(process.env.T3_HOME || path.join(os.homedir(), ".t3"), "frontends");
const target = path.join(root, "t3-fleet");
const marker = ".t3-fleet-build";
const html = fs.readFileSync(path.join(client, "index.html"), "utf8");
if (!html.includes("</head>") || !html.includes('id="root"'))
  throw Error("Unexpected T3 client layout");
if (fs.existsSync(target) && !fs.existsSync(path.join(target, marker))) {
  throw Error("Refusing to replace an unknown folder at " + target);
}

// Reading through Electron's fs keeps the installed app intact, including its signature.
function copyAssets(from, to) {
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dst = path.join(to, name);
    if (fs.statSync(src).isDirectory()) {
      fs.mkdirSync(dst);
      copyAssets(src, dst);
    } else if (src !== path.join(client, "index.html")) {
      fs.writeFileSync(dst, fs.readFileSync(src));
    }
  }
}

fs.mkdirSync(root, { recursive: true, mode: 0o700 });
const stage = fs.mkdtempSync(path.join(root, ".fleet-"));
const previous = stage + "-previous";
try {
  copyAssets(client, stage);
  const revision = Date.now().toString(36);
  // The release this checkout is, as the installer of that release names it.
  let fleetVersion = "";
  try {
    fleetVersion =
      fs
        .readFileSync(path.join(__dirname, "install.sh"), "utf8")
        .match(/^version=\$\{FLEET_VERSION:-(v[\w.-]+)\}$/m)?.[1] || "";
  } catch {}
  const { chatFiles, importMap, entry, revisedEntry, revisedMain } = require("./bridge.cjs")(
    stage,
    revision,
    html,
    fleetVersion,
  );
  // Every local module Fleet imports. The check below fails the build if an
  // import is missing here, instead of shipping a frontend that can't load.
  const modules = [
    "inlineChat",
    "drawing",
    "ink",
    "inkstore",
    "freehand",
    "rough",
    "graph",
    "canvas",
    "panels",
    "resources",
    "usage",
    "screens",
    "shell",
    "update",
    "lod",
    "theme",
    "worktree",
  ];
  for (const id of ["fleet", ...modules]) {
    const code = fs.readFileSync(path.join(__dirname, id + ".js"), "utf8");
    for (const [, dep] of code.matchAll(/from "\.\/([\w-]+)\.js"/g))
      if (!modules.includes(dep))
        throw Error(id + ".js imports ./" + dep + ".js, which the build omits");
  }
  const local = new RegExp('"\\./(' + modules.join("|") + ')\\.js"', "g");
  for (const [file, name] of [
    ["fleet.js", "board-" + revision + ".js"],
    ["fleet.css", "board-" + revision + ".css"],
    ...modules.map((id) => [
      id + ".js",
      id + "-" + revision + ".js",
    ]),
  ]) {
    const content = fs.readFileSync(path.join(__dirname, file), "utf8");
    fs.writeFileSync(
      path.join(stage, name),
      content
        .replace(local, '"./$1-' + revision + '.js"')
        .replace(
          /(export const install =\s*)"([^"]+)"/,
          (_, name, plain) => name + JSON.stringify(installCommand(plain)),
        ),
    );
  }
  // The handwritten font for labels in drawings.
  fs.mkdirSync(path.join(stage, "fonts"), { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, "fonts/shantell-sans.woff2"),
    path.join(stage, "fonts/shantell-sans.woff2"),
  );
  if (!html.includes("<head>")) throw Error("T3 index.html has no <head> for the import map");
  fs.writeFileSync(path.join(stage, marker), version + "\n");
  fs.writeFileSync(
    path.join(stage, "index.html"),
    html
      .replaceAll(entry, revisedEntry)
      // Before any module or modulepreload, so every import resolves through it.
      .replace(
        /<head>/,
        `<head>\n    <script type="importmap">${importMap}</script>`,
      )
      .replace(
      "</head>",
      `
    <link rel="stylesheet" href="/board-${revision}.css">
  </head>`,
    ),
  );
  // Check generated modules without running the app, loading a user session or opening a window.
  for (const name of [
    "assets/" + revisedEntry,
    "assets/" + revisedMain,
    ...chatFiles.map((name) => "assets/" + name),
    "board-" + revision + ".js",
    ...modules.map((id) => id + "-" + revision + ".js"),
  ]) {
    execFileSync(process.execPath, ["--input-type=module", "--check"], {
      input: fs.readFileSync(path.join(stage, name)),
      stdio: ["pipe", "ignore", "inherit"],
    });
  }
  checkSource();
  // Publish only the finished build. T3 watches the selected directory for changes.
  if (fs.existsSync(target)) fs.renameSync(target, previous);
  try {
    fs.renameSync(stage, target);
  } catch (error) {
    if (fs.existsSync(previous)) fs.renameSync(previous, target);
    throw error;
  }
  if (fs.existsSync(previous)) fs.rmSync(previous, { recursive: true });
  console.log("T3 Code " + version + " with Fleet\n" + target);
} finally {
  if (fs.existsSync(stage)) fs.rmSync(stage, { recursive: true });
}
