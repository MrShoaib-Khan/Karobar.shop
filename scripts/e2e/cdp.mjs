/**
 * Minimal Chrome DevTools Protocol driver (no dependencies): launches headless Chrome, opens a
 * page and offers goto / click / type / eval / screenshot. Used by the UI scripts in this folder.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchBrowser() {
  const profile = mkdtempSync(path.join(tmpdir(), "karobar-cdp-"));
  const chrome = spawn(
    process.env.CHROME_PATH || "/usr/bin/google-chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
    { stdio: ["ignore", "ignore", "pipe"] }
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const t = setTimeout(() => reject(new Error("Chrome did not start")), 30_000);
    chrome.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(t);
        resolve(m[1]);
      }
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} ${msg.error.data ?? ""}`));
      else resolve(msg.result);
    } else for (const l of listeners) l(msg);
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const msgId = ++id;
      pending.set(msgId, { resolve, reject });
      ws.send(JSON.stringify({ id: msgId, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  return {
    send,
    listeners,
    async newPage({ width = 390, height = 844 } = {}) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      const page = new Page(send, listeners, sessionId);
      await page.init(width, height);
      return page;
    },
    async close() {
      try {
        await send("Browser.close");
      } catch {
        /* already gone */
      }
      ws.close();
      chrome.kill("SIGKILL");
      await sleep(300);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

