-- Sentinel-Server: Nutzer, Verbrauch, Nachschub-Käufe
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  tier TEXT DEFAULT 'probe',
  tier_checked INTEGER DEFAULT 0,
  month TEXT DEFAULT '',
  used_usd REAL DEFAULT 0,
  topup_usd REAL DEFAULT 0,
  day TEXT DEFAULT '',
  req_day INTEGER DEFAULT 0,
  probe_used INTEGER DEFAULT 0,
  created INTEGER
);
CREATE TABLE IF NOT EXISTS topups (tx TEXT PRIMARY KEY, uid TEXT, month TEXT, usd REAL);
CREATE TABLE IF NOT EXISTS stats (day TEXT PRIMARY KEY, probe_req INTEGER DEFAULT 0, req INTEGER DEFAULT 0, usd REAL DEFAULT 0);
CREATE TABLE IF NOT EXISTS bilder (uid TEXT, day TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (uid, day));
CREATE TABLE IF NOT EXISTS folge_tag (uid TEXT, day TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (uid, day));
CREATE TABLE IF NOT EXISTS einrichtung (uid TEXT PRIMARY KEY, n INTEGER DEFAULT 0);
-- Schwarmwissen
CREATE TABLE IF NOT EXISTS wissen (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, thema TEXT, schluessel TEXT UNIQUE, art TEXT, status TEXT DEFAULT 'neu', meldungen INTEGER DEFAULT 1, erstellt TEXT, freigegeben TEXT);
CREATE TABLE IF NOT EXISTS wissen_meldung (wid INTEGER, uid TEXT, PRIMARY KEY (wid, uid));
CREATE TABLE IF NOT EXISTS schwarm_tag (uid TEXT, day TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (uid, day));
CREATE TABLE IF NOT EXISTS fehler (day TEXT, tag TEXT, n INTEGER DEFAULT 0, beispiel TEXT, PRIMARY KEY (day, tag));
CREATE TABLE IF NOT EXISTS vip (uid TEXT PRIMARY KEY, seit TEXT);
CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, name TEXT, uses INTEGER DEFAULT 0, seit TEXT);
CREATE TABLE IF NOT EXISTS code_versuche (uid TEXT, tag TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (uid, tag));

-- Ideen-Werkstatt: von Nutzern gebaute Skills (privat → von Robsen für alle freigegeben)
CREATE TABLE IF NOT EXISTS user_skills (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, ic TEXT, name TEXT, kurz TEXT, bsp TEXT, regeln TEXT, status TEXT DEFAULT 'privat', erstellt TEXT, freigegeben TEXT);
-- Bot-Schutz: neue Geräte pro Internetanschluss
CREATE TABLE IF NOT EXISTS geraete (uid TEXT PRIMARY KEY, ip TEXT, day TEXT);
CREATE TABLE IF NOT EXISTS neu_ip (ip TEXT, day TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (ip, day));
CREATE TABLE IF NOT EXISTS gesperrt (uid TEXT PRIMARY KEY, day TEXT);
CREATE TABLE IF NOT EXISTS bonus (uid TEXT, n INTEGER, stufe TEXT, am TEXT, gemeldet INTEGER, PRIMARY KEY (uid, n));

