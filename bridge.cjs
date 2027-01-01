// Adapt to Vite's generated variable names instead of hard-coding the current hashes.
// Fail before publishing if the installed T3 client no longer has the expected stores.
const fs = require("node:fs");
const path = require("node:path");

// Pull T3's provider logos out of its client bundle: driver -> svg markup.
function providerIcons(code) {
  const map = code.match(/\{(\[[\w$]+\.make\(`codex`\)\]:[\w$]+(?:,\[[\w$]+\.make\(`\w+`\)\]:[\w$]+)+)\}/);
  if (!map) return {};
  const colors = {};
  const accent = code.match(/\{(\[[\w$]+\.make\(`claudeAgent`\)\]:`#[\da-f]{6}`(?:,\[[\w$]+\.make\(`\w+`\)\]:`#[\da-f]{6}`)*)\}/i);
  for (const [, d, c] of accent?.[1].matchAll(/make\(`(\w+)`\)\]:`(#[\da-f]{6})`/gi) || []) colors[d] = c;
  const esc = (s) => s.replace(/[$]/g, "\\$&");
  const icons = {};
  for (const [, driver, name] of map[1].matchAll(/make\(`(\w+)`\)\]:([\w$]+)/g)) {
    const start = code.search(new RegExp("[,; ]" + esc(name) + "=e=>\\{"));
    if (start < 0) continue;
    const end = code.indexOf("viewBox:`", start);
    if (end < 0 || end - start > 60000) continue;
    const viewBox = code.slice(end + 9, code.indexOf("`", end + 9));
    const body = code.slice(start, end);
    const fill = body.match(/fill-\[(#[\da-f]{6})\]/i)?.[1];
    let inner = "";
    for (const m of body.matchAll(/jsx\)\(`path`,\{((?:fillRule:`\w+`,clipRule:`\w+`,)?)d:(?:`([^`]+)`|([\w$]+))/g)) {
      // T3 may keep a path it uses twice in a constant.
      const d = m[2] ?? code.match(new RegExp("[,; ]" + esc(m[3]) + "=`([^`]+)`"))?.[1];
      if (!d) continue;
      const rule = m[1] ? ' fill-rule="evenodd" clip-rule="evenodd"' : "";
      inner += `<path${rule} d="${d}"/>`;
    }
    const href = body.match(/jsx\)\(`image`,\{href:([\w$]+),width:`(\d+)`,height:`(\d+)`/);
    if (href) {
      const src = code.match(new RegExp("[,; ]" + esc(href[1]) + "=`(data:image/(?:png|svg\\+xml|webp);base64,[A-Za-z0-9+/=]+)`"))?.[1];
      if (src) inner += `<image href="${src}" width="${href[2]}" height="${href[3]}"/>`;
    }
    if (!inner || !/^[\d.\s-]+$/.test(viewBox)) continue;
    icons[driver] = { svg: `<svg viewBox="${viewBox}" fill="currentColor" aria-hidden="true">${inner}</svg>`, color: fill || colors[driver] || null };
  }
  return icons;
}

module.exports = function attach(directory, revision, html, fleetVersion = "") {
  const assets = path.join(directory, "assets");
  const files = fs.readdirSync(assets);
  const main = files.find((f) => /^main-[\w-]+\.js$/.test(f));
  if (!main) throw Error("T3 Code main module not found");
  const file = path.join(assets, main);
  const js = fs.readFileSync(file, "utf8");
  function match(source, pattern) {
    const value = source.match(pattern)?.[1];
    if (!value)
      throw Error("T3 Code frontend changed. Check Fleet binding " + pattern);
    return value;
  }
  const store = match(js, /([\w$]+)\.get\([\w$]+\.identitiesAtom\)\.find/);
  const machines = match(js, /\.get\(([\w$]+)\.identitiesAtom\)\.find/);
  const threads = match(js, /\.get\(([\w$]+)\.quietThreadShellsAtom\)/);
  const projects = match(js, /\.get\(([\w$]+)\.projectsAtom\)/);
  const status = match(
    js,
    /=([\w$]+)\([\w$]+\);[\w$]+===.ready.&&[\w$]+\.latestRun\?\.status===.failed./,
  );
  const router = match(
    js,
    /=([\w$]+)\.load\(\);if\([\w$]+\)\{let [\w$]+=[\w$]+\.routesById/,
  );
  const families = match(js, /,([\w$]+)\.familyAtom\([\w$]+\.environmentId,/);
  const { chunk, deps, detail } = findSharedChunk(assets, js);
  const exported = match(
    deps,
    new RegExp("[,{]" + detail.replaceAll("$", "\\$") + " as ([\\w$]+)[,}]"),
  );
  const config = match(js, /\.get\(([\w$]+)\.configValueAtom\(/);
  // Bind the same reactive, file-inclusive status query used by T3's changes panel.
  const chatFile = files.find((f) => /^ChatView-[\w-]+\.js$/.test(f));
  const chat = fs.readFileSync(path.join(assets, chatFile), "utf8");
  const vcs = match(
    chat,
    /([\w$]+)\.status\(\{environmentId:[\w$]+,input:\{cwd:[\w$]+,omitWorkingTreeFiles:!1/,
  );
  const git = match(
    chat,
    new RegExp("[,{]([\\w$]+) as " + vcs.replaceAll("$", "\\$") + "[,}]"),
  );
  match(
    deps,
    new RegExp("([\\w$]+) as " + git.replaceAll("$", "\\$") + "[,}]"),
  );
  // GPU sampling is optional. Only bind T3's isolated terminal API when
  // both its factory and the mutation runner can be identified.
  const marker = deps.indexOf("environment-data:terminal:observe");
  const terminalFactory =
    marker < 0
      ? null
      : [
          ...deps.slice(0, marker).matchAll(/function ([\w$]+)\([\w$]+\)\{/g),
        ].at(-1)?.[1];
  const escaped = (value) => value?.replaceAll("$", "\\$");
  const localTerminal =
    terminalFactory &&
    deps.match(
      new RegExp(
        "[, ]([\\w$]+)=" + escaped(terminalFactory) + "\\([\\w$]+\\),",
      ),
    )?.[1];
  const terminal =
    localTerminal &&
    deps.match(
      new RegExp("[,{]" + escaped(localTerminal) + " as ([\\w$]+)[,}]"),
    )?.[1];
  const run = js.match(
    /([\w$]+)\([\w$]+,[\w$]+\.reportProfiles,\{environmentId:/,
  )?.[1];
  const gpu =
    terminal && run ? "terminal: deps." + terminal + ", run: " + run + "," : "";
  // The cleaner starts a thread with a first message, as T3's composer does.
  // Optional: without it Fleet opens a draft with the prompt instead.
  let commands = "";
  try {
    const local = chat.match(/\(([\w$]+)\.startTurn,/)?.[1];
    const names = chat.match(
      new RegExp('import\\{([^}]*)\\}from"\\./' + chunk.replace(/[.-]/g, "\\$&") + '"'),
    )?.[1];
    const exported = names
      ?.split(",")
      .map((s) => s.trim().split(/\s+as\s+/))
      .find(([e, l = e]) => l === local)?.[0];
    const shipped = deps
      .slice(deps.lastIndexOf("export{"))
      .match(new RegExp("[,{][\\w$]+ as " + escaped(exported) + "[,}]"));
    if (run && exported && shipped)
      commands = "threadCommands: deps." + exported + ",";
  } catch {}
  // Provider logos for the usage rings, as T3 draws them. Optional.
  let icons = {};
  try {
    icons = providerIcons(deps);
  } catch {}
  // Canvas terminals reuse the renderer from T3's sign-in terminal. Optional:
  // without it Fleet hides the terminal option.
  let shell = "";
  try {
    const auth = fs.readFileSync(
      path.join(
        assets,
        files.find((f) => /^ProviderAuthTerminal-[\w-]+\.js$/.test(f)),
      ),
      "utf8",
    );
    const [, names, drawer] = auth.match(
      /import\{([^}]*)\}from"\.\/(ThreadTerminalDrawer-[\w-]+\.js)"/,
    );
    const exportOf = (local) =>
      names
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/))
        .find(([e, l = e]) => l === local)?.[0];
    const renderer = exportOf(
      auth.match(/([\w$]+)\.create\([\w$]+,\{(?:host:[\w$]+,)?theme:/)?.[1],
    );
    const theme = exportOf(
      auth.match(/\.create\([\w$]+,\{(?:host:[\w$]+,)?theme:([\w$]+)\(/)?.[1],
    );
    // Newer T3 builds pass a host (resize, labels, paste) to the renderer.
    const hostLocal = auth.match(/\.create\([\w$]+,\{host:([\w$]+),/)?.[1];
    const host = hostLocal && exportOf(hostLocal);
    if (gpu && renderer && theme)
      shell = `loadTerminal: () => import("./${drawer}").then(m => ({ renderer: m.${renderer}, theme: m.${theme}${host ? `, host: m.${host}` : ""} })),`;
  } catch {}
  // Follow the same lazy imports as T3's Usage and preview panels.
  const readChunk = (name) => {
    const file = files.find(
      (f) => f.startsWith(name + "-") && f.endsWith(".js"),
    );
    if (!file) throw Error("Missing T3 module " + name);
    return { file, code: fs.readFileSync(path.join(assets, file), "utf8") };
  };
  const imported = (source, local) =>
    match(source, new RegExp("[,{]([\\w$]+) as " + escaped(local) + "[,}]"));
  const exportName = (source, local) =>
    match(source, new RegExp("[,{]" + escaped(local) + " as ([\\w$]+)[,}]"));
  // Use the same ChatView and contexts as T3's embedded side thread.
  // Keep the original route mounted, including when Fleet has no cards.
  const route = readChunk("_chat");
  const side = chat.match(
    /\(([\w$]+),\{value:!0,children:\(0,[\w$]+\.jsx\)\(([\w$]+),\{value:null,children:(?:\(0,[\w$]+\.jsx\)\(`div`,\{ref:[\w$]+,className:`contents`,children:)?\(0,[\w$]+\.jsx\)\(([\w$]+),\{environmentId:[\w$]+\.environmentId,threadId:[\w$]+,routeKind:`server`,embedded:/,
  );
  if (!side) throw Error("T3 embedded chat bindings changed");
  const [, background, panel, view] = side;
  const react = match(chat, /\(0,([\w$]+)\.useRef\)/);
  const dom = match(chat, /\(0,([\w$]+)\.createPortal\)/);
  const component = match(route.code, /export\{([\w$]+) as component\}/);
  const inline = `/inlineChat-${revision}.js`;
  // T3's visit tracker marks a thread read while its chat is on screen. In a
  // Fleet card it only runs while someone uses the chat. Without it the card
  // still works; it just reads updates as they arrive, as before.
  const tracker = chat.match(
    /function ([\w$]+)\(e\)\{return [\w$]+\([\w$]+\([\w$]+\(\)\)\(e\.threadRef\)\),[\w$]+\(e\.threadRef\),null\}/,
  )?.[1];
  const trackerCall = tracker
    ? new RegExp("\\(0,([\\w$]+)\\.jsx\\)\\(" + escaped(tracker) + ",\\{threadRef:", "g")
    : null;
  const quietVisits = !!tracker && chat.search(trackerCall) >= 0;
  if (!quietVisits)
    console.warn("Fleet: T3's visit tracker changed; chat cards mark threads read as soon as they show");
  else {
    const file = path.join(assets, chatFile);
    fs.writeFileSync(
      file,
      fs.readFileSync(file, "utf8").replace(trackerCall, "(0,$1.jsx)(fleetVisit,{threadRef:"),
    );
  }
  fs.appendFileSync(path.join(assets, chatFile), `
import { withChats as fleetWithChats, visitTracker as fleetVisitTracker } from "${inline}";
export const fleetRoute = route => fleetWithChats(${react}, ${dom}.createPortal, ${view}, ${background}, ${panel}, route);
${quietVisits ? `const fleetVisit = fleetVisitTracker(${react}, ${tracker});` : ""}
`);
  // T3 reserves room under the messages for its floating composer from the
  // composer's on-screen height. On the zoomed board that is scaled, so below
  // 100% the last message (often "Thinking") ends up under the composer. Use
  // its layout height, which ignores the zoom. Main T3 is unscaled and
  // unchanged.
  const composer = chat.match(
    /([\w$]+)\?\.querySelector\(`\[data-chat-composer-stack="true"\]`\)/,
  )?.[1];
  if (composer) {
    const file = path.join(assets, chatFile);
    const code = fs.readFileSync(file, "utf8");
    const measured = composer + ".getBoundingClientRect().height";
    if (code.includes(measured))
      fs.writeFileSync(file, code.replaceAll(measured, composer + ".offsetHeight"));
    else console.warn("Fleet: T3's composer measurement changed; inline chat may hide its last line when zoomed out");
  } else console.warn("Fleet: T3's composer stack changed; inline chat may hide its last line when zoomed out");
  fs.writeFileSync(path.join(assets, route.file), route.code.replace(
    `export{${component} as component}`,
    `import { fleetRoute } from "./${chatFile}";export const component = fleetRoute(${component})`,
  ));
  const usage = readChunk("_chat.usage").code;
  const call =
    /\.buckets\.filter\([\w$]+\)\}\}\]\);return ([\w$]+)\([\w$]+,(\d+)\)/;
  const aggregate = imported(usage, match(usage, call));
  const version = usage.match(call)[2];
  const previews = match(
    js,
    /([\w$]+)\(\),[\w$]+\.get\([\w$]+\)\)\.find\([\w$]+=>[\w$]+\.runtimeTabId===/,
  );
  const runtimeId = match(
    js,
    /runtimeTabId:([\w$]+)\([\w$]+,[\w$]+\.serverEpoch,[\w$]+\.tabId\)/,
  );
  const mini = readChunk("ThreadPreviewMiniPlayer").code;
  const browser = readChunk("ServerBrowserSurface");
  const browserAccess = imported(
    mini,
    match(mini, /await ([\w$]+)\([\w$]+\.environmentId,[\w$]+\);/),
  );
  const painter = imported(
    mini,
    match(mini, /body\.append\([\w$]+\);let [\w$]+=([\w$]+)\([\w$]+\),/),
  );
  const connect = imported(
    mini,
    match(
      mini,
      /([\w$]+)\(\{access:[\w$]+,threadId:[\w$]+\.threadId,tabId:[\w$]+\.tabId,maxWidth:/,
    ),
  );
  // T3 may bundle the device registry into main or the shared chunk instead
  // of a lazy one.
  const registryPattern =
    /let [\w$]+=([\w$]+)\.state\(\{environmentId:[\w$]+,input:\{\}\}\);return [\w$]+\.getNodes\(\)\.has/;
  const server = registryPattern.test(js)
    ? { file: main, code: js }
    : registryPattern.test(deps)
      ? { file: chunk, code: deps }
      : readChunk("ServerUpdateAction");
  const devices = exportName(
    server.code.slice(server.code.lastIndexOf("export{")),
    match(server.code, registryPattern),
  );
  const device = readChunk("DeviceStreamView");
  const deviceAccess = imported(
    device.code,
    match(
      device.code,
      /(?:renewAccess:|return ?)\(\)=>([\w$]+)\([\w$]+\.environmentId,[\w$]+\.hostId\)/,
    ),
  );
  const stream = match(
    device.code,
    /([\w$]+)\(\{(?:resolve:[\w$]+,)?environmentId:[\w$]+\.environmentId,hostId:[\w$]+\.hostId,platform:[\w$]+\.platform,deviceId:[\w$]+\.deviceId,access:/,
  );
  // Expose the stream atom only in the staged client. Its finalizer owns teardown.
  fs.appendFileSync(
    path.join(assets, device.file),
    "\nexport {" + stream + " as fleetStream};\n",
  );
  // New sessions use T3's own "new thread" action: a draft for a project,
  // opened in the router. Scratch sessions first open the machine's scratch
  // project. Both are optional: without them Fleet hides "New session".
  let sessions = "",
    draftImport = "";
  try {
    const opener =
      /function ([\w$]+)\([\w$]+\)\{let [\w$]+=\(\)=>\{let [\w$]+=[\w$]+\.state\.matches\[/;
    for (const name of files) {
      if (!name.endsWith(".js")) continue;
      const code = fs.readFileSync(path.join(assets, name), "utf8");
      if (
        !code.includes("getDraftSessionByLogicalProjectKey") ||
        !code.includes("/draft/$draftId")
      )
        continue;
      const local = code.match(opener)?.[1];
      const exported =
        local &&
        code
          .slice(code.lastIndexOf("export{"))
          .match(
            new RegExp("[,{]" + escaped(local) + " as ([\\w$]+)[,}]"),
          )?.[1];
      if (!exported) continue;
      const at = server.code.indexOf("startScratchThread:async");
      const start = server.code.lastIndexOf("function ", at);
      const scratch =
        at > 0 && server.code.slice(start, at).includes("registry")
          ? server.code.slice(start).match(/^function ([\w$]+)\(/)?.[1]
          : null;
      const scratchExport =
        scratch &&
        server.code
          .slice(server.code.lastIndexOf("export{"))
          .match(
            new RegExp("[,{]" + escaped(scratch) + " as ([\\w$]+)[,}]"),
          )?.[1];
      draftImport = `, import("./${name}")`;
      sessions =
        `newThread: (ref, options) => draft.${exported}(${router})(ref, options),` +
        (scratchExport
          ? ` scratch: env => server.${scratchExport}({ environments: () => [], primaryEnvironmentId: () => null, registry: ${store}, handleNewThread: async () => null }).openScratchProject(env),`
          : "");
      break;
    }
  } catch {}
  // Open a thread's folder in the machine's file manager, as T3's "Reveal in
  // Finder" does. Optional: without it the Git panel only copies the path.
  let shellOpen = "";
  try {
    for (const name of files) {
      if (!name.endsWith(".js")) continue;
      const code = fs.readFileSync(path.join(assets, name), "utf8");
      const at = code.indexOf("environment-data:shell:open-in-editor");
      if (at < 0) continue;
      const factory = code
        .slice(0, at)
        .match(/function ([\w$]+)\([\w$]+\)\{return\{openInEditor:[^}]{0,120}$/)?.[1];
      const instance =
        factory &&
        code.match(new RegExp("[,; ]([\\w$]+)=" + escaped(factory) + "\\([\\w$]+\\)[,;]"))?.[1];
      const exported =
        instance &&
        code
          .slice(code.lastIndexOf("export{"))
          .match(new RegExp("[,{]" + escaped(instance) + " as ([\\w$]+)[,}]"))?.[1];
      if (exported)
        shellOpen = `loadShell: () => import("./${name}").then(m => m.${exported}),`;
      break;
    }
  } catch {}
  if (!shellOpen) console.warn("Fleet: T3's open-in-editor action changed; the Git panel can't open folders");
  // Use the same composer store as T3's window screenshot attachment action.
  // Optional so an upstream change leaves drawing and export available.
  const draftStore = js.match(
    /(?:let |,)[\w$]+=([\w$]+)\.getState\(\);[^;]{1,120};let [\w$]+=await [\w$]+\.readSnapShot\(/,
  )?.[1];
  const link = `
;import { mountChat as fleetMountChat, engageChat as fleetEngageChat } from "${inline}";
Promise.all([import("/board-${revision}.js"), import("./${chunk}"), import("./${server.file}")${draftImport}]).then(([ui, deps, server, draft]) =>
  ui.install({ mountChat: fleetMountChat, engageChat: fleetEngageChat, store: ${store}, machines: ${machines}, threads: ${threads}, projects: ${projects},
    aggregateUsage: rows => deps.${aggregate}(rows, ${version}),
    previews: ${previews}, runtimeId: ${runtimeId},
    loadBrowser: () => import("./${browser.file}").then(m => ({access:m.${browserAccess}, painter:m.${painter}, connect:m.${connect}})),
    devices: server.${devices}, deviceAccess: server.${deviceAccess}, loadDevice: () => import("./${device.file}"),
    ${draftStore ? `composerDrafts: () => ${draftStore}.getState(),` : ""}
    fleetVersion: ${JSON.stringify(fleetVersion)}, providerIcons: ${JSON.stringify(icons)},
    ${gpu} ${commands} ${shell} ${sessions} ${shellOpen} status: ${status}, router: ${router}, families: ${families}, config: ${config}, git: deps.${git}, detail: deps.${exported} })
).catch(error => console.error("Fleet unavailable", error));
`;
  fs.appendFileSync(file, link);
  // The desktop runtime can retain previously loaded modules across a folder swap.
  const entry = match(html, /src="\/assets\/(index-[\w-]+\.js)"/);
  const revised = (name) => name.replace(".js", "-" + revision + ".js");
  const source = fs.readFileSync(path.join(assets, entry), "utf8");
  if (!source.includes(main))
    throw Error("T3 entry no longer loads main directly");
  fs.writeFileSync(
    path.join(assets, revised(entry)),
    source.replaceAll(main, revised(main)),
  );
  fs.renameSync(file, path.join(assets, revised(main)));
  // Keep the original URL as a re-export for lazy chunks so there's exactly one router.
  fs.writeFileSync(file, 'export * from "./' + revised(main) + '";\n');
  // T3's scheme keeps V8 code cache by URL and only checks source length. A
  // file under T3's own name whose content changes between builds, like the
  // re-export above (the revision is always the same length), can run the
  // previous build's code. Its imports then load an old main next to the new
  // one: two apps with separate React contexts ("useAuth can only be used
  // within <ClerkProvider />"). The import map sends every chunk straight to
  // this build's copies. The originals stay as a fallback.
  const imports = { ["/assets/" + main]: "/assets/" + revised(main) };
  for (const name of [chatFile, route.file, device.file]) {
    fs.copyFileSync(path.join(assets, name), path.join(assets, revised(name)));
    imports["/assets/" + name] = "/assets/" + revised(name);
  }
  return {
    chatFiles: [revised(chatFile), revised(route.file)],
    importMap: JSON.stringify({ imports }),
    entry,
    revisedEntry: revised(entry),
    revisedMain: revised(main),
  };
};

// Rolldown can name the same shared chunk after a different module on each build.
function findSharedChunk(assets, js) {
  const pattern = /([\w$]+)\.quietThreadAtom\([\w$]+\)\)\?\.projection\.subagents/;
  for (const [, chunk] of js.matchAll(/\bfrom["']\.\/([\w-]+\.js)["']/g)) {
    const deps = fs.readFileSync(path.join(assets, chunk), "utf8");
    const detail = deps.match(pattern)?.[1];
    if (detail) return { chunk, deps, detail };
  }
  throw Error("T3 Code frontend changed. Check Fleet binding " + pattern);
}

module.exports.findSharedChunk = findSharedChunk;