export class Page {
  constructor(send, listeners, sessionId) {
    this._send = send;
    this.sessionId = sessionId;
    this.errors = [];
    this.console = [];
    this.inflight = 0;
    listeners.add((msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === "Runtime.exceptionThrown") this.errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
      if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "warning"))
        this.console.push(`${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`.slice(0, 400));
      if (msg.method === "Network.requestWillBeSent") this.inflight++;
      if (msg.method === "Network.loadingFinished" || msg.method === "Network.loadingFailed") this.inflight = Math.max(0, this.inflight - 1);
      if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400 && !/_next\/webpack-hmr/.test(msg.params.response.url))
        this.console.push(`http ${msg.params.response.status}: ${msg.params.response.url}`);
    });
  }

  send(method, params) {
    return this._send(method, params, this.sessionId);
  }

  async init(width, height) {
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Network.enable");
    // A tab opened over CDP counts as hidden: timers and animation frames get throttled.
    await this.send("Page.bringToFront");
    await this.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await this.setViewport(width, height);
  }

  async setViewport(width, height) {
    this.width = width;
    this.height = height;
    const mobile = width < 768;
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await this.send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(`eval failed: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`);
    return res.result.value;
  }

  async waitFor(expression, { timeout = 15_000, label } = {}) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        if (await this.eval(expression)) return true;
      } catch {
        /* page navigating */
      }
      await sleep(150);
    }
    throw new Error(`Timed out waiting for ${label ?? expression}`);
  }

  /** Waits until no requests are in flight for `quiet` ms and no skeletons are showing. */
  async settle({ quiet = 500, timeout = 20_000 } = {}) {
    const end = Date.now() + timeout;
    let calmSince = Date.now();
    while (Date.now() < end) {
      const busy = this.inflight > 0 || (await this.eval("document.readyState !== 'complete' || [...document.querySelectorAll('.animate-pulse, [aria-busy=true]')].some(e => e.getBoundingClientRect().width > 24)").catch(() => true));
      if (busy) calmSince = Date.now();
      else if (Date.now() - calmSince >= quiet) return;
      await sleep(100);
    }
  }

  async goto(url, { settle = true } = {}) {
    this.inflight = 0;
    await this.send("Page.navigate", { url });
    await sleep(300);
    await this.waitFor("document.readyState === 'complete'", { timeout: 60_000, label: `load ${url}` });
    if (settle) await this.settle();
  }

  /** Signs in through the real login API (works on dev and production servers). */
  async login(base, emailOrPhone, password = "Demo1234", next = "/dashboard") {
    await this.goto(`${base}/auth/login`, { settle: false });
    const status = await this.eval(`fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ emailOrPhone: ${JSON.stringify(emailOrPhone)}, password: ${JSON.stringify(password)} }) }).then(r => r.status)`);
    if (status !== 200) throw new Error(`login failed: ${status}`);
    await this.goto(base + next);
  }

  url() {
    return this.eval("location.pathname + location.search");
  }

  /** Clicks the first visible element matching a CSS selector, or (with `text`) a button/link/label containing the text. */
  async click(selectorOrText, { text = false, within = "document", exact = false } = {}) {
    const finder = text
      ? `(() => { const t = ${JSON.stringify(selectorOrText)}.toLowerCase(); const root = ${within === "document" ? "document" : `document.querySelector(${JSON.stringify(within)})`};
          const els = [...root.querySelectorAll('button, a, [role=button], [role=tab], [role=menuitem], [role=option], label, summary')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth; });
          const norm = (e) => (e.innerText || e.getAttribute('aria-label') || '').trim().toLowerCase().replace(/\\s+/g, ' ');
          return ${exact ? "els.find(e => norm(e) === t)" : "els.find(e => norm(e) === t) || els.find(e => norm(e).includes(t))"}; })()`
      : `(() => [...document.querySelectorAll(${JSON.stringify(selectorOrText)})].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth; }))()`;
    await this.waitFor(`!!${finder}`, { label: `click target ${selectorOrText}` });
    const box = await this.eval(`(() => { const e = ${finder}; e.scrollIntoView({block: 'center', inline: 'center'}); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await sleep(80);
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
    await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
    await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
    await sleep(250);
  }

  /** Focuses an input (CSS selector, or its label text with `label: true`), clears it and types. */
  async type(target, value, { label = false, clear = true } = {}) {
    const finder = label
      ? `(() => { const t = ${JSON.stringify(target)}.toLowerCase(); const l = [...document.querySelectorAll('label')].find(l => { const r = l.getBoundingClientRect(); return r.width > 0 && l.innerText.trim().toLowerCase().replace(/\\s*\\*$/, '').startsWith(t); }); if (!l) return null; return l.control || document.getElementById(l.htmlFor) || l.parentElement.querySelector('input, textarea, select'); })()`
      : `(() => [...document.querySelectorAll(${JSON.stringify(target)})].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth; }))()`;
    await this.waitFor(`!!${finder}`, { label: `input ${target}` });
    await this.eval(`(() => { const e = ${finder}; e.scrollIntoView({block: 'center'}); e.focus(); ${clear ? "e.select && e.select();" : ""} })()`);
    if (clear) {
      await this.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
      await this.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    }
    if (value) await this.send("Input.insertText", { text: String(value) });
    await sleep(100);
  }

  /** Picks an option of a native <select> found by its label. */
  async select(labelText, value) {
    await this.eval(`(() => { const t = ${JSON.stringify(labelText)}.toLowerCase(); const l = [...document.querySelectorAll('label')].find(l => l.innerText.trim().toLowerCase().startsWith(t)); const s = l.control || l.parentElement.querySelector('select');
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(150);
  }

  async upload(selector, files) {
    const { root } = await this.send("DOM.getDocument", { depth: -1, pierce: true });
    const { nodeId } = await this.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    await this.send("DOM.setFileInputFiles", { nodeId, files });
    await sleep(300);
  }

  async press(key) {
    const codes = { Enter: 13, Escape: 27, Tab: 9 };
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: codes[key] ?? 0 });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: codes[key] ?? 0 });
    await sleep(150);
  }

  text() {
    return this.eval("document.body.innerText");
  }

  /** Full-page screenshots stop at `maxHeight` px so they stay readable. */
  async screenshot(file, { fullPage = true, maxHeight = 2600 } = {}) {
    if (!fullPage) {
      const { data } = await this.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(file, Buffer.from(data, "base64"));
      return file;
    }
    // Grow the viewport to the content height, capture, then restore (fixed headers stay on top).
    const h = Math.min(await this.eval("Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)"), maxHeight);
    const mobile = this.width < 768;
    if (h > this.height) {
      await this.send("Emulation.setDeviceMetricsOverride", { width: this.width, height: h, deviceScaleFactor: 1, mobile });
      await sleep(400);
    }
    const { data } = await this.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(file, Buffer.from(data, "base64"));
    if (h > this.height) await this.send("Emulation.setDeviceMetricsOverride", { width: this.width, height: this.height, deviceScaleFactor: 1, mobile });
    return file;
  }

  /** Layout problems on the current screen: sideways scroll, elements past the right edge, tiny tap targets. */
  layoutIssues() {
    return this.eval(`(() => {
      const out = [];
      const vw = window.innerWidth;
      if (document.documentElement.scrollWidth > vw + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + vw);
      const inScroller = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowX) && p !== document.body && p !== document.documentElement) return true; } return false; };
      const seen = new Set();
      for (const e of document.querySelectorAll('body *')) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const s = getComputedStyle(e);
        if (s.visibility === 'hidden' || s.position === 'fixed' && r.right <= 0) continue;
        if (r.right > vw + 1 && !inScroller(e) && !seen.has(e.parentElement)) { seen.add(e); out.push('past right edge: <' + e.tagName.toLowerCase() + ' class="' + (e.className?.baseVal ?? e.className).toString().slice(0, 60) + '"> ' + (e.innerText||'').trim().slice(0, 40) + ' right=' + Math.round(r.right)); }
        if (vw < 768 && e.matches('button, a[href], [role=button], input:not([type=checkbox]):not([type=radio]):not([type=file]), select') && !e.closest('[aria-hidden=true]')) {
          if ((r.height < 36 || r.width < 32) && !e.matches('.sr-only')) out.push('small tap target ' + Math.round(r.width) + 'x' + Math.round(r.height) + ': ' + ((e.innerText || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 40)));
        }
        if (e.children.length === 0 && (e.innerText||'').trim() && s.overflow === 'hidden' && s.textOverflow !== 'ellipsis' && s.webkitLineClamp === 'none' && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0) out.push('clipped text: ' + e.innerText.trim().slice(0, 50));
      }
      return [...new Set(out)].slice(0, 25);
    })()`);
  }
}
