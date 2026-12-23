// Sprecherstimme (ElevenLabs) für Reels – nur für vertraute Geräte (Instagram-„vertrauen“)
const SOPHIE = "R24r0IV80Iw9eyByq1ps"; // „Mrs. Sophie – Friendly & professional“
const MODELLE = ["eleven_v4", "eleven_v3", "eleven_multilingual_v2"];

export async function sprecher(req, env, uid) {
  const j = (m, s = 400) => new Response(JSON.stringify({ error: m }), { status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });
  if (!env.ELEVENLABS_KEY) return j("ElevenLabs-Schlüssel fehlt auf dem Server (Secret ELEVENLABS_KEY).", 503);
  const ok = await env.DB.prepare("SELECT 1 AS x FROM ig_geraete WHERE uid = ?").bind(uid).first();
  if (!ok) return j("Nur für freigegebene Geräte.", 403);
  const b = await req.json().catch(() => ({}));
  const text = String(b.text || "").slice(0, 2500);
  if (text.length < 2) return j("Kein Text.");
  const voice = /^[A-Za-z0-9]{10,40}$/.test(b.voice || "") ? b.voice : SOPHIE;
  let letzte = "";
  for (const model_id of (b.model ? [b.model] : MODELLE)) {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": env.ELEVENLABS_KEY, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });
    if (r.ok) return new Response(r.body, { headers: { "content-type": "audio/mpeg", "x-modell": model_id, "access-control-allow-origin": "*" } });
    letzte = await r.text().catch(() => String(r.status));
    if (r.status !== 400 && r.status !== 422 && r.status !== 404) break; // nur bei unbekanntem Modell weiterprobieren
  }
  return j("ElevenLabs: " + letzte.slice(0, 300), 502);
}