CREATE TABLE IF NOT EXISTS teilen (id TEXT PRIMARY KEY, daten TEXT NOT NULL, bis INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS familie (id TEXT PRIMARY KEY, name TEXT, erstellt INTEGER);
CREATE TABLE IF NOT EXISTS fam_mitglied (uid TEXT PRIMARY KEY, mid TEXT UNIQUE NOT NULL, fam_id TEXT NOT NULL, name TEXT NOT NULL, rolle TEXT NOT NULL DEFAULT 'mitglied', tg_token TEXT, tg_chat TEXT, standort_teilen INTEGER NOT NULL DEFAULT 0, lat REAL, lon REAL, genau INTEGER, standort_am INTEGER, zuletzt INTEGER);
CREATE INDEX IF NOT EXISTS fam_mitglied_fam ON fam_mitglied (fam_id);
CREATE TABLE IF NOT EXISTS fam_code (id TEXT PRIMARY KEY, fam_id TEXT NOT NULL, bis INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS fam_nachricht (id INTEGER PRIMARY KEY AUTOINCREMENT, fam_id TEXT NOT NULL, von TEXT, an_uid TEXT NOT NULL, text TEXT NOT NULL, am INTEGER NOT NULL, abgeholt INTEGER NOT NULL DEFAULT 0, per_tg INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS fam_nachricht_an ON fam_nachricht (an_uid, abgeholt);
CREATE TABLE IF NOT EXISTS fam_liste (fam_id TEXT NOT NULL, item TEXT NOT NULL, von TEXT, am INTEGER, PRIMARY KEY (fam_id, item));

CREATE TABLE IF NOT EXISTS ig_konto (id INTEGER PRIMARY KEY, token TEXT, ig_id TEXT, username TEXT, ablauf INTEGER);
CREATE TABLE IF NOT EXISTS ig_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, caption TEXT, zeit INTEGER NOT NULL, status TEXT NOT NULL, bytes INTEGER, container TEXT, media_id TEXT, permalink TEXT, fehler TEXT, zahlen TEXT, erstellt INTEGER);
CREATE INDEX IF NOT EXISTS ig_posts_status ON ig_posts (status, zeit);
CREATE TABLE IF NOT EXISTS ig_video (post_id INTEGER NOT NULL, nr INTEGER NOT NULL, daten BLOB NOT NULL, PRIMARY KEY (post_id, nr));
CREATE TABLE IF NOT EXISTS ig_geraete (uid TEXT PRIMARY KEY, am INTEGER);

CREATE TABLE IF NOT EXISTS seiten (slug TEXT PRIMARY KEY, uid TEXT NOT NULL, titel TEXT, html TEXT NOT NULL, erstellt INTEGER, aktualisiert INTEGER, aufrufe INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS seiten_uid ON seiten (uid);

CREATE TABLE IF NOT EXISTS ig_app (id INTEGER PRIMARY KEY, app_id TEXT, app_secret TEXT);
-- Gemeinsames Gehirn: Gedächtnis, Projekte und Chats für alle Geräte eines Sentinels
CREATE TABLE IF NOT EXISTS gehirn_gedaechtnis (uid TEXT PRIMARY KEY, daten TEXT NOT NULL, stand INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS gehirn_projekt (uid TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, notizen TEXT, stand INTEGER NOT NULL, geloescht INTEGER DEFAULT 0, PRIMARY KEY (uid, id));
CREATE TABLE IF NOT EXISTS gehirn_chat (uid TEXT NOT NULL, id TEXT NOT NULL, titel TEXT, projekt TEXT, geraet TEXT, zuletzt TEXT, verlauf TEXT, stand INTEGER NOT NULL, geloescht INTEGER DEFAULT 0, PRIMARY KEY (uid, id));
CREATE TABLE IF NOT EXISTS gehirn_auftrag (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, ziel TEXT NOT NULL DEFAULT 'pc', chat TEXT, projekt TEXT, text TEXT NOT NULL, von TEXT, status TEXT NOT NULL DEFAULT 'offen', fortschritt TEXT, ergebnis TEXT, erstellt INTEGER NOT NULL, aktualisiert INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS gehirn_auftrag_uid ON gehirn_auftrag (uid, status);
CREATE TABLE IF NOT EXISTS gehirn_geraet (uid TEXT NOT NULL, geraet TEXT NOT NULL, zuletzt INTEGER NOT NULL, PRIMARY KEY (uid, geraet));
CREATE TABLE IF NOT EXISTS abo_phase (uid TEXT PRIMARY KEY, phase TEXT NOT NULL, seit INTEGER NOT NULL);
