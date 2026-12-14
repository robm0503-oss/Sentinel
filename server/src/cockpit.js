// Finanz-Cockpit für Robsen: jeden Sonntag per Telegram – Einnahmen (geschätzt), KI-Kosten, Gewinn, Warnungen, Wachstums-Hinweise.
// Sentinel schlägt nur vor – entschieden wird von Robsen.
const PREIS_EUR = { basis: 4.99, plus: 9.99, pro: 19.99, business: 49.99 };
const USD_PRO_EUR = 1.08;
const eur = x => (Math.round(x * 100) / 100).toFixed(2).replace(".", ",") + " €";
const tagMinus = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

export async function cockpitText(env) {
  const monat = new Date().toISOString().slice(0, 7);
  const ab7 = tagMinus(7);
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b);
  const ges = await q("SELECT COUNT(*) AS n FROM users").first();
  const neu = await q("SELECT COUNT(*) AS n FROM users WHERE created >= ?", Date.now() - 7 * 864e5).first();
  const aktiv = await q("SELECT COUNT(*) AS n FROM users WHERE day >= ?", ab7).first();
  const stufen = (await q("SELECT tier, COUNT(*) AS n, SUM(CASE WHEN month = ? THEN used_usd ELSE 0 END) AS usd FROM users GROUP BY tier", monat).all()).results || [];
  const w = (await q("SELECT COALESCE(SUM(usd),0) AS usd, COALESCE(SUM(req),0) AS req, COALESCE(SUM(probe_req),0) AS preq FROM stats WHERE day >= ?", ab7).first()) || {};
  const m = (await q("SELECT COALESCE(SUM(usd),0) AS usd, COUNT(*) AS tage FROM stats WHERE day >= ?", monat + "-01").first()) || {};
  let einnahmen = 0, zahlende = 0;
  const zeilen = [];
  for (const s of stufen) {
    const p = PREIS_EUR[s.tier];
    if (p) { einnahmen += p * s.n; zahlende += s.n; }
    const kostenEur = (s.usd || 0) / USD_PRO_EUR;
    zeilen.push(`• ${s.tier}: ${s.n} Nutzer · KI-Kosten Monat ${eur(kostenEur)}${p && s.n ? ` · Ø ${eur(kostenEur / s.n)} je Nutzer (zahlt ${eur(p)})` : ""}`);
  }
  const netto = einnahmen * 0.85; // Google behält 15 % bei Abos
  const kostenMonat = (m.usd || 0) / USD_PRO_EUR;
  const tageImMonat = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const hochrechnung = m.tage ? kostenMonat / Math.max(1, new Date().getDate()) * tageImMonat : 0;
  // Warnungen: zahlende Nutzer, die diesen Monat mehr kosten als sie (netto) bringen
  const teuer = (await q("SELECT tier, used_usd FROM users WHERE month = ? AND tier IN ('basis','plus','pro','business')", monat).all()).results || [];
  const verlust = teuer.filter(u => u.used_usd / USD_PRO_EUR > PREIS_EUR[u.tier] * 0.85).length;
  const amLimit = await q("SELECT COUNT(*) AS n FROM users WHERE tier = 'probe' AND day >= ? AND req_day >= 10", tagMinus(1)).first();
  const hinweise = [];
  if (verlust) hinweise.push(`⚠️ ${verlust} zahlende(r) Nutzer kostet diesen Monat mehr als er bringt – Limits prüfen.`);
  if (amLimit && amLimit.n) hinweise.push(`💡 ${amLimit.n} Gratis-Nutzer haben gestern ihr Tageslimit voll ausgeschöpft – mögliche Upgrade-Kandidaten (z. B. Hinweis auf Basis/Plus).`);
  if (hochrechnung > netto && hochrechnung > 5) hinweise.push(`⚠️ Hochgerechnete KI-Kosten (${eur(hochrechnung)}) liegen über den Netto-Einnahmen (${eur(netto)}).`);
  hinweise.push("🔋 API-Guthaben bitte in der Anthropic-Console prüfen (console.anthropic.com/settings/billing) – Auto-Aufladung empfohlen.");
  return `📊 Sentinel-Finanz-Cockpit (Woche bis ${new Date().toLocaleDateString("de-DE")})

👥 Nutzer: ${ges.n} gesamt · ${neu.n} neu · ${aktiv.n} aktiv (7 Tage)
💶 Abos: ${zahlende} zahlend · Einnahmen ca. ${eur(einnahmen)}/Monat (nach Google-Gebühr ca. ${eur(netto)})
🧠 KI-Kosten: letzte 7 Tage ${eur((w.usd || 0) / USD_PRO_EUR)} (${w.req || 0} Anfragen, davon ${w.preq || 0} gratis) · Monat bisher ${eur(kostenMonat)} · Hochrechnung ${eur(hochrechnung)}
📈 Ergebnis Monat (geschätzt): ${eur(netto - hochrechnung)}

Nach Stufe:
${zeilen.join("\n") || "–"}

${hinweise.join("\n")}

(Einnahmen sind aus den Abo-Stufen geschätzt, genaue Zahlen in der Play Console / RevenueCat.)`;
}
