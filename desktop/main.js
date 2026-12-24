// Sentinel Desktop – die Sentinel-App als Coworker am Windows-PC.
// Großes Fenster zum Reden und Arbeiten; sobald man in einem anderen Programm arbeitet,
// wird Sentinel klein und sitzt rechts oben im Eck (immer im Vordergrund).
const { app, BrowserWindow, protocol, net, ipcMain, globalShortcut, screen, desktopCapturer, clipboard, shell, session } = require("electron");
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
    width: 1100, height: 760, minWidth: 220, minHeight: 260, frame: false, backgroundColor: "#000000",
    title: "Sentinel", icon: path.join(__dirname, "build", "icon.png"), show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.loadURL("app://sentinel/index.html");
  win.once("ready-to-show", () => win.show());
  win.webContents.on("dom-ready", () => {
    win.webContents.insertCSS(fs.readFileSync(path.join(__dirname, "desktop.css"), "utf8"));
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

function zustand() { if (win) win.webContents.send("zustand", { mini, auto: einst.auto, steuern: einst.steuern }); }

function klein() {
  if (!win || mini) return;
  if (win.isMaximized()) win.unmaximize();
  grossBounds = win.getBounds();
  const wa = screen.getDisplayMatching(grossBounds).workArea;
  mini = true;
  win.setFocusable(false);            // Klicks auf das Gesicht stehlen dem Arbeitsprogramm nicht den Fokus
  win.setAlwaysOnTop(true, "floating");
  win.setSkipTaskbar(false);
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
  zustand();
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

// Selbsttest (nur beim Bauen/Prüfen): SD_TEST=ordner → Fotos von groß und Coworker-Modus
if (process.env.SD_TEST) app.whenReady().then(async () => {
  const o = process.env.SD_TEST; await warte(4000);
  fs.writeFileSync(path.join(o, "gross.png"), (await win.webContents.capturePage()).toPNG());
  klein(); await warte(1500);
  fs.writeFileSync(path.join(o, "klein.png"), (await win.webContents.capturePage()).toPNG());
  fs.writeFileSync(path.join(o, "info.json"), JSON.stringify({ bounds: win.getBounds(), mini, faceParent: await win.webContents.executeJavaScript("document.getElementById('face').parentNode.id") }));
  try { const r = await werkzeug("pc_bildschirm", {}); fs.writeFileSync(path.join(o, "foto.jpg"), Buffer.from(r.bild, "base64")); fs.writeFileSync(path.join(o, "foto.txt"), r.text); } catch (e) { fs.writeFileSync(path.join(o, "foto.txt"), "FEHLER " + e.message); }
  gross(); await warte(1000);
  fs.writeFileSync(path.join(o, "wieder.png"), (await win.webContents.capturePage()).toPNG());
  app.quit();
});
