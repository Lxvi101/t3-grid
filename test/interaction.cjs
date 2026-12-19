const { chromium } = require("playwright-core");
const path = require("path"),
  assert = require("node:assert/strict");
const src = path.resolve(__dirname, "..");
const shell = `<html class="dark"><head><meta charset='utf-8'><link rel="stylesheet" href="/fleet.css"></head><body>
<div id="root"><main data-slot="sidebar-inset" style="position:fixed;left:240px;top:0;right:0;bottom:0;background:#222;color:#eee"><p>Thread view</p><textarea aria-label="Composer"></textarea></main><div data-sidebar="footer"><ul data-sidebar="menu"><li><button data-sidebar="menu-button" data-size="icon">Settings</button></li><li class="ml-auto"></li></ul></div></div>
<script type="module">
import {install} from "./fleet.js";
const hosts=['A','B'].map((id,i)=>({environmentId:id,environmentLabel:i?'Build server':'MacBook Pro',connectionState:'connected'}));
const names=['Improve the card layout','Compare spacing across screens','Audit the sync service','Index local workspaces','Profile the new dashboard','Update customer pages'];
const rows=names.map((title,i)=>({id:String(i),title,source:{latestVisibleMessage:{text:"Checking the latest changes in the build."}},environmentId:i<3?'A':'B',projectId:0,modelSelection:{model:'gpt-6.3-astra'},updatedAt:new Date().toISOString(),latestRun:{status:'running'},lineage:{parentThreadId:i===1?'0':null}}));
rows.push({id:'6',title:'Write release notes',source:{latestVisibleMessage:{text:"Done."}},environmentId:'A',projectId:0,modelSelection:{model:'gpt-6.3-astra'},updatedAt:new Date().toISOString(),latestRun:{status:'completed'},lineage:{}});
rows.push({id:'7',title:'Settled thread',source:{},environmentId:'A',projectId:0,modelSelection:{model:'m'},updatedAt:new Date().toISOString(),latestRun:{status:'completed'},lineage:{},settledOverride:'settled',settledAt:new Date().toISOString()});
rows.push({id:'8',title:'Snoozed thread',source:{},environmentId:'A',projectId:0,modelSelection:{model:'m'},updatedAt:new Date().toISOString(),latestRun:{status:'completed'},lineage:{},snoozedUntil:new Date(Date.now()+864e5).toISOString()});
window.notify=new Set();window.navs=[];window.arrived=[];
hosts.push({environmentId:'C',environmentLabel:'Idle server',connectionState:'connected'});
const load=window.load={_tag:'Success',timestamp:Date.now(),value:{cpuCount:10,cpuUtilization:0.36,totalMemoryBytes:16*2**30,availableMemoryBytes:7*2**30}};
rows[2].hasPendingUserInput=true;
const tabs=window.tabs={'A:0':{sessions:{one:{title:"Docs",tabId:"one",runtime:"server"},two:{title:"Home",tabId:"two",runtime:"server"}},activeTabId:"two"}};
const devices={devices:[{hostId:"mac",id:"phone",platform:"ios",name:"Test phone"},{hostId:"mac",id:"pad",platform:"ios",name:"Test iPad",booted:true},{hostId:"mac",id:"off",platform:"ios",name:"Shut down sim",booted:false}],hosts:[],sessions:[{threadId:"0",hostId:"mac",deviceId:"phone"}]};window.devices=devices;
window.feeds=0;
window.reports=[];
const aggregateUsage=rows=>{
  const n=rows.length?1:0;
  const model={provider:"Codex",model:"gpt-6.3-astra",costUsd:7.25*n,totalTokens:1200000*n,records:n,unpricedRecords:0};
  return {...model,providers:[model],models:[model],uncachedInputTokens:250000*n,cachedInputTokens:800000*n,cacheCreationTokens:0,outputTokens:150000*n,reasoningTokens:16000*n,sessions:8*n,costQuality:{unpricedShare:0},contractMismatches:[],duplicateSources:rows.slice(1)};
};
window.calls=[];window.shellCloses=()=>calls.filter(([op,a])=>op==="close"&&!a.input.terminalId.startsWith("fleet-probe")).length;window.attached=[];window.probe={value:{output:{chunks:[],nextOffset:0}}};window.updateOut={value:{output:{chunks:[],nextOffset:0}}};window.sessionCount=0;window.forwards=[];window.desktopBridge={preview:{sharesLoopback:async e=>e==='A',listPortForwards:async()=>[],forwardPort:async(e,p)=>{window.forwards.push([e,p]);return {environmentId:e,remotePort:p,localPort:p+1000}}}};
const shellAtom={_tag:"Success",value:{status:"running",output:{chunks:[{startOffset:0,data:"fleet$ "}],nextOffset:7}}};
install({
  engageChat:(el,on)=>(window.engaged||=[]).push(on),
  mountChat:(el,ref)=>{
    window.chatRef=ref;
    el.innerHTML='<p>Message</p><button>Quote</button><button class="swap">Show more</button><textarea></textarea>';
    el.querySelector("button").onclick=()=>el.querySelector("textarea").value="Quoted ";
    // Like React: the container handles the click and replaces the button.
    el.addEventListener("click",(e)=>{if(e.target.matches?.(".swap")){const b=document.createElement("button");b.className="swap";b.textContent="Show less";e.target.replaceWith(b)}});
    return ()=>window.chatRef=null;
  },
  terminal:{attach:({environmentId,input})=>{attached.push({environmentId,...input});return shellAtom},write:"write",resize:"resize",close:"close",open:"open",observe:({input})=>input.terminalId.startsWith("fleet-probe")?window.probe:input.terminalId.startsWith("fleet-update")?window.updateOut:({})},
  fleetVersion:"v1.0.0",
  threadCommands:{startTurn:"startTurn",settle:"settle"},
  run:(store,op,args)=>{calls.push([op,args]);if(op==="settle"){const r=rows.find(r=>r.id===args.input.threadId);if(r)r.settledAt=new Date().toISOString();setTimeout(()=>notify.forEach(f=>f()),30)}return new Promise(r=>setTimeout(()=>{if(op==="write")arrived.push(args.input.data);r({_tag:"Success",value:op==="open"?{pid:4242}:{}})},op==="write"?Math.random()*25:0))},
  loadTerminal:async()=>({theme:()=>({}),renderer:{create:async(el,o)=>{
    const out=document.createElement("pre"),input=document.createElement("textarea");
    input.setAttribute("aria-label","Terminal input");el.append(out,input);
    input.oninput=()=>{o.onData(input.value);input.value=""};o.onResize(100,28);
    return {write:d=>out.textContent+=d,resetAndWrite:d=>out.textContent=d,dispose:()=>el.replaceChildren(),setTheme:t=>window.termTheme=t};
  }}}),
  previews:()=>tabs,runtimeId:(ref,epoch,id)=>id,
  devices:{state:()=>({_tag:"Success",value:devices})},deviceAccess:async()=>({}),
  loadDevice:async()=>({fleetStream:(a)=>{(window.streams||=[]).push(a.deviceId);const canvas=document.createElement("canvas");canvas.width=100;canvas.height=200;window.touches=[];window.keys=[];return {canvas,state:{hasFrame:true,input:{connected:true}},stream:{sendTouch:(t,x,y)=>window.touches.push([t,+x.toFixed(2),+y.toFixed(2)]),sendKey:(e,t)=>window.keys.push([e.key,t])}}}}),
  loadBrowser:async()=>({access:async()=>({}),painter:(canvas,ready)=>({paint:ready,stop:()=>{}}),
    connect:(input,handlers)=>{window.feed=input;window.feeds++;handlers.onFrame();return {stop:()=>window.feeds--}}}),
  aggregateUsage,
  newThread:(ref,o)=>{window.started=ref;window.startOptions=o;return Promise.resolve({draftId:'d1',threadId:'new'+(++window.sessionCount)})},
  scratch:async env=>({environmentId:env,id:'scratch-'+env}),
store:{get:a=>a,subscribe:(a,fn)=>{const listener=()=>fn();notify.add(listener);return ()=>notify.delete(listener)}},projects:{projectsAtom:[{environmentId:'A',id:0,title:'T3 Code',workspaceRoot:'/example'},...Array.from({length:10},(_,i)=>({environmentId:'B',id:'r'+i,title:'Repo '+(i+1),workspaceRoot:'/srv/repo-'+(i+1)}))]},machines:{environmentsAtom:hosts},threads:{visibleThreadShellsAtom:rows},config:{usageSummary:q=>{reports.push(q);return q.environmentId==="C"?{_tag:"Failure"}:{_tag:"Success",value:{sources:[{status:"ok"}]}}},liveHostResources:()=>load,configValueAtom:()=>({settings:{enableDeviceSupport:true},environment:{platform:{os:'darwin'}},providers:[{instanceId:'Codex',displayName:'Codex',enabled:true,isAvailable:true,status:'ready',models:[{slug:'gpt-6.3-astra',name:'GPT 6.3 Astra',isDefault:true},{slug:'gpt-6.3-mini',name:'GPT 6.3 Mini'}],usageLimits:{windows:[{label:'Weekly',usedPercent:35}]}},{instanceId:'claudeAgent',displayName:'Claude',enabled:true,isAvailable:true,status:'ready',models:[{slug:'claude-opus-5-5',name:'Opus 5.5'}]},{instanceId:'off',displayName:'Off',enabled:false,models:[{slug:'x'}]}]})},git:{status:()=>({_tag:'Success',value:{refName:'main',pr:{number:125,state:'open',title:'Feature'},workingTree:{files:[{path:'src/board.ts',insertions:9,deletions:1}],insertions:9,deletions:1}}})},detail:{threadAtom:({threadId})=>threadId==='6'?{projection:{providerThreads:[],visibleTurnItems:[{item:{type:'user_message',text:'Add step images to the recipe details page and keep the layout tidy on small screens.'}},...Array.from({length:3},(_,i)=>({item:{type:'assistant_message',text:'Update '+(i+1)+': '+'The isolated check caught a few changes that landed in the wrong place while I was separating the files. '.repeat(3)}}))]}}:({projection:{providerThreads:[{id:threadId,contextUsage:{usedTokens:24000,maxTokens:128000}}],visibleTurnItems:[{item:{type:'command_execution',input:'echo '+threadId,output:'output for '+threadId+(threadId==='3'?'\\n  ➜  Local:   http://localhost:5180/':'')}}]}})},status:t=>t.hasPendingUserInput?'input':t.id==='3'?'limited':(['6','7','8','9'].includes(t.id)||t.idle)?'idle':'working',router:{state:{location:{href:'/start'}},navigate:r=>{navs.push(r);if(r.params)window.destination=r.params}}});
window.rows=rows;
</script></body></html>`;
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1250, height: 950 },
    });
    page.on("pageerror", (e) => console.log(e.message));
    page.on("console", (e) => {
      if (e.type() === "error") console.log(e.text().slice(0, 200));
    });
    page.setDefaultTimeout(3000);
    await page.route("https://desktop.test/**", (r) => {
      const p = new URL(r.request().url()).pathname;
      return p === "/"
        ? r.fulfill({ contentType: "text/html", body: shell })
        : r.fulfill({ path: path.join(src, p) });
    });
    await page.route("https://api.github.com/**", (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ tag_name: "v1.2.0", html_url: "https://example.test/release" }) }),
    );
    await page.goto("https://desktop.test/");
    // "Write release notes" is open but was hidden from the canvas before.
    await page.evaluate(() => localStorage.setItem("fleet.canvas.v1", JSON.stringify({ layout: 2, hidden: { '["A","6"]': true } })));
    await page.getByLabel("Fleet", { exact: true }).click();
    await page.locator(".node").first().waitFor();

    // Grid follows T3's appearance: light when T3 is light, dark when dark.
    const look = () =>
      page.evaluate(() => {
        const d = document.querySelector("#t3-fleet"), n = document.querySelector(".node");
        return [d.dataset.theme, getComputedStyle(d).backgroundColor, getComputedStyle(n).color];
      });
    const darkLook = await look();
    assert.equal(darkLook[0], "dark");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.waitForFunction(() => document.querySelector("#t3-fleet").dataset.theme === "light");
    const lightLook = await look();
    const lum = (c) => c.match(/\d+/g).slice(0, 3).reduce((a, b) => a + +b, 0) / 3;
    assert.ok(lum(lightLook[1]) > 220, "light canvas: " + lightLook[1]);
    assert.ok(lum(lightLook[2]) < 60, "dark text on cards: " + lightLook[2]);
    if (process.env.FLEET_SCREENSHOTS) await page.screenshot({ path: "light.png" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.waitForFunction(() => document.querySelector("#t3-fleet").dataset.theme === "dark");
    assert.deepEqual(await look(), darkLook);
    assert.equal(await page.locator(".node").count(), 6);
    await page.getByLabel("Filter by machine").selectOption("A");
    assert.equal(await page.locator(".node").count(), 3);
    await page.getByLabel("Filter by machine").selectOption("");
    assert.equal(await page.locator(".empty").isVisible(), false);
    assert.equal(await page.getByPlaceholder("Find a thread").count(), 0, "no thread search on the canvas");
    await page.evaluate(() => {
      rows[2].title = "Review sync changes";
      notify.forEach((f) => f());
    });
    await page.getByText("Review sync changes").waitFor();
    // Live narrows the board to what is running or waiting on you; Home
    // brings the rest of the workspace back.
    {
      const states = () => page.locator(".node").evaluateAll((els) => els.map((el) => el.dataset.state));
      await page.evaluate(() => {
        const ago = new Date(Date.now() - 60000).toISOString();
        rows.push({id:'calm',title:'Finished and open',idle:true,source:{},environmentId:'A',projectId:0,modelSelection:{model:'m'},updatedAt:ago,lastVisitedAt:new Date().toISOString(),latestRun:{status:'completed',completedAt:ago},lineage:{}});
        notify.forEach((f) => f());
      });
      const calm = page.locator(".node", { hasText: "Finished and open" });
      await calm.waitFor();
      const home = await states();
      // Nothing moves: the view stays and every card that stays keeps its spot.
      const spots = () => page.evaluate(() => ({
        view: document.querySelector(".board").style.transform,
        cards: Object.fromEntries([...document.querySelectorAll(".node")].map((el) => [el.querySelector("strong").textContent, el.style.transform])),
      }));
      const before = await spots();
      await page.locator('[data-scope="live"]').click();
      await page.waitForFunction((n) => document.querySelectorAll(".node").length < n, home.length);
      const during = await spots();
      assert.equal(during.view, before.view, "the view stays");
      for (const [title, at] of Object.entries(during.cards))
        assert.equal(at, before.cards[title], title + " stays where it was");
      const live = await states();
      assert.ok(live.length > 0, "running cards stay");
      assert.ok(live.every((s) => ["Running", "Waiting", "Message", "Input", "Approval", "Limited"].includes(s)), live.join());
      assert.equal(await calm.count(), 0);
      await page.locator('[data-scope="home"]').click();
      await calm.waitFor();
      assert.deepEqual(await spots(), before, "Home comes back exactly as it was");
      await page.evaluate(() => {
        rows.splice(rows.findIndex((r) => r.id === "calm"), 1);
        notify.forEach((f) => f());
      });
      await calm.waitFor({ state: "detached" });
    }
    // A machine whose device state leaves out a list (another T3 version)
    // never breaks the board.
    await page.evaluate(() => {
      window.savedSessions = window.devices.sessions;
      delete window.devices.sessions;
      notify.forEach((f) => f());
    });
    await page.waitForTimeout(400);
    assert.equal(await page.locator(".empty").isVisible(), false, await page.locator(".empty").textContent());
    await page.evaluate(() => {
      window.devices.sessions = window.savedSessions;
      notify.forEach((f) => f());
    });
    await page.getByLabel("Zoom in").click();
    await page.getByLabel("Fit graph (F)").click();

    const snap = async (name) => {
      if (process.env.FLEET_SCREENSHOTS)
        await page.screenshot({ path: name + ".png" });
    };
    const root = page.locator(".node").filter({ hasText: "Improve the card" });
    await root.getByText("Context 19%").waitFor();
    await snap("canvas");
    // A question lights its card blue, like news; an ordinary card doesn't.
    const asking = page.locator(".node").filter({ hasText: "Review sync changes" });
    assert.equal(await asking.getAttribute("data-state"), "Input");
    const glow = (card) => card.evaluate((el) => getComputedStyle(el).getPropertyValue("--news").trim());
    assert.equal(await glow(asking), "#8fb8ff");
    assert.notEqual(await asking.evaluate((el) => getComputedStyle(el).boxShadow), "none");
    assert.equal(await glow(root), "");
    await page.locator(".summary button").click();
    await page.locator(".requests").getByText("Review sync changes").waitFor();
    await snap("requests");
    await page.evaluate(() => {
      rows[2].hasPendingUserInput = false;
      notify.forEach((f) => f());
    });
    await page.locator(".summary button").waitFor({ state: "detached" });
    assert.equal(await page.locator(".attention").isVisible(), false);
    assert.equal(await page.evaluate(() => window.feeds), 0);
    await root.getByLabel(/View browser/).click();
    await page.locator(".screen canvas").waitFor();
    assert.equal(await page.evaluate(() => window.feed.interactive), false);
    assert.equal(await page.evaluate(() => window.feed.tabId), "two");
    await page.getByLabel("Browser tab").selectOption({ label: "Docs" });
    await page.waitForFunction(() => window.feed.tabId === "one");
    assert.equal(await page.evaluate(() => window.feeds), 1);
    assert.equal(
      await page.evaluate(() =>
        localStorage["fleet.canvas.v1"].includes("browser"),
      ),
      false,
    );
    await page.getByLabel("Close panel").click();
    assert.equal(await page.evaluate(() => window.feeds), 0);
    await page.evaluate(() => {
      const view = document.createElement("webview");
      view.dataset.previewTab = "desktop";
      view.capturePage = async () => ({
        toDataURL: () => document.createElement("canvas").toDataURL(),
      });
      document.body.append(view);
      tabs["A:0"] = {
        sessions: {
          desktop: {
            tabId: "desktop",
            runtime: "desktop",
            navStatus: { title: "Local" },
          },
        },
      };
      notify.forEach((f) => f());
    });
    await root.getByLabel("View browser on canvas", { exact: true }).click();
    await page.getByAltText("Browser preview").waitFor();
    await page.evaluate(() => {
      delete tabs["A:0"];
      notify.forEach((f) => f());
    });
    await page.getByText("Session no longer available").waitFor();
    assert.equal(await page.locator(".screen img").count(), 0);
    await page.getByLabel("Close panel").click();
    await root.getByLabel(/View device/).click();
    await page.locator(".screen canvas").waitFor();
    // The picker also offers other simulators running on that machine.
    const pick = page.locator(".pop").getByLabel("Device");
    assert.deepEqual(
      await pick.locator("optgroup").evaluateAll((gs) => gs.map((g) => [g.label, [...g.children].map((o) => o.textContent)])),
      [["This thread", ["Test phone"]], ["Also running", ["Test iPad"]]],
    );
    await pick.selectOption({ label: "Test iPad" });
    await page.waitForFunction(() => window.streams.at(-1) === "pad");
    await pick.selectOption({ label: "Test phone" });
    await page.waitForFunction(() => window.streams.at(-1) === "phone");
    await page.locator(".screen canvas").waitFor();
    // Pinning keeps the live view in place on the canvas and moves nothing.
    const cardsAt = () =>
      page.evaluate(() => ({
        board: document.querySelector(".board").style.transform,
        cards: [...document.querySelectorAll(".node")].map(
          (n) => n.style.transform,
        ),
      }));
    const unpinned = await cardsAt();
    await page.waitForTimeout(300); // let the open animation settle
    // Taps and swipes reach the device, measured on the letterboxed picture.
    assert.equal(await page.locator(".pop .screen-tools span").isVisible(), false, "no View only badge");
    const pic = await page.locator(".pop .screen-view canvas").boundingBox();
    const scale = Math.min(pic.width / 100, pic.height / 200),
      cw = 100 * scale,
      ch = 200 * scale,
      cx = pic.x + (pic.width - cw) / 2,
      cy = pic.y + (pic.height - ch) / 2;
    await page.mouse.move(cx + cw * 0.25, cy + ch * 0.5);
    await page.mouse.down();
    await page.mouse.move(cx + cw * 0.75, cy + ch * 0.5, { steps: 3 });
    await page.mouse.up();
    const touches = await page.evaluate(() => window.touches);
    assert.deepEqual(touches[0], ["begin", 0.25, 0.5]);
    assert.deepEqual(touches.at(-1), ["end", 0.75, 0.5]);
    assert.ok(touches.some((t) => t[0] === "move"));
    // A click on the letterbox beside the picture sends nothing.
    if (cx - pic.x > 8) {
      await page.mouse.click(pic.x + 3, cy + ch / 2);
      assert.equal(await page.evaluate(() => window.touches.length), touches.length);
    }
    await page.keyboard.press("a");
    assert.deepEqual(await page.evaluate(() => window.keys), [["a", "down"], ["a", "up"]]);
    const popBox = await page.locator(".pop").boundingBox();
    const view = await page.locator(".pop .screen-view canvas").elementHandle();
    await page.getByLabel("Pin to canvas", { exact: true }).last().click();
    assert.equal(await page.locator(".pop").count(), 0);
    const pinned = page.locator(".board .tile.screen");
    const pinBox = await pinned.boundingBox();
    for (const k of ["x", "y", "width", "height"])
      assert.ok(Math.abs(pinBox[k] - popBox[k]) < 2, k);
    assert.deepEqual(await cardsAt(), unpinned);
    assert.ok(await view.evaluate((c) => c.isConnected));
    await root.getByLabel(/View device/).click();
    assert.equal(await page.locator(".pop").count(), 0);
    await pinned.getByLabel("Close panel").click();
    assert.equal(await pinned.count(), 0);
    // Showing the pinned panel may scroll the view to it. No card moves.
    assert.deepEqual((await cardsAt()).cards, unpinned.cards);

    assert.equal(await page.locator(".hub .host-load").count(), 2);
    await page.getByLabel("Machine resources").click();
    assert.equal(await page.locator(".host-row").count(), 3);
    await page.locator(".host-row").last().getByText("Idle server").waitFor();
    await page.evaluate(() => {
      window.load.value.cpuUtilization = 0.95;
      notify.forEach((f) => f());
    });
    await page.locator(".host-row .high").first().waitFor();
    assert.equal(await page.evaluate(() => calls.filter((c) => c[0] === "open").length), 0, "the overview opens no terminal");
    await snap("machines");
    // One machine up close: what's using its CPU, sampled while it's on view.
    const firstHub = await page.locator(".hub strong").first().textContent();
    await page.locator(".hub .host-load").first().click();
    await page.locator(".machine-title", { hasText: firstHub }).waitFor();
    await page.getByText("7 GiB available of 16 GiB", { exact: false }).first().waitFor();
    await page.waitForFunction(() => calls.some((c) => c[0] === "write" && /ps -Ao/.test(c[1].input.data)));
    await page.evaluate(() => {
      probe.value.output.chunks.push({ startOffset: 0, data: "FLEET_GPU=41\r\nFLEET_LOAD=6.2\r\nFLEET_PS=812 98.3 1260464 13000:03.45 /Applications/Ardia.app/Contents/Frameworks/Ardia Helper (Renderer).app/Contents/MacOS/Ardia Helper (Renderer)\r\nFLEET_PS=77 4.0 2048 0:02.00 /usr/sbin/mDNSResponder\r\nFLEET_END\r\n" });
      notify.forEach((f) => f());
    });
    await page.locator(".procs li.high", { hasText: "Ardia Helper (Renderer)" }).waitFor();
    await page.locator(".procs .long", { hasText: "9 days CPU total" }).waitFor();
    await page.locator(".machines .load-meter", { hasText: "GPU" }).waitFor();
    // The cleaner: pick a model, edit the prompt in its settings, start it.
    await page.getByLabel("Provider").selectOption("claudeAgent");
    assert.equal(await page.getByLabel("Model").inputValue(), "claude-opus-5-5");
    await page.getByLabel("Cleaner settings").click();
    const prompt = page.locator(".cleaner textarea");
    assert.match(await prompt.inputValue(), /^Clean up \{machine\}\./);
    await prompt.fill("Tidy {machine}, carefully.");
    await snap("machine");
    await page.getByRole("button", { name: "Start cleaner" }).click();
    await page.waitForFunction(() => calls.some((c) => c[0] === "startTurn"));
    const started = await page.evaluate(() => calls.find((c) => c[0] === "startTurn")[1]);
    assert.equal(started.environmentId, "A");
    assert.equal(started.input.message.text, "Tidy " + firstHub + ", carefully.");
    assert.deepEqual(started.input.modelSelection, { instanceId: "claudeAgent", model: "claude-opus-5-5" });
    assert.equal(started.input.runtimeMode, "full-access");
    assert.equal(started.input.bootstrap.createThread.projectId, "scratch-A");
    assert.equal(started.input.bootstrap.createThread.title, "Clean up " + firstHub);
    await page.locator(".peek-frame").waitFor();
    assert.equal(await page.evaluate(() => window.destination.threadId), started.input.threadId);
    await page.getByLabel("Close quick view").click();
    await page.locator(".peek-frame").waitFor({ state: "hidden" });
    // Settings are kept.
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("fleet.canvas.v1")).cleaner.provider), "claudeAgent");
    await page.getByLabel("All machines").click();
    await page.locator(".host-row").first().waitFor();
    await page.getByLabel("Close machines").click();
    await page.waitForFunction(() => calls.some((c) => c[0] === "close" && c[1].input.terminalId.startsWith("fleet-probe")));
    assert.equal(await page.locator(".terminal").count(), 0);
    assert.equal(await page.locator('header [data-action="usage"]').count(), 1);
    const usageButton = page.getByRole("button", { name: "Usage limits by account" });
    await usageButton.click();
    assert.equal(await usageButton.getAttribute("aria-pressed"), "true");
    await page.getByText("65% left").first().waitFor();
    // Each account shows as a ring in the header, emptied as it's used.
    // The same unnamed Codex login on three machines reads the same: one ring.
    // Claude reports nothing yet: one dashed ring.
    assert.equal(await page.locator("header .rings .fleet-ring").count(), 2);
    assert.equal(await page.locator("header .rings .unread-limit").count(), 1);
    assert.match(await page.locator("header .rings span").nth(1).getAttribute("title"), /^Codex · MacBook Pro, Build server, Idle server · 65% left this week/);
    await snap("weekly");
    await page.getByText("By machine", { exact: true }).click();
    await page.getByText("35% used").first().waitFor();
    await page.getByText("Activity", { exact: true }).click();
    await page
      .getByText("2 of 3 machines reporting", { exact: false })
      .waitFor();
    await page.locator(".usage-total").getByText("1.2M").waitFor();
    await page.getByText("Shared sources count once in the total.").waitFor();
    await page.getByText("30 days", { exact: true }).click();
    assert.equal(await page.evaluate(() => reports.length), 6);
    await snap("usage");
    await page.getByLabel("Filter by machine").selectOption("A");
    await page
      .getByText("1 of 1 machines reporting", { exact: false })
      .waitFor();
    await page.getByLabel("Filter by machine").selectOption("");
    await page.getByLabel("Close usage").click();
    // Thread panels are popovers: nothing on the canvas moves when they open.
    const layout = () =>
      page.evaluate(() => ({
        board: document.querySelector(".board").style.transform,
        cards: [...document.querySelectorAll(".node")]
          .map((n) => n.style.transform + n.style.width + n.style.height)
          .sort(),
      }));
    const still = await layout();
    await root.getByLabel("Git changes").click();
    await page.locator(".pop.git").getByText("src/board.ts").waitFor();
    // Where the thread works: its folder, on which machine, and a copy button.
    assert.match(
      await page.locator(".pop.git .wt .ex-head").innerText(),
      /example\s+Project folder · MacBook Pro/,
    );
    assert.ok(await page.locator('.pop.git [data-git="copy"]').isVisible());
    assert.deepEqual(await layout(), still);
    await page.getByLabel("Expand panel").click();
    assert.ok(await page.locator(".pop.expanded").isVisible());
    assert.ok(await page.locator(".pop-scrim").isVisible());
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".pop.expanded").count(), 0);
    assert.equal(await page.locator(".pop").count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".pop").count(), 0);
    assert.equal(await page.locator("dialog[open]").count(), 1);
    await root.getByLabel("Git changes").click();
    await page.mouse.click(40, 600); // empty canvas
    assert.equal(await page.locator(".pop").count(), 0);
    assert.deepEqual(await layout(), still);
    await snap("popover");

    // Right-click the canvas to add a terminal exactly where you clicked.
    await page.mouse.click(1100, 500, { button: "right" });
    await page.getByRole("menuitem", { name: "Note" }).waitFor();
    const terminalRow = page.getByRole("menuitem", { name: "Terminal" });
    await terminalRow.hover();
    const machines = page.locator(".ctx.sub").first();
    await machines.waitFor();
    assert.deepEqual(await machines.locator("button span").allTextContents(), [
      "MacBook Pro",
      "Build server",
      "Idle server",
    ]);
    // Safe triangle: heading diagonally for the submenu across the next row
    // keeps it open. Resting on that row then switches.
    const tr = await terminalRow.boundingBox(),
      fitRow = await page.getByRole("menuitem", { name: "Arrange board" }).boundingBox();
    const left = (await machines.boundingBox()).x < tr.x;
    await page.mouse.move(left ? tr.x + 40 : tr.x + tr.width - 40, tr.y + tr.height / 2);
    await page.mouse.move(
      left ? fitRow.x + 6 : fitRow.x + fitRow.width - 6,
      fitRow.y + fitRow.height / 2,
      { steps: 8 },
    );
    assert.equal(await page.locator(".ctx.sub").count(), 1);
    assert.equal(await terminalRow.getAttribute("aria-expanded"), "true");
    await page.waitForTimeout(450);
    assert.equal(await page.locator(".ctx.sub").count(), 0);
    // Long project lists scroll inside the menu and can be filtered by typing.
    await terminalRow.hover();
    await machines.getByRole("menuitem", { name: "Build server" }).hover();
    const repos = page.locator(".ctx.sub").nth(1);
    await repos.getByRole("menuitem", { name: "Repo 10" }).waitFor();
    await repos.hover();
    await page.mouse.wheel(0, 200);
    assert.equal(await page.locator(".ctx:not([hidden])").count(), 3);
    await page.keyboard.type("7");
    assert.equal(await repos.getByLabel(/Filter Build server/).inputValue(), "7");
    assert.deepEqual(await repos.locator("button:visible span").allTextContents(), ["Repo 7"]);
    await page.keyboard.press("Enter");
    const repoShell = page.locator(".board .tile.shell");
    await repoShell.waitFor();
    assert.equal(await page.evaluate(() => attached.at(-1).cwd), "/srv/repo-7");
    page.once("dialog", (d) => d.accept());
    await repoShell.getByLabel("End terminal").click();
    await repoShell.waitFor({ state: "detached" });
    // Keyboard: open the menu, walk into Terminal ▸ MacBook Pro ▸ T3 Code.
    await page.mouse.click(1100, 500, { button: "right" });
    await page.getByRole("menuitem", { name: "Note" }).waitFor();
    await page.getByRole("menuitem", { name: "Terminal" }).hover();
    await machines.getByRole("menuitem", { name: "MacBook Pro" }).hover();
    await page.locator(".ctx.sub").nth(1).getByRole("menuitem", { name: "T3 Code" }).click();
    const term = page.locator(".board .tile.shell");
    await term.getByText("fleet$").waitFor();
    assert.equal(await page.locator(".ctx:not([hidden])").count(), 0);
    assert.deepEqual(await layout(), still);
    // Opens where clicked, nudged left just enough to stay fully on screen.
    const shellBox = await term.boundingBox();
    assert.ok(Math.abs(shellBox.y - 500) < 2, "same height as the click");
    assert.ok(shellBox.x < 1100 && Math.abs(shellBox.x + shellBox.width - (1250 - 24)) < 2, "right edge inside the window");
    const attach = await page.evaluate(() => attached.at(-1));
    assert.equal(attach.environmentId, "A");
    assert.equal(attach.cwd, "/example");
    await term.getByLabel("Terminal input").fill("ls");
    // Focusing a terminal near the edge never scrolls the canvas.
    assert.deepEqual(await page.evaluate(() => [document.querySelector("#t3-fleet").scrollLeft, document.querySelector("#t3-fleet").scrollTop]), [0, 0]);
    await page.waitForFunction(() =>
      calls.some(([op, a]) => op === "write" && a.input.data === "ls"),
    );
    // Keystrokes reach the shell in order even when the server answers out of order.
    await page.waitForFunction(() => arrived.includes("ls")); // earlier write settles first
    await page.evaluate(() => (arrived.length = 0));
    await term.getByLabel("Terminal input").pressSequentially("echo hello world", { delay: 0 });
    await page.waitForFunction(() => arrived.join("") === "echo hello world", null, { timeout: 4000 });
    // One switch turns every terminal light or dark.
    await term.getByLabel("Light terminal").click();
    await page.waitForFunction(() => document.querySelector(".tile.shell").classList.contains("light"));
    assert.equal(await page.evaluate(() => termTheme.background.r), 0xfb);
    await snap("terminal-light");
    await term.getByLabel("Dark terminal").click();
    await page.waitForFunction(() => !document.querySelector(".tile.shell").classList.contains("light"));
    assert.equal(await page.evaluate(() => termTheme.background.r), 0x0f);
    await term.getByLabel("Terminal input").press("Escape");
    assert.equal(await page.locator("dialog[open]").count(), 1);
    assert.equal(await term.count(), 1);
    await term.getByLabel("Expand panel").click();
    assert.ok(await page.locator(".tile.shell.expanded").isVisible());
    await page.mouse.click(30, 500);
    assert.equal(await page.locator(".tile.shell.expanded").count(), 0);
    assert.equal(await term.count(), 1);
    await snap("terminal-node");
    // Reopening Fleet reattaches to the same shell.
    await page.getByLabel("Back to T3 Code").click();
    await page.getByLabel("Fleet", { exact: true }).click();
    await term.getByText("fleet$").waitFor();
    // Reopening returns to the last view you scrolled to.
    still.board = (await layout()).board;
    const again = await page.evaluate(() => attached.at(-1));
    assert.equal(again.threadId, attach.threadId);
    // Only the Repo 7 terminal ended above. This one was just detached.
    assert.equal(await page.evaluate(() => shellCloses()), 1);

    // Right-click a card for its actions.
    await root.click({ button: "right", position: { x: 120, y: 60 } });
    await page.getByRole("menuitem", { name: /Terminal here/ }).waitFor();
    await page.getByRole("menuitem", { name: "Quick view" }).waitFor();
    await page.getByRole("menuitem", { name: "Open in T3 Code" }).waitFor();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".ctx:not([hidden])").count(), 0);
    assert.equal(await page.locator("dialog[open]").count(), 1);

    page.once("dialog", (d) => d.accept());
    await term.getByLabel("End terminal").click();
    assert.equal(await term.count(), 0);
    assert.equal(await page.evaluate(() => shellCloses()), 2);
    assert.deepEqual(await layout(), still);
    await root.getByLabel("Session output").click();
    await page.getByText("output for 0", { exact: false }).waitFor();
    assert.equal(await page.locator(".terminal").count(), 1);
    await page.getByLabel("Close panel").click();
    await root.getByLabel("Git changes").click();
    await page.getByText("src/board.ts").waitFor();
    await snap("git-popover");
    await page.getByLabel("Close panel").click();
    let loads = 0;
    await page.route("https://localhost:4173/**", (r) => {
      loads++;
      return r.fulfill({
        body: "<h1>Local page</h1>",
        contentType: "text/html",
      });
    });
    await root.getByLabel("Web preview", { exact: true }).click();
    const address = page.getByLabel("Address on MacBook Pro");
    await address.fill("https://example.org");
    await address.press("Enter");
    assert.equal(await page.locator("iframe").count(), 0);
    await address.fill("https://localhost:4173/");
    await address.press("Enter");
    await page.frameLocator("iframe").getByText("Local page").waitFor();
    await page.evaluate(() => {
      rows[2].title = "Changed";
      notify.forEach((f) => f());
    });
    await page.getByText("Changed", { exact: true }).waitFor();
    assert.equal(loads, 1);
    await page.getByLabel("Close panel").click();
    // A thread on another machine: T3 forwards that machine's port here.
    assert.deepEqual(await page.evaluate(() => window.forwards), []);
    await page.route("http://localhost:6180/**", (r) =>
      r.fulfill({ body: "<h1>Remote page</h1>", contentType: "text/html" }),
    );
    const far = page.locator(".node", { hasText: "Index local workspaces" });
    await far.getByLabel("Web preview", { exact: true }).evaluate((b) => b.click());
    // Suggested: the address its agent mentioned, marked running once the
    // machine reports what's listening. Other dev servers there show too.
    const chipsRow = page.locator(".preview .suggest");
    await chipsRow.getByText(":5180").waitFor();
    await page.waitForFunction(() => calls.some((c) => c[0] === "write" && c[1].environmentId === "B" && /lsof -nP -iTCP/.test(c[1].input.data)));
    await page.evaluate(() => {
      probe.value.output.chunks = [{ startOffset: 0, data: "FLEET_L=p12\r\nFLEET_L=cnode\r\nFLEET_L=n*:5180\r\nFLEET_L=n127.0.0.1:3000\r\nFLEET_L=crapportd\r\nFLEET_L=n*:49200\r\nFLEET_END\r\n" }];
      notify.forEach((f) => f());
    });
    await chipsRow.locator("button.up", { hasText: ":5180" }).waitFor();
    assert.deepEqual(await chipsRow.locator("b").allTextContents(), [":5180", ":3000"], "running and mentioned first; system services left out");
    assert.match(await chipsRow.locator("button").first().textContent(), /node · agent/);
    await chipsRow.getByText(":5180").click();
    await page.frameLocator("iframe").getByText("Remote page").waitFor();
    assert.deepEqual(await page.evaluate(() => window.forwards), [["B", 5180]]);
    assert.equal(await page.locator("iframe").getAttribute("src"), "http://localhost:6180/");
    assert.equal(await page.locator(".preview .body > small").textContent(), "Build server :5180 → this Mac :6180");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("fleet.canvas.v1")).recentPreviews[0].env), "B");
    await page.getByLabel("Close panel").click();
    await page.getByTitle("Group by project").click();
    // Projects only adds frames. The machine graph stays.
    assert.equal(await page.locator(".hub").count(), 2);
    // Only real projects get a frame. "No project" threads sit loose.
    assert.deepEqual(await page.locator(".frame .bar strong").allTextContents(), ["T3 Code"]);
    await snap("project");
    await page.getByLabel("Collapse project").first().click();
    assert.equal(await page.locator(".node").count(), 3);
    await page.getByLabel("Expand project").click();
    await page.getByTitle("Group by project").click();
    const drag = async (locator, dx, dy) => {
      const b = await locator.boundingBox(),
        x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 10 });
      await page.mouse.up();
    };
    // A click that wobbles a few pixels on a trackpad still opens the card
    // and pins nothing.
    {
      const t = await root.locator("strong").boundingBox();
      await page.mouse.move(t.x + 20, t.y + t.height / 2);
      await page.mouse.down();
      await page.mouse.move(t.x + 26, t.y + t.height / 2 + 4, { steps: 3 });
      await page.mouse.up();
      await page.locator(".peek-frame").waitFor();
      assert.equal(await page.evaluate(() => !!JSON.parse(localStorage.getItem("fleet.canvas.v1") || "{}").pins?.[window.destination && JSON.stringify([window.destination.environmentId, window.destination.threadId])]), false, "not pinned");
      await page.keyboard.press("Escape");
      await page.locator(".peek-frame").waitFor({ state: "hidden" });
    }
    // Wires follow a card while it is dragged, and release changes nothing
    // further: what the drag shows is where everything lands.
    const wires = () =>
      page.evaluate(() =>
        [...document.querySelector(".wires").paths],
      );
    const startWires = await wires();
    {
      const b = await root.locator(".meta").boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 - 30, { steps: 6 });
      await page.mouse.move(b.x + b.width / 2 + 100, b.y + b.height / 2 - 55, { steps: 6 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const during = await wires();
      assert.notDeepEqual(during, startWires, "wires move during the drag");
      const box = await root.boundingBox();
      await page.mouse.up();
      await root.getByLabel("Unpin and reset position").waitFor();
      assert.deepEqual(await wires(), during, "release keeps the previewed wires");
      assert.deepEqual(await root.boundingBox(), box);
    }
    const chat = root.locator(".fleet-chat");
    assert.equal(await chat.count(), 0);
    // Below chat size a card has two stops, a normal card and the smallest
    // readable chat, each with a click. Above that it resizes freely.
    await page.evaluate(() => Object.defineProperty(navigator, "vibrate", {
      configurable: true, value: () => (window.buzz = (window.buzz || 0) + 1),
    }));
    const size = () => root.evaluate((el) => [parseFloat(el.style.width), parseFloat(el.style.height)]);
    const zoom = await root.evaluate((el) => el.getBoundingClientRect().width / parseFloat(el.style.width));
    await drag(root.locator(".resize"), 40 * zoom, 40 * zoom);
    assert.deepEqual(await size(), [304, 184], "a small pull springs back");
    const clicks = await page.evaluate(() => window.buzz || 0);
    await drag(root.locator(".resize"), 130 * zoom, 150 * zoom);
    assert.deepEqual(await size(), [480, 440], "past halfway it snaps to chat size");
    await chat.waitFor();
    assert.equal(await page.evaluate(() => window.buzz), clicks + 1);
    await drag(root.locator(".resize"), -130 * zoom, -150 * zoom);
    assert.deepEqual(await size(), [304, 184]);
    await chat.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.buzz), clicks + 2);
    await page.waitForTimeout(350); // let the snap settle before grabbing the corner again
    await drag(root.locator(".resize"), 260, 330);
    await chat.waitFor();
    assert.deepEqual(await page.evaluate(() => window.chatRef), { environmentId: "A", threadId: "0" });
    assert.equal(await chat.locator("p").isVisible(), true);
    // Showing the chat reads nothing. Scrolling in it counts as using it,
    // and a few seconds after the last input it stops counting.
    assert.deepEqual(await page.evaluate(() => window.engaged || []), [], "not read just for showing");
    const chatBox = await chat.boundingBox();
    await page.mouse.move(chatBox.x + chatBox.width / 2, chatBox.y + 20);
    await page.mouse.wheel(0, 40);
    await page.waitForFunction(() => window.engaged?.at(-1) === true);
    await page.mouse.move(5, 5);
    await page.waitForFunction(() => window.engaged?.at(-1) === false, null, { timeout: 8000 });
    assert.equal(await root.locator(":scope > p").isVisible(), false);
    // T3's own layers (here a z-index 50 composer) stay under the board.
    await page.evaluate(() => (document.querySelector("[data-slot=sidebar-inset]").style.zIndex = "50"));
    // Inert content is skipped by hit testing, so look with it lifted.
    assert.equal(await page.evaluate(() => {
      const app = document.getElementById("root");
      app.inert = false;
      const top = document.elementFromPoint(innerWidth - 20, innerHeight - 20);
      app.inert = true;
      return !!top?.closest("#t3-fleet");
    }), true);
    await chat.getByText("Quote").click();
    // A chat button that T3 replaces while handling the click is still the
    // chat's: no panel opens and the board keeps working.
    await chat.getByText("Show more").click();
    await chat.getByText("Show less").waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator(".tile.pop").count(), 0, "no panel opened");
    assert.equal(await page.locator(".empty").isVisible(), false);
    const composer = chat.locator("textarea");
    await composer.click();
    await page.keyboard.type("f");
    await page.keyboard.press("Escape");
    await page.evaluate(() => notify.forEach((f) => f()));
    await page.waitForTimeout(150);
    assert.equal(await composer.inputValue(), "Quoted f");
    await page.keyboard.type("d");
    assert.equal(await composer.inputValue(),"Quoted fd");
    await page.mouse.click(15,480);
    // Simulate the T3 editor reclaiming focus after the user left chat.
    await composer.focus();
    await page.keyboard.press("d");
    await page.locator(".ink-tools").waitFor();
    assert.equal(await composer.inputValue(),"Quoted fd");
    await page.locator(".ink-tools [data-cmd=done]").click();
    assert.equal(await page.locator(".peek-frame").isVisible(), false);
    assert.equal(await chat.evaluate((el) => el.dispatchEvent(new WheelEvent("wheel", {
      bubbles: true, cancelable: true, deltaY: 100,
    }))), true);
    await drag(root.locator(".resize"), -260, -330);
    await chat.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.chatRef), null);
    assert.equal(await page.locator("#t3-fleet:modal").count(), 1);
    await root.getByLabel("Attach note").click();
    await page.getByLabel("Note text").fill("remember this");
    await page.getByText("＋ Checklist").click();
    await page.getByLabel("Task", { exact: true }).fill("Do this");
    await page.getByLabel("Done", { exact: true }).check();
    await page.locator("input[type=file]").setInputFiles({
      name: "image.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    });
    await page.getByAltText("Attached screenshot").waitFor();
    await snap("sticky");
    await page.getByLabel("Close panel").click();
    await root.getByLabel("Open note").waitFor();
    await page.reload();
    await page.getByLabel("Fleet", { exact: true }).click();
    await root.getByLabel("Open note").click();
    await page.getByLabel("Note text").waitFor();
    assert.equal(
      await page.getByLabel("Note text").inputValue(),
      "remember this",
    );
    assert.equal(
      await page.getByLabel("Done", { exact: true }).isChecked(),
      true,
    );
    assert.equal(await page.getByAltText("Attached screenshot").count(), 1);
    assert.deepEqual(await size(), [304, 184], "the card keeps its snapped size");
    await page.getByLabel("Pin to canvas", { exact: true }).last().click();
    await page.reload();
    await page.getByLabel("Fleet", { exact: true }).click();
    const pinnedNote = page.locator(".board .tile.note");
    assert.equal(
      await pinnedNote.getByLabel("Note text").inputValue(),
      "remember this",
    );
    await root.getByLabel("Show note").waitFor();
    await pinnedNote.getByLabel("Unpin note").click();
    assert.equal(await pinnedNote.count(), 0);
    await root.getByLabel("Open note").click();
    assert.equal(
      await page.locator(".pop").getByLabel("Note text").inputValue(),
      "remember this",
    );
    await page.keyboard.press("Escape");
    console.log(
      "usage, session opt-in, Git, loopback frame, project collapse, drag, resize and persistent note passed",
    );
    await page.getByLabel("Fit graph (F)").click();
    await page.evaluate(() => {
      rows[3].hasPendingApprovals = true;
      notify.forEach((f) => f());
    });
    // The shelf lists open threads hidden from the canvas.
    const chip = page.locator(".shelf .chip", { hasText: "Write release notes" });
    await chip.waitFor();
    // Only T3's open threads: settled and snoozed ones stay off the shelf.
    assert.deepEqual(await page.locator(".shelf .chip span").allTextContents(), ["Write release notes"]);
    // Resting on a chip previews the thread.
    await chip.hover();
    const preview = page.locator(".chip-preview");
    await preview.getByText(/Update 3:/).waitFor();
    assert.match(await preview.textContent(), /Write release notes/);
    // It grows upward: fully inside the window and clear of the shelf.
    const pv = await preview.boundingBox(),
      cv = await chip.boundingBox();
    assert.ok(pv.y >= 0 && pv.y + pv.height <= cv.y - 4, "preview sits above the shelf, inside the window");
    assert.equal(await chip.getAttribute("title"), null);
    await snap("chip-preview");
    // Moving onto the preview keeps it open, and it scrolls on its own.
    await page.mouse.move(cv.x + cv.width / 2, cv.y - 6, { steps: 4 });
    await page.mouse.move(pv.x + pv.width / 2, pv.y + pv.height / 2, { steps: 6 });
    await page.waitForTimeout(400);
    assert.equal(await preview.count(), 1);
    const msgs = preview.locator(".pv-msgs");
    assert.ok(await msgs.evaluate((m) => m.scrollTop > 0), "newest message in view");
    await page.mouse.wheel(0, -300);
    await msgs.evaluate((m) => new Promise((done) => { const t = Date.now(); (function check() { if (m.scrollTop === 0 || Date.now() - t > 2000) done(); else requestAnimationFrame(check); })(); }));
    assert.ok(await msgs.evaluate((m) => m.scrollTop === 0), "scrolls back to older messages");
    // Leaving both closes it.
    await page.mouse.move(640, 300);
    await preview.waitFor({ state: "detached" });
    await page.locator(".shelf-toggle").click();
    assert.equal(await chip.count(), 0);
    assert.equal(await page.locator(".shelf-toggle span").textContent(), "1 hidden");
    await page.locator(".shelf-toggle").click();
    await chip.waitFor();
    // Click: quick view of T3's own thread view, Fleet stays open behind it.
    // Chrome may report a removed inline style as "". Both mean no style.
    const rootStyle = () =>
      page.evaluate(() => document.getElementById("root").getAttribute("style") || "");
    const originalStyle = await rootStyle();
    await chip.click();
    const frame = page.locator(".peek-frame");
    await frame.getByText("Write release notes").waitFor();
    assert.deepEqual(await page.evaluate(() => window.destination), {
      environmentId: "A",
      threadId: "6",
    });
    await page.waitForFunction(() => /scale/.test(document.getElementById("root").style.transform));
    // It grows in, rather than popping up at full size.
    assert.ok(await page.evaluate(() => document.getElementById("root").getAnimations().length > 0));
    await page.waitForFunction(() => document.getElementById("root").getAnimations().length === 0);
    assert.equal(await page.evaluate(() => document.querySelector("#t3-fleet").matches(":modal")), false);
    await page.getByLabel("Composer").fill("Quick reply"); // usable through the window
    assert.equal(await page.getByLabel("Composer").inputValue(), "Quick reply");
    await snap("quick-view");
    await page.mouse.click(20, 500); // click outside
    await frame.waitFor({ state: "hidden" }); // after shrinking back into its chip
    assert.equal(await rootStyle(), originalStyle);
    assert.equal(await page.evaluate(() => navs.at(-1).href), "/start");
    assert.equal(await page.evaluate(() => document.querySelector("#t3-fleet").matches(":modal")), true);
    assert.equal(await page.locator(".node").count() > 0, true);
    // Drag from the shelf onto the canvas to place the thread there.
    const cb = await chip.boundingBox();
    await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await page.mouse.down();
    await page.mouse.move(640, 420, { steps: 12 });
    await page.mouse.up();
    const placed = page.locator(".node", { hasText: "Write release notes" });
    await placed.waitFor();
    assert.equal(await chip.count(), 0);
    const pb = await placed.boundingBox();
    assert.ok(Math.abs(pb.x + pb.width / 2 - 640) < 30 && Math.abs(pb.y - 420) < 60);
    await snap("shelf");

    // Right-click empty canvas ▸ New session ▸ machine ▸ project opens T3's
    // draft in the quick view. The thread lands where the menu was opened.
    const emptySpot = () =>
      page.evaluate(() => {
        const d = document.querySelector("#t3-fleet");
        for (let y = 200; y < 760; y += 40)
          for (let x = 120; x < 1100; x += 40) {
            const hit = document.elementFromPoint(x, y);
            if (hit === d || hit?.matches(".board,.wires")) {
              // Room for a whole card around the point.
              const clear = [[-160, -40], [160, -40], [-160, 160], [160, 160]].every(
                ([dx, dy]) => {
                  const h = document.elementFromPoint(x + dx, y + dy);
                  return h === d || h?.matches(".board,.wires");
                },
              );
              if (clear) return { x, y };
            }
          }
        return null;
      });
    const spot = await emptySpot();
    assert.ok(spot, "found empty canvas");
    const viewBefore = await page.evaluate(() => document.querySelector(".board").style.transform);
    await page.mouse.click(spot.x, spot.y, { button: "right" });
    await page.getByRole("menuitem", { name: "New session" }).hover();
    const hostsMenu = page.locator(".ctx.sub").first();
    await hostsMenu.getByRole("menuitem", { name: "MacBook Pro" }).hover();
    const projectMenu = page.locator(".ctx.sub").nth(1);
    assert.deepEqual(await projectMenu.locator("button span").allTextContents(), ["T3 Code", "Scratch"]);
    await projectMenu.getByRole("menuitem", { name: "T3 Code" }).click();
    await frame.getByText("New session").waitFor();
    assert.deepEqual(await page.evaluate(() => window.started), { environmentId: "A", projectId: 0 });
    assert.equal(await page.evaluate(() => window.startOptions.replace), true);
    await page.mouse.click(20, 500); // click outside
    await frame.waitFor({ state: "hidden" });
    await page.evaluate(() => {
      rows.push({id:'new1',title:'Fresh session',source:{},environmentId:'A',projectId:0,modelSelection:{model:'m'},updatedAt:new Date().toISOString(),latestRun:{status:'running'},lineage:{}});
      notify.forEach((f) => f());
    });
    const fresh = page.locator(".node", { hasText: "Fresh session" });
    await fresh.waitFor();
    const fb = await fresh.boundingBox();
    assert.ok(Math.abs(fb.x + fb.width / 2 - spot.x) < 30 && Math.abs(fb.y - spot.y) < 60, "new session sits where the menu opened");
    assert.equal(await page.evaluate(() => document.querySelector(".board").style.transform), viewBefore, "the view never moves");
    // Scratch on another machine opens that machine's scratch project.
    await page.mouse.click(spot.x, spot.y + 250, { button: "right" });
    await page.getByRole("menuitem", { name: "New session" }).hover();
    await hostsMenu.getByRole("menuitem", { name: "Build server" }).hover();
    await page.locator(".ctx.sub").nth(1).getByRole("menuitem", { name: "Scratch" }).click();
    await frame.getByText("New session").waitFor();
    assert.deepEqual(await page.evaluate(() => window.started), { environmentId: "B", projectId: "scratch-B" });
    await page.mouse.click(20, 500);
    await frame.waitFor({ state: "hidden" });
    // ⌘N opens a new session from anywhere on the board, in the project of
    // the thread worked on last.
    await page.evaluate(() => (window.started = null));
    await page.keyboard.press("Meta+n");
    await frame.getByText("New session").waitFor();
    const quick = await page.evaluate(() => window.started);
    assert.ok(quick?.environmentId && quick.projectId != null, "⌘N started a draft: " + JSON.stringify(quick));
    await page.mouse.click(20, 500);
    await frame.waitFor({ state: "hidden" });
    // A thread that finished since it was last read stays with a bell. Once
    // it's read it animates off the board.
    await page.evaluate(() => {
      const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
      for (const [id, title] of [["news", "Fresh news"], ["news2", "More news"]])
        rows.push({id,title,idle:true,source:{},environmentId:'A',projectId:0,modelSelection:{model:'m'},updatedAt:ago(1),lastVisitedAt:ago(10),latestRun:{status:'completed',completedAt:ago(1)},lineage:{}});
      notify.forEach((f) => f());
    });
    const news = page.locator(".node", { hasText: "Fresh news" });
    await news.locator(".notice").waitFor();
    assert.equal(await news.getAttribute("data-state"), "Done");
    // The summary counts threads with news; clicking it flies there and pings them.
    const newsButton = page.locator('.summary [data-action="news"]');
    await page.waitForFunction(() => /\b2 new\b/.test(document.querySelector(".summary .news")?.textContent || ""));
    await newsButton.click();
    await page.locator(".board .radar").first().waitFor({ state: "attached" });
    assert.ok(await page.locator(".board .radar").count() >= 2, "each new thread gets a ping");
    await page.waitForTimeout(560);
    for (const title of ["Fresh news", "More news"]) {
      const r = await page.locator(".node", { hasText: title }).boundingBox();
      const vp = page.viewportSize();
      assert.ok(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= vp.width && r.y + r.height <= vp.height, `${title} is in view`);
    }
    await snap("news-radar");
    await page.locator(".board .radar").first().waitFor({ state: "detached", timeout: 4000 });
    await page.getByLabel("Fit graph (F)").click();
    await snap("notice");
    await news.locator("strong").evaluate((e) => e.click()); // may sit under the footer
    await page.waitForFunction(() => window.destination?.threadId === "news");
    await frame.waitFor();
    // T3 records the visit while the quick view is open. The card waits.
    await page.evaluate(() => {
      rows.find((r) => r.id === "news").lastVisitedAt = new Date().toISOString();
      notify.forEach((f) => f());
    });
    await page.waitForTimeout(300);
    assert.equal(await news.count(), 1, "the card stays behind the quick view");
    await page.mouse.click(20, 500);
    await frame.waitFor({ state: "hidden" });
    // Read, it stays on the canvas while it's open, just no longer lit up.
    await page.waitForFunction(() => ![...document.querySelectorAll(".node.unread")].some((n) => n.textContent.includes("Fresh news")));
    assert.equal(await news.count(), 1);
    // Settle: a check, then the card leaves and T3 settles the thread.
    await news.locator('[data-action="settle"]').evaluate((e) => e.click());
    await news.locator(".settled-mark").waitFor();
    await news.waitFor({ state: "detached" });
    assert.deepEqual(await page.evaluate(() => calls.filter((c) => c[0] === "settle").map((c) => c[1])), [{ environmentId: "A", input: { threadId: "news" } }]);
    // The bell itself dismisses without opening the thread.
    const more = page.locator(".node", { hasText: "More news" });
    await more.locator(".notice").evaluate((e) => e.click());
    await page.waitForFunction(() => ![...document.querySelectorAll(".node.unread")].some((n) => n.textContent.includes("More news")));
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("fleet.canvas.v1")).seen[JSON.stringify(["A", "news2"])] > 0));
    // Project view: right-click a project's frame to start a session in it.
    await page.getByTitle("Group by project").click();
    const projectFrame = page.locator(".frame", { hasText: "T3 Code" });
    // A project's name opens its explorer: where it lives, what's
    // uncommitted there and which sessions work in it. Nothing to commit here.
    await projectFrame.locator(".bar strong").click();
    const explorer = page.locator(".explorer");
    await explorer.locator(".explorer-title", { hasText: "T3 Code" }).waitFor();
    const place = explorer.locator(".ex-place").first();
    await place.getByText("1 uncommitted file").waitFor();
    assert.match(await place.locator(".ex-head small").textContent(), /MacBook Pro · Project folder · main/);
    assert.ok((await place.locator(".ex-session").count()) >= 2, "the sessions working in that folder");
    assert.equal(await explorer.getByRole("button", { name: /commit|push/i }).count(), 0);
    await place.locator("summary").click();
    await place.getByText("src/board.ts").waitFor();
    await snap("explorer");
    await page.keyboard.press("Escape");
    await explorer.waitFor({ state: "hidden" });
    // So does the project name on a card.
    await page.locator(".node", { hasText: "Improve the card layout" }).locator(".foot span").click();
    await explorer.locator(".explorer-title", { hasText: "T3 Code" }).waitFor();
    assert.equal(await page.locator(".peek-frame").isVisible(), false, "not the quick view");
    await page.getByLabel("Close project explorer").click();
    await explorer.waitFor({ state: "hidden" });
    await projectFrame.locator(".bar strong").click({ button: "right" });
    const inProject = page.getByRole("menuitem", { name: "New session in T3 Code" });
    assert.equal(await page.locator(".ctx:not(.sub) button span").first().textContent(), "New session in T3 Code");
    await inProject.click();
    await frame.getByText("New session").waitFor();
    assert.deepEqual(await page.evaluate(() => window.started), { environmentId: "A", projectId: 0 });
    await page.mouse.click(20, 500);
    await frame.waitFor({ state: "hidden" });
    // A terminal added from a project's frame opens in its folder, sits in
    // the frame and moves with it.
    await projectFrame.locator(".bar strong").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Terminal in T3 Code" }).click();
    const frameShell = page.locator(".board .tile.shell");
    await frameShell.getByText("fleet$").waitFor();
    assert.equal(await page.evaluate(() => attached.at(-1).cwd), "/example");
    const inFrame = async () => {
      const [t, f] = [await frameShell.boundingBox(), await projectFrame.boundingBox()];
      return t.x >= f.x && t.y >= f.y && t.x + t.width <= f.x + f.width + 1 && t.y + t.height <= f.y + f.height + 1;
    };
    assert.ok(await inFrame(), "terminal sits inside the frame");
    const shellBefore = await frameShell.boundingBox();
    const frameHome = await projectFrame.boundingBox();
    {
      const bar = await projectFrame.locator(".bar strong").boundingBox();
      await page.mouse.move(bar.x + 5, bar.y + 5);
      await page.mouse.down();
      await page.mouse.move(bar.x + 65, bar.y + 45, { steps: 8 });
      await page.mouse.up();
    }
    const shellAfter = await frameShell.boundingBox();
    assert.ok(Math.abs(shellAfter.x - shellBefore.x - 60) < 2 && Math.abs(shellAfter.y - shellBefore.y - 40) < 2, "moves with its frame");
    assert.ok(await inFrame());
    await projectFrame.getByLabel("Collapse project").click();
    assert.equal(await frameShell.count(), 0, "folds away with the frame");
    await page.getByLabel("Expand project").click();
    await frameShell.getByText("fleet$").waitFor();
    // A moved project can go back to its automatic spot.
    await projectFrame.locator(".bar strong").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Reset position" }).click();
    await page.waitForFunction(
      ([x, y]) => {
        const b = [...document.querySelectorAll(".frame")].find((f) => f.textContent.includes("T3 Code"))?.getBoundingClientRect();
        return b && Math.abs(b.x - x) < 1 && Math.abs(b.y - y) < 1;
      },
      [frameHome.x, frameHome.y],
    );
    assert.ok(await inFrame(), "its objects come along");
    await projectFrame.locator(".bar strong").click({ button: "right" });
    assert.equal(await page.getByRole("menuitem", { name: "Reset position" }).count(), 0, "back to automatic");
    await page.keyboard.press("Escape");
    page.once("dialog", (d) => d.accept());
    await frameShell.getByLabel("End terminal").click();
    await frameShell.waitFor({ state: "detached" });
    // Dropping a thread from the shelf in project view never moves the view.
    await page.evaluate(() => {
      rows.push({id:'9',title:'Shelf to frame',source:{},environmentId:'B',projectId:'r3',modelSelection:{model:'m'},updatedAt:new Date().toISOString(),latestRun:{status:'completed'},lineage:{}});
      notify.forEach((f) => f());
    });
    // Every open thread lands on the canvas. Right-click Settle to hide it.
    const toShelf = page.locator(".node", { hasText: "Shelf to frame" });
    await toShelf.waitFor();
    await toShelf.locator('[data-action="settle"]').evaluate((b) => {
      const r = b.getBoundingClientRect();
      b.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.x + 4, clientY: r.y + 4 }));
    });
    await page.getByRole("menuitem", { name: /Hide from canvas/ }).click();
    const shelfChip = page.locator(".shelf .chip", { hasText: "Shelf to frame" });
    await shelfChip.waitFor();
    await toShelf.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("fleet.canvas.v1")).hidden[JSON.stringify(["B", "9"])]), true);
    const projectView = await page.evaluate(() => document.querySelector(".board").style.transform);
    const framesBefore = await page.evaluate(() =>
      [...document.querySelectorAll(".frame")].map((f) => f.style.transform),
    );
    const drop = await emptySpot();
    const sb = await shelfChip.boundingBox();
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(drop.x, drop.y, { steps: 12 });
    await page.mouse.up();
    const dropped = page.locator(".node", { hasText: "Shelf to frame" });
    await dropped.waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.querySelector(".board").style.transform), projectView);
    const db = await dropped.boundingBox();
    assert.ok(Math.abs(db.x + db.width / 2 - drop.x) < 30 && Math.abs(db.y - drop.y) < 60, "lands at the drop point in a new frame");
    assert.deepEqual(
      (await page.evaluate(() => [...document.querySelectorAll(".frame")].map((f) => f.style.transform))).slice(0, framesBefore.length),
      framesBefore,
      "other frames stay put",
    );
    await page.locator(".frame", { hasText: "Repo 4" }).waitFor();
    await page.getByTitle("Group by project").click();
    // Right-click a moved card: it can go back to its automatic spot.
    {
      const moved = page.locator(".node", { hasText: "Update customer pages" });
      await moved.waitFor();
      const home = await moved.boundingBox();
      await moved.locator("strong").click({ button: "right" });
      assert.equal(await page.getByRole("menuitem", { name: /^Reset position/ }).count(), 0, "nothing to reset yet");
      await page.keyboard.press("Escape");
      const meta = await moved.locator(".meta").boundingBox();
      await page.mouse.move(meta.x + 20, meta.y + 5);
      await page.mouse.down();
      await page.mouse.move(meta.x + 140, meta.y + 125, { steps: 8 });
      await page.mouse.up();
      assert.notDeepEqual(await moved.boundingBox(), home);
      await moved.locator("strong").click({ button: "right" });
      await page.getByRole("menuitem", { name: "Reset position", exact: false }).click();
      await page.waitForFunction(
        ([x, y]) => {
          const el = [...document.querySelectorAll(".node")].find((n) => n.textContent.includes("Update customer pages"));
          const b = el?.getBoundingClientRect();
          return b && Math.abs(b.x - x) < 1 && Math.abs(b.y - y) < 1;
        },
        [home.x, home.y],
      );
      await moved.locator("strong").click({ button: "right" });
      assert.equal(await page.getByRole("menuitem", { name: /^Reset position/ }).count(), 0, "back to automatic");
      await page.keyboard.press("Escape");
    }
    console.log("live drag, new session and project drop passed");

    // Right-click a machine: sessions and terminals start on that machine.
    const mac = page.locator(".hub", { hasText: "MacBook Pro" });
    await mac.locator("strong").click({ button: "right" });
    await page.getByRole("menuitem", { name: "New session on MacBook Pro" }).hover();
    assert.deepEqual(await page.locator(".ctx.sub").first().locator("button span").allTextContents(), ["T3 Code", "Scratch"]);
    await page.getByRole("menuitem", { name: "Terminal on MacBook Pro" }).hover();
    assert.deepEqual(await page.locator(".ctx.sub").first().locator("button span").allTextContents(), ["T3 Code", "System root"]);
    await page.getByRole("menuitem", { name: "Clean up this machine…" }).click();
    await page.locator(".machine-title", { hasText: "MacBook Pro" }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cleaner-start")), true);
    await page.getByLabel("Close machines").click();
    // Drag a machine: its threads come along, other machines stay.
    const build = page.locator(".hub", { hasText: "Build server" });
    const card = page.locator(".node", { hasText: "Improve the card layout" });
    const [hubAt, cardAt, buildAt] = [await mac.boundingBox(), await card.boundingBox(), await build.boundingBox()];
    await page.mouse.move(hubAt.x + 60, hubAt.y + 20);
    await page.mouse.down();
    await page.mouse.move(hubAt.x + 60 - 120, hubAt.y + 20 + 70, { steps: 8 });
    await page.mouse.up();
    const [hubTo, cardTo, buildTo] = [await mac.boundingBox(), await card.boundingBox(), await build.boundingBox()];
    for (const [a, b] of [[hubAt, hubTo], [cardAt, cardTo]]) {
      assert.ok(Math.abs(b.x - a.x + 120) < 3 && Math.abs(b.y - a.y - 70) < 3, "moves with the pointer");
    }
    assert.deepEqual(buildTo, buildAt, "the other machine stays");
    assert.equal(await page.locator(".machines").isVisible(), false, "a drag isn't a click");
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem("fleet.canvas.v1")).hubs.A));
    // A click opens it.
    await mac.locator("strong").click();
    await page.locator(".machine-title", { hasText: "MacBook Pro" }).waitFor();
    await page.getByLabel("Close machines").click();
    // Arrange board: everything placed by hand goes back to the automatic
    // layout, and Undo puts it back.
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("fleet.canvas.v1")));
    assert.ok((await saved()).hubs.A);
    await page.evaluate(() => {
      const board = document.querySelector(".board");
      board.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 60, clientY: 860 }));
    });
    await page.getByRole("menuitem", { name: /Arrange board/ }).click();
    const toast = page.locator("#t3-fleet > .notice");
    await toast.getByText("Board arranged.").waitFor();
    assert.deepEqual((await saved()).hubs, {});
    assert.deepEqual((await saved()).positions, {});
    const arranged = await mac.boundingBox(), arrangedCard = await card.boundingBox();
    assert.ok(
      arrangedCard.y > arranged.y + arranged.height &&
        arrangedCard.x < arranged.x + arranged.width &&
        arrangedCard.x + arrangedCard.width > arranged.x,
      "the machine's threads sit under it again",
    );
    await toast.getByRole("button", { name: "Undo" }).click();
    await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("fleet.canvas.v1")).hubs.A);

    // A newer release: one click runs the install command on this Mac.
    const update = page.locator("header .update");
    await update.getByText("Update to v1.2.0").click();
    await page.waitForFunction(() => calls.some((c) => c[0] === "write" && c[1].input.terminalId.startsWith("fleet-update")));
    const sent = await page.evaluate(() => calls.find((c) => c[0] === "write" && c[1].input.terminalId.startsWith("fleet-update"))[1]);
    assert.equal(sent.environmentId, "A", "runs on the machine that is this Mac");
    assert.match(sent.input.data, /releases\/latest\/download\/install\.sh \| sh; echo FLEET_""DONE=\$\?/);
    await page.evaluate(() => {
      updateOut.value.output.chunks.push({ startOffset: 0, data: "==> Building Fleet into T3 Code's frontend folder\r\n" });
      notify.forEach((f) => f());
    });
    await update.getByText("Building Fleet…").waitFor();
    assert.equal(await update.isDisabled(), true);
    await page.evaluate(() => {
      updateOut.value.output.chunks.push({ startOffset: 99, data: "FLEET_DONE=0\r\n" });
      notify.forEach((f) => f());
    });
    await update.getByText("Updated · Reload").waitFor();
    await page.waitForFunction(() => calls.some((c) => c[0] === "close" && c[1].input.terminalId.startsWith("fleet-update")));

    await page.locator(".summary button").click();
    await page.locator(".requests").getByText("Index local workspaces").click();
    assert.deepEqual(await page.evaluate(() => window.destination), {
      environmentId: "B",
      threadId: "3",
    });
    await frame.waitFor();
    // Open makes it the main view and leaves Fleet.
    await frame.getByTitle("Open in T3 Code").click();
    await page.waitForFunction(() => !document.querySelector("dialog[open]")); // after expanding
    assert.equal(await rootStyle(), originalStyle);
    await page.waitForFunction(() => window.notify.size === 0);
    console.log(
      "graph + live update + search + parent + zoom + navigation + cleanup passed",
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
