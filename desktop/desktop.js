// Sentinel Desktop: Titelleiste, Coworker-Modus, Tastenkürzel (wird nur in der Desktop-App geladen)
(() => {
  const D = window.sentinelDesktop; if (!D || window.__sdLaeuft) return; window.__sdLaeuft = true;
  const $ = id => document.getElementById(id);
  const face = $("face"), home = face && face.parentNode, platz = face && face.nextSibling;
  // --- Titelleiste ---
  const bar = document.createElement("div"); bar.id = "sdBar";
  bar.innerHTML = `<span>SENTINEL</span><span class="sp"></span>
    <button class="sdSt" title="Darf Sentinel Maus und Tastatur bedienen?">🖱️ PC-Steuerung: aus</button>
    <button class="sdAuto" title="Automatisch klein werden, wenn du in einem anderen Programm arbeitest">Auto-Coworker: an</button>
    <button class="sdBr" title="Eigener Browser rechts – Sentinel kann ihn komplett bedienen">🌐 Browser</button>
    <button class="cw" title="Klein rechts oben (Strg+Umschalt+S)">⇱ Coworker</button>
    <button data-f="min" title="Minimieren">—</button><button data-f="max" title="Maximieren">☐</button><button class="zu" data-f="zu" title="Schließen">✕</button>`;
  document.body.appendChild(bar);
  bar.querySelectorAll("[data-f]").forEach(b => b.onclick = () => D.fenster(b.dataset.f));
  bar.querySelector(".cw").onclick = () => D.fenster("klein");
  let st = { mini: false, auto: true, steuern: false };
  bar.querySelector(".sdAuto").onclick = () => D.einstellung("auto", !st.auto);
  bar.querySelector(".sdSt").onclick = () => {
    if (!st.steuern && !confirm("PC-Steuerung einschalten?\n\nSentinel darf dann auf deinen Wunsch Maus und Tastatur bedienen (klicken, tippen, Programme öffnen).\nPasswörter, Bezahlen und endgültiges Löschen macht er nie.\nStopp jederzeit mit Strg+Umschalt+X.")) return;
    D.einstellung("steuern", !st.steuern);
  };
  // --- Eigener Browser rechts ---
  const bp = document.createElement("div"); bp.id = "sdBrowser";
  bp.innerHTML = `<div class="griff" title="Breite ziehen"></div>
    <div class="leiste"><button data-c="zurueck" title="Zurück">◀</button><button data-c="vor" title="Vor">▶</button><button data-c="neuLaden" title="Neu laden">⟳</button>
    <input class="adr" spellcheck="false" placeholder="Adresse oder Suche"><button data-c="neu" title="Neuer Tab">＋</button><button data-c="zu" title="Browser schließen">✕</button></div>
    <div class="tabs"></div><div class="ansicht"></div>`;
  document.body.appendChild(bp);
  const adr = bp.querySelector(".adr"), tabsEl = bp.querySelector(".tabs"), ansicht = bp.querySelector(".ansicht");
  bp.querySelectorAll("[data-c]").forEach(b => b.onclick = () => D.browser(b.dataset.c));
  adr.addEventListener("keydown", ev => { if (ev.key === "Enter") { D.browser("url", adr.value); adr.blur(); } });
  bar.querySelector(".sdBr").onclick = () => D.browser(st.browser ? "zu" : "auf");
  let bw = Number(localStorage.getItem("sdBrowserBreite")) || 0.58;
  const breite = () => document.documentElement.style.setProperty("--sdbw", Math.round(innerWidth * bw) + "px");
  breite();
  const melden = () => {
    if (!document.documentElement.classList.contains("sd-browser") || document.documentElement.classList.contains("sd-mini")) return D.browserRect(null);
    const r = ansicht.getBoundingClientRect(); D.browserRect({ x: r.left, y: r.top, width: r.width, height: r.height });
  };
  new ResizeObserver(melden).observe(ansicht);
  addEventListener("resize", () => { breite(); setTimeout(melden, 30); });
  const griff = bp.querySelector(".griff");
  griff.addEventListener("pointerdown", ev => {
    griff.setPointerCapture(ev.pointerId);
    const mv = e2 => { bw = Math.min(.8, Math.max(.3, (innerWidth - e2.clientX) / innerWidth)); breite(); melden(); };
    const up = () => { griff.removeEventListener("pointermove", mv); localStorage.setItem("sdBrowserBreite", bw); };
    griff.addEventListener("pointermove", mv); griff.addEventListener("pointerup", up, { once: true });
  });
  D.on("browser", b => {
    tabsEl.innerHTML = "";
    b.tabs.forEach((t, i) => {
      const d = document.createElement("div"); d.className = "tab" + (i === b.aktiv ? " an" : "");
      const s = document.createElement("span"); s.textContent = (t.laedt ? "⏳ " : "") + (t.titel || t.url || "Neuer Tab"); s.title = t.url; s.onclick = () => D.browser("tab", i);
      const x = document.createElement("button"); x.textContent = "✕"; x.onclick = () => D.browser("tabZu", i);
      d.append(s, x); tabsEl.appendChild(d);
    });
    const a = b.tabs[b.aktiv]; if (a && document.activeElement !== adr) adr.value = a.url || "";
    bp.querySelector('[data-c="zurueck"]').disabled = !b.zurueck; bp.querySelector('[data-c="vor"]').disabled = !b.vor;
  });
  // --- Coworker-Fenster ---
  const mini = document.createElement("div"); mini.id = "sdMini";
  mini.innerHTML = `<div class="knoepfe"><button class="rd" title="Mit mir reden (Strg+Umschalt+Leertaste)">🎤</button><button class="gr" title="Groß machen">⤢</button></div><div class="txt"></div>`;
  document.body.appendChild(mini);
  const txt = mini.querySelector(".txt");
  mini.querySelector(".gr").onclick = () => D.fenster("gross");
  mini.querySelector(".rd").onclick = () => reden();
  mini.addEventListener("dblclick", e => { if (e.target !== face) D.fenster("gross"); });
  function tippen() {
    if (!face) return;
    const r = face.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * .85;
    const o = { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse", isPrimary: true };
    face.dispatchEvent(new PointerEvent("pointerdown", o));
    face.dispatchEvent(new PointerEvent("pointerup", o));
  }
  function reden() {
    const s = $("startBtn"), p = $("startPanel");
    if (p && !p.hidden && s) { s.click(); return; }
    tippen();
  }
  D.on("reden", reden);
  D.on("stopp", () => { tippen(); });
  D.on("steuert", an => document.documentElement.classList.toggle("sd-steuert", !!an));
  D.on("zustand", z => {
    st = z;
    bar.querySelector(".sdAuto").textContent = "Auto-Coworker: " + (z.auto ? "an" : "aus");
    const b = bar.querySelector(".sdSt"); b.textContent = "🖱️ PC-Steuerung: " + (z.steuern ? "an" : "aus"); b.classList.toggle("an", z.steuern);
    document.documentElement.classList.toggle("sd-mini", z.mini);
    document.documentElement.classList.toggle("sd-browser", !!z.browser);
    bar.querySelector(".sdBr").classList.toggle("an", !!z.browser);
    setTimeout(melden, 50);
    if (!face) return;
    if (z.mini && face.parentNode !== mini) mini.insertBefore(face, mini.firstChild);
    if (!z.mini && face.parentNode !== home) home.insertBefore(face, platz);
    window.dispatchEvent(new Event("resize"));
  });
  // Letzte Antwort im kleinen Fenster mitlesen
  const say = $("say"), status = $("status");
  const zeig = () => {
    const t = (say && say.textContent || "").trim(), s = (status && status.textContent || "").trim();
    txt.innerHTML = "";
    const b = document.createElement("b"); b.textContent = s ? s + " · " : ""; txt.appendChild(b);
    txt.appendChild(document.createTextNode(t || "Sag „Sentinel“ oder Strg+Umschalt+Leertaste"));
  };
  [say, status].forEach(el => el && new MutationObserver(zeig).observe(el, { childList: true, characterData: true, subtree: true }));
  zeig();
})();
