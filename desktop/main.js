// Sentinel Desktop – die Sentinel-App als Coworker am Windows-PC.
// Großes Fenster zum Reden und Arbeiten; sobald man in einem anderen Programm arbeitet,
// wird Sentinel klein und sitzt rechts oben im Eck (immer im Vordergrund).
const { app, BrowserWindow, WebContentsView, protocol, net, ipcMain, globalShortcut, screen, desktopCapturer, clipboard, shell, session, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const { pathToFileURL } = require("url");

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.setAppUserModelId("de.robsen.sentinel.desktop");
if (!app.requestSingleInstanceLock()) app.quit();

const MINI = { w: 250, h: 320 };
let win = null, mini = false, grossBounds = null, blurTimer = null;
const einst = { auto: true, steuern: false };
const einstDatei = () => path.join(app.getPath("userData"), "einstellungen.json");
try { Object.assign(einst, JSON.parse(fs.readFileSync(einstDatei(), "utf8"))); } catch (e) {}
const einstSpeichern = () => { try { fs.writeFileSync(einstDatei(), JSON.stringify(einst)); } catch (e) {} };

// ---------- Fenster ----------
function erstellen() {
  win = new BrowserWindow({
    width: 1100, height: 760, minWidth: 220, minHeight: 260, frame: false, backgroundColor: "#01050a",
    title: "Sentinel", icon: path.join(__dirname, "build", "icon.png"), show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.loadURL("app://sentinel/index.html");
  win.once("ready-to-show", () => win.show());
  win.webContents.on("dom-ready", () => {
    win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, "desktop.css"), "utf8"));
    win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, "hud.css"), "utf8"));
    win.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, "desktop.js"), "utf8")).catch(() => {});
    zustand();
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:|^mailto:|^tel:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("app://")) { e.preventDefault(); shell.openExternal(url); } });
  // Coworker-Modus: Wenn man woanders arbeitet, wird Sentinel klein
  win.on("blur", () => {
    clearTimeout(blurTimer);
    if (!einst.auto || mini) return;
    blurTimer = setTimeout(() => { if (win && !win.isFocused() && !win.isMinimized() && BrowserWindow.getFocusedWindow() == null) klein(); }, 500);
  });
  win.on("focus", () => clearTimeout(blurTimer));
  win.on("closed", () => { win = null; });
}

function zustand() { if (win) win.webContents.send("zustand", { mini, auto: einst.auto, steuern: einst.steuern, browser: B.offen }); }

function klein() {
  if (!win || mini) return;
  if (win.isMaximized()) win.unmaximize();
  grossBounds = win.getBounds();
  const wa = screen.getDisplayMatching(grossBounds).workArea;
  mini = true;
  win.setFocusable(false);            // Klicks auf das Gesicht stehlen dem Arbeitsprogramm nicht den Fokus
  win.setAlwaysOnTop(true, "floating");
  win.setSkipTaskbar(false);
  bAnzeigen();
  win.setBounds({ x: wa.x + wa.width - MINI.w - 16, y: wa.y + 16, width: MINI.w, height: MINI.h }, true);
  zustand();
}
function gross() {
  if (!win) return;
  const war = mini;
  mini = false;
  win.setAlwaysOnTop(false);
  win.setFocusable(true);
  if (war && grossBounds) win.setBounds(grossBounds, true);
  win.show(); win.focus();
  zustand(); bAnzeigen();
}

// ---------- PC-Hände (PowerShell) ----------
let ps = null, psBuf = "", psWarte = [];
function psStart() {
  if (ps || process.platform !== "win32") return;
  const skript = path.join(__dirname, "pc.ps1").replace("app.asar", "app.asar.unpacked");
  ps = spawn("powershell.exe", ["-NoProfile", "-NoLogo", "-ExecutionPolicy", "Bypass", "-File", skript], { windowsHide: true });
  ps.stdout.setEncoding("utf8");
  ps.stdout.on("data", d => {
    psBuf += d; let i;
    while ((i = psBuf.indexOf("\n")) >= 0) {
      const z = psBuf.slice(0, i).trim(); psBuf = psBuf.slice(i + 1);
      if (z === "OK" || z.startsWith("ERR")) { const w = psWarte.shift(); if (w) w(z); }
    }
  });
  ps.on("exit", () => { ps = null; psWarte.splice(0).forEach(w => w("ERR PowerShell beendet")); });
}
function psBefehl(c) {
  psStart();
  if (!ps) return Promise.reject(new Error("PC-Steuerung gibt es nur unter Windows."));
  return new Promise((ok, no) => {
    const t = setTimeout(() => no(new Error("PC reagiert nicht")), 15000);
    psWarte.push(z => { clearTimeout(t); z === "OK" ? ok() : no(new Error(z.slice(4))); });
    ps.stdin.write(JSON.stringify(c) + "\n");
  });
}
const warte = ms => new Promise(r => setTimeout(r, ms));

