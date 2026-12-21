// A real shell on any connected machine, drawn with T3's own terminal renderer.
// The shell belongs to T3's terminal service: closing Fleet only detaches the
// view, so the shell keeps running and reattaches when Fleet opens again.
// Only removing the node from the canvas ends the shell.
export const canShell = (api) =>
  !!(api.terminal?.attach && api.run && api.loadTerminal);

export function newShell(env, cwd, label) {
  return {
    id: crypto.randomUUID(),
    type: "shell",
    env,
    cwd,
    label,
    threadId: "fleet-shell-" + crypto.randomUUID(),
    terminalId: "fleet",
  };
}

const rgb = (hex) => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
});
const palette = (colors) => colors.map(rgb);
// Fleet's own terminal palettes, so a terminal matches the canvas instead of
// whatever appearance T3 happens to use.
export const shellThemes = {
  dark: {
    background: rgb("#0f1110"),
    foreground: rgb("#dde1db"),
    cursor: rgb("#9fe3c0"),
    selectionBackground: "rgba(159, 227, 192, 0.24)",
    palette: palette([
      "#1d201e", "#ff7b72", "#7ee2a8", "#f2cc60", "#79b8ff", "#d2a8ff", "#76e3ea", "#c9d1d9",
      "#6e7681", "#ffa198", "#a6f0c6", "#f8e3a1", "#a5d6ff", "#e2c5ff", "#b3f0ff", "#f0f6fc",
    ]),
  },
  light: {
    background: rgb("#fbfbf9"),
    foreground: rgb("#1f2320"),
    cursor: rgb("#2f6f4e"),
    selectionBackground: "rgba(47, 111, 78, 0.18)",
    palette: palette([
      "#24292f", "#cf222e", "#116329", "#7d4e00", "#0550ae", "#8250df", "#1b7c83", "#6e7781",
      "#57606a", "#a40e26", "#1a7f37", "#633c01", "#0969da", "#a475f9", "#3192aa", "#8c959f",
    ]),
  },
};

// Pull a readable message out of an Effect Cause without depending on Effect.
function failureText(cause, depth = 0) {
  if (!cause || depth > 6) return "unknown error";
  if (typeof cause === "string") return cause;
  const e = cause.error ?? cause.defect ?? cause.failure;
  if (e) return e.message || e._tag || failureText(e, depth + 1);
  for (const k of ["failures", "reasons", "left", "right", "cause"]) {
    const v = cause[k];
    if (Array.isArray(v) && v.length) return failureText(v[0], depth + 1);
    if (v && typeof v === "object") return failureText(v, depth + 1);
  }
  return cause.message || cause._tag || String(cause);
}

export function shellPanel(body, api, tile, theme = "dark") {
  body.innerHTML =
    '<div class="shell-view"></div><div class="shell-state" role="status" hidden><span></span><button>Restart</button></div>';
  const view = body.querySelector(".shell-view"),
    status = body.querySelector(".shell-state"),
    restart = status.querySelector("button");
  const target = { threadId: tile.threadId, terminalId: tile.terminalId };
  const call = (op, input) =>
    api.run(
      api.store,
      api.terminal[op],
      { environmentId: tile.env, input: { ...target, ...input } },
      { reportFailure: false },
    );
  let term,
    off,
    atom,
    written = null,
    wantFocus = false,
    stopped = false,
    online = false,
    size = { cols: 100, rows: 28 };
  const say = (text, canRestart = false) => {
    status.hidden = !text;
    status.querySelector("span").textContent = text || "";
    restart.hidden = !canRestart;
  };
  function paint() {
    const result = api.store.get(atom);
    if (result?._tag === "Failure") {
      console.warn("Fleet terminal attach failed", result.cause);
      return say("Terminal unavailable: " + failureText(result.cause), true);
    }
    const buffer = result?.value;
    if (!buffer || !term) return;
    const out = buffer.output;
    const chunks = out?.chunks ?? [];
    const first = chunks[0]?.startOffset ?? out?.nextOffset ?? 0;
    if (written == null || written < first) {
      // First paint or T3 trimmed history we haven't drawn: redraw it all.
      term.resetAndWrite(chunks.map((c) => c.data).join(""));
    } else {
      const fresh = chunks
        .filter((c) => c.startOffset + c.data.length > written)
        .map((c) => c.data.slice(Math.max(0, written - c.startOffset)))
        .join("");
      if (fresh) term.write(fresh);
    }
    written = out?.nextOffset ?? written;
    if (buffer.status === "exited") say("Shell exited", true);
    else if (buffer.status === "error")
      say(buffer.error || "Terminal unavailable", true);
    else if (online) say("");
  }
  function attach(restartIfNotRunning = false) {
    off?.();
    written = null;
    atom = api.terminal.attach({
      environmentId: tile.env,
      input: { ...target, cwd: tile.cwd, ...size, restartIfNotRunning },
    });
    off = api.store.subscribe(atom, paint);
    paint();
  }
  restart.onclick = () => attach(true);
  function focus() {
    wantFocus = !term;
    view.querySelector("textarea")?.focus({ preventScroll: true });
  }
  // Writes go out one at a time, in order, like T3's own terminal. Parallel
  // writes can reach the shell out of order and scramble fast typing.
  const queue = [];
  let sending = false;
  const send = (data, kind) => {
    if (!data) return;
    const last = queue.at(-1);
    if (last && last.kind === kind) last.data += data;
    else queue.push({ data, kind });
    if (!sending) void flush();
  };
  async function flush() {
    sending = true;
    while (queue.length && !stopped) {
      const { data, kind } = queue.shift();
      for (let i = 0; i < data.length; ) {
        // T3 accepts at most 64 KiB per write. Never split a surrogate pair.
        let end = Math.min(i + 65536, data.length);
        const code = data.charCodeAt(end - 1);
        if (end < data.length && code >= 0xd800 && code <= 0xdbff) end--;
        try {
          await call("write", {
            data: data.slice(i, end),
            ...(kind ? { [kind]: true } : {}),
          });
        } catch {}
        i = end;
      }
    }
    sending = false;
  }
  api
    .loadTerminal()
    .then(({ renderer, host }) =>
      renderer.create(view, {
        ...(host ? { host } : {}),
        theme: shellThemes[theme],
        font: { size: 12.5 },
        onData: (data) => send(data),
        onBinary: (data) => send(data, "binary"),
        onReply: (data) => send(data, "reply"),
        onResize: (cols, rows) => {
          size = { cols, rows };
          void call("resize", size).catch(() => {});
        },
        onSelectionChange: () => {},
        beforeKey: () => true,
        onLinkActivate: (url) => {
          if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener");
        },
      }),
    )
    .then((handle) => {
      if (stopped) return handle.dispose();
      term = handle;
      handle.setVisible?.(true);
      if (online) attach();
      if (wantFocus) focus();
    })
    .catch(() => say("Couldn’t load T3’s terminal renderer"));
  return {
    sync(isOnline) {
      if (isOnline === online) return;
      online = isOnline;
      if (!online) {
        off?.();
        off = null;
        say("Machine offline");
      } else if (term) attach();
    },
    focus,
    setTheme(name) {
      theme = name;
      term?.setTheme?.(shellThemes[name]);
    },
    // Leaving Fleet detaches the view. The shell keeps running.
    stop() {
      stopped = true;
      off?.();
      term?.dispose();
      term = null;
    },
    // Removing the node from the canvas ends the shell.
    kill() {
      this.stop();
      void call("close", { deleteHistory: true }).catch(() => {});
    },
  };
}
