// Robsens eigener Key: App schickt nur den SHA-256-Fingerabdruck; gilt, wenn er zum Server-Key
// oder zu einem in EIGENE_KEY_HASHES (Komma-Liste) hinterlegten Fingerabdruck passt.
export async function eigenerKeyOk(req, env) {
  const h = String(req.headers.get("x-key-hash") || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(h)) return false;
  const erlaubt = String(env.EIGENE_KEY_HASHES || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
  if (env.ANTHROPIC_KEY) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.ANTHROPIC_KEY)); erlaubt.push([...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("")); }
  return erlaubt.includes(h);
}
