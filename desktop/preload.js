// Brücke zwischen der Sentinel-Seite und dem PC
const { contextBridge, ipcRenderer } = require("electron");
const hoerer = { zustand: [], reden: [], stopp: [], steuert: [], browser: [] };
for (const k of Object.keys(hoerer)) ipcRenderer.on(k, (ev, d) => hoerer[k].forEach(f => { try { f(d); } catch (e) {} }));
contextBridge.exposeInMainWorld("sentinelDesktop", {
  version: process.versions.electron,
  werkzeug: (name, eingabe) => ipcRenderer.invoke("werkzeug", name, eingabe),
  fenster: was => ipcRenderer.send("fenster", was),
  einstellung: (k, v) => ipcRenderer.send("einstellung", k, v),
  browserRect: r => ipcRenderer.send("browserRect", r),
  browser: (c, w) => ipcRenderer.send("browserBefehl", c, w),
  on: (k, f) => { if (hoerer[k]) hoerer[k].push(f); },
});