// ---------- Bildschirmfoto (Hauptbildschirm, Sentinel selbst ausgeblendet) ----------
const FOTO_BREITE = 1280;
let letztesFoto = null; // { faktor, ox, oy }
async function bildschirmfoto() {
  const d = screen.getPrimaryDisplay(), sf = d.scaleFactor;
  const pw = Math.round(d.bounds.width * sf), ph = Math.round(d.bounds.height * sf);
  const vorher = win ? win.getOpacity() : 1;
  if (win) { win.setOpacity(0); await warte(120); }
  let quellen;
  try { quellen = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: pw, height: ph } }); }
  finally { if (win) win.setOpacity(vorher); }
  const q = quellen.find(s => String(s.display_id) === String(d.id)) || quellen[0];
  if (!q) throw new Error("Kein Bildschirm gefunden");
  let bild = q.thumbnail;
  const faktor = Math.min(1, FOTO_BREITE / bild.getSize().width);
  if (faktor < 1) bild = bild.resize({ width: Math.round(bild.getSize().width * faktor), quality: "good" });
  letztesFoto = { faktor, ox: Math.round(d.bounds.x * sf), oy: Math.round(d.bounds.y * sf) };
  const g = bild.getSize();
  return { data: bild.toJPEG(72).toString("base64"), w: g.width, h: g.height };
}
function aufPhysisch(x, y) {
  if (!letztesFoto) throw new Error("Erst mit aktion bildschirm ein Foto machen.");
  return { x: Math.round(x / letztesFoto.faktor) + letztesFoto.ox, y: Math.round(y / letztesFoto.faktor) + letztesFoto.oy };
}

// Tasten wie „strg+s“ → virtuelle Tastencodes
const VK = { strg: 0x11, ctrl: 0x11, control: 0x11, alt: 0x12, umschalt: 0x10, shift: 0x10, win: 0x5B, windows: 0x5B,
  enter: 0x0D, eingabe: 0x0D, return: 0x0D, tab: 0x09, esc: 0x1B, escape: 0x1B, backspace: 0x08, ruecktaste: 0x08,
  entf: 0x2E, delete: 0x2E, del: 0x2E, einfg: 0x2D, insert: 0x2D, leer: 0x20, leertaste: 0x20, space: 0x20,
  hoch: 0x26, up: 0x26, runter: 0x28, down: 0x28, links: 0x25, left: 0x25, rechts: 0x27, right: 0x27,
  pos1: 0x24, home: 0x24, ende: 0x23, end: 0x23, bildhoch: 0x21, pageup: 0x21, bildrunter: 0x22, pagedown: 0x22, druck: 0x2C };
function vks(kombi) {
  return String(kombi).toLowerCase().replace(/\s+/g, "").split("+").filter(Boolean).map(k => {
    if (VK[k]) return VK[k];
    if (/^f([1-9]|1[0-2])$/.test(k)) return 0x6F + Number(k.slice(1));
    if (/^[a-z0-9]$/.test(k)) return k.toUpperCase().charCodeAt(0);
    throw new Error("Unbekannte Taste: " + k);
  });
}
async function einfuegen(text) {
  const alt = clipboard.readText();
  clipboard.writeText(String(text));
  await psBefehl({ t: "tasten", vks: [0x11, 0x56] });
  setTimeout(() => clipboard.writeText(alt), 1500);
}

