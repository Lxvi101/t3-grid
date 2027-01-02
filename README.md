# Fleet for T3 Code

Fleet adds a live canvas to T3 Code, showing agent threads across your connected machines. See their status and parent–subagent connections, group them by project, and keep terminals, drawings, notes and web previews alongside your work.

![Fleet canvas with linked agent sessions](docs/canvas.png)

## What's new in 1.6

**[Drawing](#draw-directly-on-the-canvas) is rebuilt.** Press **D** for smoother ink, a tool dock at the bottom and styles on the right. New: sticky notes, a highlighter, a laser pointer, more shapes with labels, rotation and a right-click menu.

**Strokes no longer vanish.** Dots, quick flicks and interrupted strokes are kept, and a failed save is retried until it works.

Details are in the [1.6 release notes](https://github.com/Lxvi101/t3-grid/releases/tag/v1.6.0). Earlier: [1.5](https://github.com/Lxvi101/t3-grid/releases/tag/v1.5.0).

## Install

You need macOS, Git, and a signed **T3 Code (Beta)** app with **View → Use Custom Frontend…**. Fleet was tested with T3 Code 0.1.18. Connected machines can run any OS. No separate Node, Bun, server or MCP setup is needed.

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh
```

Save any drafts, then in T3 Code choose **View → Use Custom Frontend…**. Press **⌘⇧G**, enter `~/.t3/frontends/t3-fleet`, and choose **Trust and Use**. Custom frontends get T3 Code's desktop permissions, so only trust code you have reviewed.

The installer keeps the source at `~/.t3/frontend-src/fleet` and installs an updater that rebuilds Fleet when T3 Code changes. To skip the updater, replace `sh` above with `sh -s -- --no-updater`. If your app is not in `/Applications`, set `T3_APP` to its absolute path before running `sh`.

### Forks of T3 Code

Fleet is made for T3 Code, and nothing changes there. If your app is a fork that keeps T3 Code's frontend, tell the installer where it is, which data folder it uses and how it is signed:

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh |
  T3_APP="/Applications/My Fork.app" T3_HOME="$HOME/.my-fork" \
  T3_SIGNATURE='identifier "com.example.my-fork" and anchor apple generic and certificate leaf[subject.OU] = "TEAMID1234"' sh
```

`codesign -dv "/Applications/My Fork.app"` shows the identifier and team. The updater and **Update to …** keep these settings, and both apps can have Fleet on the same Mac. Forks aren't tested: if the frontend differs too much, the build stops and your app stays as it is.

## Use Fleet

- Open **Fleet** at the bottom of the T3 Code sidebar. Drag empty space to select threads, panels and drawings together. Drag a selected item to move the selection. Hold **Space** and drag to pan. Pinch or use **+** and **−** to zoom. Press **F** to fit everything. It follows T3 Code's appearance: light when T3 is light, dark when it's dark.
- Every open thread is on the canvas. When you're done with one, click its check to settle it in T3; it leaves the canvas. To keep it open but out of the way, right-click the check and choose **Hide from canvas**: it moves to the shelf at the bottom, and you can drag it back.
- Click a thread card to read and reply in a quick view. Drag the bottom-right corner past halfway and the card snaps to chat size, with T3’s full chat inside. Select text to quote it, reply in place, or shrink the card to bring back the summary. Drag a card by its header to pin it in place; right-click it and choose **Reset position** to put it back. Threads with a question or approval glow blue until you answer. Cards keep their place when a thread asks a question or finishes.
- Right-click the canvas to start a session or add a terminal, note or web preview. Right-click a machine, thread or project frame to start one there, and for more actions. **Arrange board** in the same menu tidies everything you placed by hand, and **Undo** puts it back.
- Click a machine to see its load and the processes using the most CPU right now. Fleet reads them through a private T3 terminal, only while that machine is on view. **Clean up** starts an agent on that machine with the provider and model you pick. Edit its prompt, or have it ask before running commands, under the cleaner's settings. Drag a machine to move it with its threads.
- Card buttons open a thread's terminal output, Git changes, web preview, browser or device. The Git button shows which folder the thread works in: the project folder or a worktree, on which machine. Open it in Finder, or copy its path. For a worktree, the panel shows how many commits aren't yet in the project folder's branch (usually `main`). **Merge into main** merges them there after you confirm. Fleet won't merge while the project folder has uncommitted changes, and it backs out a merge that conflicts, so nothing changes. You can tap, swipe and type in a device view. A web preview of `localhost` on another machine reaches it through T3's port forwarding. The preview suggests addresses: dev servers running on that machine now, localhost links its agent mentioned, and ones you opened there before.
- Rings at the top right show each provider account's weekly limit, emptying as you use it. Click them for **Usage**, which lists every account T3 reads on your machines once, with its weekly and session windows, or why T3 can't read it.
- Click a project's name, on its frame or on a card, to see everywhere it lives: its folder on each machine and the worktrees its open sessions use, whether anything there is uncommitted, and which sessions work in each. Commit from those sessions in T3 Code.
- Turn on **Projects** to group threads in project frames. **Home** shows your open threads, news and anything running. **Live** shows only what is running or waiting on you. **7d** adds everything from the last week. You can also filter by machine.
- Press **⌘N** anywhere on the board to start a new session. In the draft, **⌘↵** starts it in the background and leaves a fresh draft for the next one.
- Threads that finished or failed since you last read them glow and show **New** and a bell until you open them or dismiss the bell. This follows T3's "Done" label. Settled threads stay off the canvas. **Needs input** shows threads waiting for a question or approval.

## Draw directly on the canvas

Press **D** or click **Draw**. Sketch over live threads, label a workflow or drop screenshots onto the canvas. Choose **Done** to work with the cards again. Drawings stay visible and move with the canvas.

- **Tools** are in the dock at the bottom: **V** select, **H** hand, **D** or **P** draw, **E** eraser, **A** arrow, **T** text, **N** sticky note, **I** image, **R** rectangle, **O** ellipse and **L** line. The arrow at its end opens more shapes, a highlighter (**⇧D**) and a laser pointer (**K**) whose marks fade. **1–9** pick tools in dock order. **G** goes back to the last shape, and **Q** keeps a tool active after you use it.
- **Styles** are on the right: colors, opacity, fill, stroke, size, and fonts for text. They apply to what is selected and to what you draw next. Black ink turns white on a dark canvas, so it always shows.
- **Ink** keeps everything you draw, down to a dot. Only **Esc** while the button is still down throws a stroke away. Hold **Shift** for a straight line. Drawings save on this Mac as you make them. If a save fails, Fleet shows **Not saved yet** and keeps trying.
- **Shapes** can be dragged out or placed with a click. Hold **Shift** for equal sides or **Option** to draw from the center. Double-click a shape, note, arrow or empty space to type. **Enter** or **Esc** finishes the text; **Shift-Enter** starts a new line.
- **Select** by clicking or dragging a box. An empty shape is picked by its outline or a click inside it, so you can still reach what it surrounds. Drag the corners or sides to resize, or the handle above to turn. Hold **⌘** while dragging to line up with other shapes and cards, or **Option** to drag a copy.
- **Arrows** attach to a thread, panel or shape and follow it. Hold **⌘** to skip that. Drag a blue midpoint to bend an arrow; double-click a white bend handle to remove it. Choose **Rounded**, **Sharp** or **Elbow** paths and set each arrowhead.
- **Right-click** a drawing to copy, group, align, reorder, flip or lock it. **⌘C**, **⌘X**, **⌘V** and **⌘D** work as usual, **⌘G** groups, **[** and **]** send to back or bring to front, and **⌘Z** and **⇧⌘Z** undo and redo. Copy and apply a style with **⌘⌥C** and **⌘⌥V**.
- Paste or drop PNG, JPEG or WebP images while drawing. **To agent** attaches the selected drawing objects, or all drawing objects if nothing is selected, as a PNG in a draft. Live thread contents stay out of the image.

## How to get your usage display right

Each ring at the top right is one provider account. Fleet shows the limits T3 reads, so if an account is missing or its ring is dashed, T3 has no reading for it yet. Hover the ring to see why, then:

- **"T3 needs access"**: open **Usage** in T3 and allow access on that machine.
- **You switch between several logins** (for example two Claude accounts): T3 only reads the one that's signed in. Route them through a [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) hub and add it to T3 once:
  1. Find the hub's address, for example `https://your-host:8317`. If Claude Code already goes through the hub, it's the `ANTHROPIC_BASE_URL` in `~/.claude/settings.json`.
  2. Find its management key: `remote-management.secret-key` in the hub's `config.yaml`. If it's stored hashed, set a new key there and restart the hub.
  3. In T3, open **Settings → Providers → Usage sources → Add a CLIProxyAPI hub**, enter the address and key, and save.

  T3 then reads every account in the hub, and Fleet shows each with its own ring. The same login on several machines is still one ring.
- **The account isn't in T3 at all**: add it as another provider in T3's settings, signed in to that account.

## Update or uninstall

When a newer release is out, Fleet shows **Update to …** next to its name. Click it to run the install command on this Mac; T3 Code then reloads Fleet. Fleet checks GitHub's release list at most every six hours, when you open it. You can also run the install command again yourself. Either way, it preserves your canvas and refuses to overwrite local source changes. If you still see the old interface, press **⌘⇧R** in T3 Code.

To uninstall, first choose **View → Restore Bundled Frontend**, then run:

```sh
curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh -s -- --uninstall
```

This removes the built frontend and updater, but leaves the source checkout and canvas data. Canvas data is local to this Mac and can be lost if app storage is cleared. T3 Code updates can break custom frontends; restore the bundled frontend if Fleet stops working.

[MIT license](LICENSE) applies to Fleet's customizations; T3 Code has its own terms.