let stopp = 0;
async function werkzeug(name, e) {
  if (name === "pc_browser") return browserWerkzeug(e);
  // Für alles, was den Bildschirm betrifft: Sentinel geht in den Coworker-Modus, damit man die Arbeit sieht
  if (!mini) { klein(); win.blur(); await warte(500); }
  const foto = async (text) => { await warte(450); const f = await bildschirmfoto(); return { bild: f.data, text: text + ` Neues Bildschirmfoto (${f.w}×${f.h}).` }; };
  if (name === "pc_bildschirm") { const f = await bildschirmfoto(); return { bild: f.data, text: `Bildschirm deines Gegenübers (${f.w}×${f.h}).` }; }
  if (name === "pc_text_einfuegen") { await einfuegen(e.text || ""); return { text: "Text eingefügt." }; }
  if (name !== "pc_steuern") return { text: "Unbekanntes Werkzeug", fehler: true };
  const a = e.aktion;
  if (a === "bildschirm") return foto("");
  if (a === "datei_speichern") {
    const ordner = path.join(app.getPath("documents"), "Sentinel");
    fs.mkdirSync(ordner, { recursive: true });
    const datei = path.join(ordner, path.basename(String(e.name || "notiz.txt")).replace(/[<>:"/\\|?*]/g, "_"));
    fs.writeFileSync(datei, String(e.inhalt || ""), "utf8");
    shell.showItemInFolder(datei);
    return { text: "Gespeichert: " + datei };
  }
  if (!einst.steuern) return { text: "Die PC-Steuerung ist ausgeschaltet. Dein Gegenüber kann sie im großen Fenster oben über „PC-Steuerung“ einschalten. Schauen (pc_bildschirm) und Text einfügen gehen trotzdem.", fehler: true };
  if (Date.now() < stopp) return { text: "Abgebrochen – dein Gegenüber hat Stopp gedrückt.", fehler: true };
  zustandSteuert(true);
  try {
    if (a === "klicken" || a === "doppelklicken" || a === "rechtsklicken") {
      const p = aufPhysisch(Number(e.x), Number(e.y));
      await psBefehl({ t: "klick", x: p.x, y: p.y, doppelt: a === "doppelklicken", taste: a === "rechtsklicken" ? "rechts" : "links" });
      return foto(`${a} bei ${e.x},${e.y}.`);
    }
    if (a === "tippen") { await einfuegen(e.text || ""); return foto("Getippt."); }
    if (a === "taste") { await psBefehl({ t: "tasten", vks: vks(e.text || e.name || "") }); return foto(`Taste ${e.text || e.name}.`); }
    if (a === "scrollen") { const m = Math.max(1, Math.min(10, Number(e.menge) || 3)); await psBefehl({ t: "scroll", d: (e.richtung === "hoch" ? 1 : -1) * 120 * m }); return foto("Gescrollt."); }
    if (a === "programm_oeffnen") {
      const n = String(e.name || "").trim();
      if (/^https?:\/\//i.test(n)) await shell.openExternal(n); else await psBefehl({ t: "start", name: n });
      await warte(1800); return foto(`${n} geöffnet.`);
    }
    return { text: "Unbekannte Aktion", fehler: true };
  } finally { zustandSteuert(false); }
}
function zustandSteuert(an) { if (win) win.webContents.send("steuert", an); }

// ---------- Eigener Browser rechts in der App ----------
const B = { tabs: [], aktiv: -1, offen: false, rect: null, gezeigt: null };
const bAkt = () => B.tabs[B.aktiv] || null;
function bMelden() {
  if (!win) return;
  win.webContents.send("browser", { offen: B.offen, aktiv: B.aktiv, tabs: B.tabs.map(v => ({ titel: v.webContents.getTitle() || "Neuer Tab", url: v.webContents.getURL(), laedt: v.webContents.isLoading() })),
    zurueck: !!(bAkt() && bAkt().webContents.navigationHistory.canGoBack()), vor: !!(bAkt() && bAkt().webContents.navigationHistory.canGoForward()) });
}
function bAnzeigen() {
  if (!win) return;
  const v = B.offen && !mini && B.rect ? bAkt() : null;
  if (B.gezeigt && B.gezeigt !== v) { try { win.contentView.removeChildView(B.gezeigt); } catch (e) {} B.gezeigt = null; }
  if (v) { if (B.gezeigt !== v) { win.contentView.addChildView(v); B.gezeigt = v; } v.setBounds(B.rect); }
}
function zuUrl(t) {
  t = String(t || "").trim();
  if (!t) return "https://www.google.de";
  if (/^(https?:\/\/|data:|about:)/i.test(t)) return t;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t)) return "https://" + t;
  return "https://www.google.de/search?q=" + encodeURIComponent(t);
}
function bNeu(url) {
  const v = new WebContentsView({ webPreferences: { partition: "persist:sentinel-browser", contextIsolation: true, sandbox: true } });
  v.setBackgroundColor("#ffffff");
  const wc = v.webContents;
  wc.setWindowOpenHandler(({ url }) => { bNeu(url); return { action: "deny" }; });
  ["did-navigate", "did-navigate-in-page", "page-title-updated", "did-start-loading", "did-stop-loading"].forEach(ev => wc.on(ev, bMelden));
  B.tabs.push(v); B.aktiv = B.tabs.length - 1; B.offen = true;
  wc.loadURL(zuUrl(url)).catch(() => {});
  bAnzeigen(); bMelden(); zustand();
  return v;
}
function bTab(i) { if (B.tabs[i]) { B.aktiv = i; bAnzeigen(); bMelden(); } }
function bTabZu(i) {
  const v = B.tabs[i]; if (!v) return;
  if (B.gezeigt === v) { try { win.contentView.removeChildView(v); } catch (e) {} B.gezeigt = null; }
  B.tabs.splice(i, 1); try { v.webContents.close(); } catch (e) {}
  B.aktiv = Math.min(B.aktiv, B.tabs.length - 1);
  if (!B.tabs.length) B.offen = false;
  bAnzeigen(); bMelden(); zustand();
}
function bOeffnen(an) { B.offen = an; if (an && !B.tabs.length) bNeu("https://www.google.de"); bAnzeigen(); bMelden(); zustand(); }
const bLaden = v => new Promise(r => { const wc = v.webContents; if (!wc.isLoading()) return setTimeout(r, 400); const t = setTimeout(r, 12000); wc.once("did-stop-loading", () => { clearTimeout(t); setTimeout(r, 500); }); });

const LESEN = `(() => {
  const sel = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=option],[role=switch],[contenteditable=""],[contenteditable=true],[onclick]';
  document.querySelectorAll('[data-sd-nr]').forEach(e => e.removeAttribute('data-sd-nr'));
  const sicht = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const out = []; let n = 0;
  for (const e of document.querySelectorAll(sel)) {
    if (n >= 250) break; if (!sicht(e)) continue;
    n++; e.setAttribute('data-sd-nr', n);
    const tag = e.tagName.toLowerCase(), typ = tag === 'input' ? (e.type || 'text') : (e.getAttribute('role') || tag);
    let l = (e.getAttribute('aria-label') || (tag === 'input' || tag === 'textarea' ? '' : e.innerText) || e.getAttribute('placeholder') || e.title || e.name || e.getAttribute('alt') || (e.querySelector && e.querySelector('img[alt]') && e.querySelector('img[alt]').alt) || '').replace(/\\s+/g, ' ').trim().slice(0, 90);
    if ((tag === 'input' || tag === 'textarea') && e.type !== 'password' && e.value) l += ' = „' + String(e.value).slice(0, 60) + '“';
    if (tag === 'select') l += ' = „' + (e.options[e.selectedIndex] ? e.options[e.selectedIndex].text : '') + '“';
    if (e.type === 'checkbox' || e.type === 'radio') l += e.checked ? ' [an]' : ' [aus]';
    const r = e.getBoundingClientRect();
    out.push(n + ' [' + typ + '] ' + (l || '(ohne Text)') + (r.bottom < 0 || r.top > innerHeight ? ' (scrollen)' : ''));
  }
  const text = (document.body ? document.body.innerText : '').replace(/[ \\t]+/g, ' ').replace(/\\n\\s*\\n+/g, '\\n').trim();
  return { titel: document.title, url: location.href, text: text.slice(0, 5000), mehrText: text.length > 5000, elemente: out.join('\\n'), y: Math.round(scrollY), hoehe: document.documentElement.scrollHeight, fenster: innerHeight };
})()`;
async function bLesen(v, kurz) {
  const r = await v.webContents.executeJavaScript(LESEN, true);
  const pos = r.hoehe > r.fenster ? ` · gescrollt ${Math.round(100 * r.y / Math.max(1, r.hoehe - r.fenster))} %` : "";
  return `Seite: ${r.titel}\nAdresse: ${r.url}${pos}\n\nTEXT${r.mehrText ? " (gekürzt)" : ""}:\n${kurz ? r.text.slice(0, 2500) : r.text}\n\nBEDIENELEMENTE:\n${r.elemente || "(keine)"}`;
}
async function bElement(v, nr) {
  const r = await v.webContents.executeJavaScript(`(() => { const e = document.querySelector('[data-sd-nr="${Number(nr)}"]'); if (!e) return null;
    e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), tag: e.tagName.toLowerCase(), typ: e.type || '', text: ((e.innerText || e.value || e.getAttribute('aria-label') || e.title || '') + ' ' + (e.form && e.form.action || '') + ' ' + (e.href || '')).slice(0, 300) }; })()`, true);
  if (!r) throw new Error("Element " + nr + " gibt es nicht (mehr). Erst neu lesen.");
  return r;
}
const HEIKEL = /kauf|bezahl|zahlungspflichtig|bestell|checkout|kasse|pay\b|buy|order|purchase|abschließen|absenden|senden|abschicken|posten|veröffentlich|publish|teilen|share|löschen|delete|entfernen|remove|kündig|abonnier|subscribe|bestätig|confirm|submit/i;
async function bFragen(was) {
  if (!win) return false;
  const r = await dialog.showMessageBox(win, { type: "question", buttons: ["Ja, mach", "Nein"], defaultId: 1, cancelId: 1, title: "Sentinel fragt",
    message: "Darf Sentinel das im Browser tun?", detail: was });
  return r.response === 0;
}
function bTaste(wc, key) {
  const k = { enter: "Return", eingabe: "Return", tab: "Tab", esc: "Escape", escape: "Escape", leer: "Space", space: "Space", runter: "Down", hoch: "Up", links: "Left", rechts: "Right", bildrunter: "PageDown", pagedown: "PageDown", bildhoch: "PageUp", pageup: "PageUp", pos1: "Home", ende: "End", backspace: "Backspace", entf: "Delete" }[String(key).toLowerCase()] || key;
  wc.sendInputEvent({ type: "keyDown", keyCode: k }); if (k === "Return") wc.sendInputEvent({ type: "char", keyCode: "\r" }); wc.sendInputEvent({ type: "keyUp", keyCode: k });
}
async function browserWerkzeug(e) {
  const a = e.aktion;
  if (mini) gross();
  if (a === "schliessen") { bOeffnen(false); return { text: "Browser geschlossen." }; }
  if (a === "oeffnen") {
    if (e.neuer_tab || !bAkt()) bNeu(e.url); else { B.offen = true; bAkt().webContents.loadURL(zuUrl(e.url)).catch(() => {}); bAnzeigen(); zustand(); }
    await bLaden(bAkt()); return { text: await bLesen(bAkt(), true) };
  }
  if (!B.offen || !bAkt()) { if (B.tabs.length) bOeffnen(true); else return { text: "Der Browser ist zu. Erst mit aktion oeffnen eine Seite öffnen.", fehler: true }; }
  const v = bAkt(), wc = v.webContents;
  if (a === "tabs") return { text: B.tabs.map((t, i) => `${i + 1}${i === B.aktiv ? " (aktiv)" : ""}: ${t.webContents.getTitle()} – ${t.webContents.getURL()}`).join("\n") };
  if (a === "tab_wechseln") { bTab(Number(e.nr) - 1); return { text: await bLesen(bAkt(), true) }; }
  if (a === "tab_schliessen") { bTabZu(e.nr ? Number(e.nr) - 1 : B.aktiv); return { text: B.tabs.length ? "Tab zu. Aktiv: " + bAkt().webContents.getTitle() : "Letzter Tab zu, Browser geschlossen." }; }
  if (a === "lesen") return { text: await bLesen(v, false) };
  if (a === "foto") { let img = await wc.capturePage(); if (img.getSize().width > 1280) img = img.resize({ width: 1280 }); return { bild: img.toJPEG(75).toString("base64"), text: "Bild der Seite " + wc.getURL() }; }
  if (a === "zurueck") { if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); }
  else if (a === "vor") { if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); }
  else if (a === "neu_laden") wc.reload();
  else if (a === "scrollen") { const m = Math.max(1, Math.min(10, Number(e.menge) || 1)); await wc.executeJavaScript(`scrollBy(0, ${e.richtung === "hoch" ? -1 : 1} * innerHeight * .85 * ${m})`); }
  else if (a === "taste") bTaste(wc, e.text || e.wert || "");
  else if (a === "klicken") {
    const el = await bElement(v, e.nr);
    if (HEIKEL.test(el.text) && !(await bFragen(`Klick auf: „${el.text.trim().slice(0, 140)}“\nSeite: ${wc.getURL()}`))) return { text: "Dein Gegenüber hat Nein gesagt – nicht geklickt.", fehler: true };
    await warte(150);
    wc.sendInputEvent({ type: "mouseMove", x: el.x, y: el.y });
    wc.sendInputEvent({ type: "mouseDown", x: el.x, y: el.y, button: "left", clickCount: 1 });
    wc.sendInputEvent({ type: "mouseUp", x: el.x, y: el.y, button: "left", clickCount: 1 });
  }
  else if (a === "schreiben") {
    const el = await bElement(v, e.nr);
    if (el.typ === "password") return { text: "In Passwortfelder schreibe ich nie. Das macht dein Gegenüber selbst.", fehler: true };
    await wc.executeJavaScript(`(() => { const e = document.querySelector('[data-sd-nr="${Number(e.nr)}"]'); e.focus(); if (e.select) e.select(); else { const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } })()`);
    wc.insertText(String(e.text || ""));
    if (e.enter) { await warte(120); bTaste(wc, "enter"); }
  }
  else if (a === "auswaehlen") {
    const ok = await wc.executeJavaScript(`(() => { const e = document.querySelector('[data-sd-nr="${Number(e.nr)}"]'); if (!e || !e.options) return false; const w = ${JSON.stringify(String(e.wert || "").toLowerCase())};
      const o = [...e.options].find(o => o.text.toLowerCase().trim() === w || o.value.toLowerCase() === w) || [...e.options].find(o => o.text.toLowerCase().includes(w)); if (!o) return false;
      e.value = o.value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    if (!ok) return { text: "Diese Auswahl gibt es nicht.", fehler: true };
  }
  else return { text: "Unbekannte Aktion", fehler: true };
  await warte(300); await bLaden(bAkt());
  return { text: await bLesen(bAkt(), true) };
}
ipcMain.on("browserRect", (ev, r) => { B.rect = r ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.max(1, Math.round(r.width)), height: Math.max(1, Math.round(r.height)) } : null; bAnzeigen(); });
ipcMain.on("browserBefehl", (ev, c, w) => {
  const v = bAkt();
  if (c === "auf") bOeffnen(true);
  else if (c === "zu") bOeffnen(false);
  else if (c === "neu") bNeu(w || "https://www.google.de");
  else if (c === "tab") bTab(Number(w));
  else if (c === "tabZu") bTabZu(Number(w));
  else if (!v) return;
  else if (c === "url") v.webContents.loadURL(zuUrl(w)).catch(() => {});
  else if (c === "zurueck" && v.webContents.navigationHistory.canGoBack()) v.webContents.navigationHistory.goBack();
  else if (c === "vor" && v.webContents.navigationHistory.canGoForward()) v.webContents.navigationHistory.goForward();
  else if (c === "neuLaden") v.webContents.reload();
});

// ---------- Verbindung zur Seite ----------
ipcMain.handle("werkzeug", (ev, name, e) => werkzeug(name, e || {}).catch(err => ({ text: "Ging nicht: " + err.message, fehler: true })));
ipcMain.on("fenster", (ev, was) => {
  if (!win) return;
  if (was === "min") win.minimize();
  else if (was === "max") win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (was === "zu") win.close();
  else if (was === "klein") { klein(); win.blur(); }
  else if (was === "gross") gross();
});
ipcMain.on("einstellung", (ev, k, v) => { if (k in einst) { einst[k] = !!v; einstSpeichern(); zustand(); } });

app.on("second-instance", () => gross());
app.whenReady().then(() => {
  protocol.handle("app", req => {
    const u = new URL(req.url);
    const datei = path.normalize(path.join(__dirname, "app", decodeURIComponent(u.pathname)));
    if (!datei.startsWith(path.join(__dirname, "app"))) return new Response("nein", { status: 403 });
    return net.fetch(pathToFileURL(datei).toString());
  });
  const erlaubt = ["media", "clipboard-read", "clipboard-sanitized-write", "notifications", "fullscreen", "display-capture"];
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(erlaubt.includes(p)));
  session.defaultSession.setPermissionCheckHandler((wc, p) => erlaubt.includes(p));
  erstellen();
  // Strg+Umschalt+Leertaste: mit Sentinel reden – egal in welchem Programm man gerade ist
  globalShortcut.register("CommandOrControl+Shift+Space", () => win && win.webContents.send("reden"));
  // Strg+Umschalt+S: zwischen groß und Coworker-Modus wechseln
  globalShortcut.register("CommandOrControl+Shift+S", () => { if (!win) return; mini ? gross() : (klein(), win.blur()); });
  // Strg+Umschalt+X: Stopp – Sentinel hört sofort auf zu reden und zu steuern
  globalShortcut.register("CommandOrControl+Shift+X", () => { stopp = Date.now() + 8000; if (win) win.webContents.send("stopp"); });
  psStart();
});
app.on("will-quit", () => { globalShortcut.unregisterAll(); if (ps) try { ps.kill(); } catch (e) {} });
app.on("window-all-closed", () => app.quit());
