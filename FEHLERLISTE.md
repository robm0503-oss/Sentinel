# Sentinel – Fehler- und Wunschliste aus dem Testbetrieb

Robsen schickt tagsüber alles rein, abends wird gefixt und gesammelt hochgeladen.

## Offen (für heute Abend)
- 24.11. Sentinel als Standard-Assistent: Eintrag als Assistent-App (Intent ASSIST / VoiceInteractionService), damit langes Drücken der Ein/Aus-Taste bzw. Wischen aus der Ecke Sentinel startet und er sofort zuhört – auch aus anderen Apps. Store-konform. Einrichtungsschritt „Als Assistent einstellen“ mit Knopf zu den Android-Einstellungen.
- 26.11. Einstellungen smarter: Kachel-Optik wie die Übersicht „Was ich kann“. Jede Kachel (Telegram, Apotheke, Stimme, Abo, Erinnerungen …) zeigt nur Icon + Name + Kurzstatus; antippen öffnet sie zum Bearbeiten, Rest bleibt zu.
- 28.11. Wochen-Essensplaner (Vorbild App „mise“, Robsen-Video): Ablauf wie im Video: 1. „Wo gehst du einkaufen?“ 2. Sentinel holt das aktuelle Prospekt dieses Markts 3. plant mit dem Wochenbudget aus den Prospekt-Angeboten die Woche. Sentinel fragt im Gespräch ab – Supermarkt (Aldi/Lidl/Edeka/Rewe/Kaufland/Penny/Netto…), an welchen Tagen gekocht wird, Wochenbudget, worauf Lust (schnell, kalorienarm, Familie, Proteinreich, Fakeaway…), Ernährungsform (vegetarisch/vegan…), Abneigungen, Geräte (Airfryer, Ofen, Thermomix…), Personenzahl. Ergebnis: Wochenplan mit Gericht pro Tag, Kochzeit, Portionen, geschätzter Preis pro Gericht, Rezept mit Zutaten/Zubereitung + Makros (kcal/Eiweiß/KH/Fett), daraus automatisch Einkaufsliste nach Abteilungen (Obst & Gemüse, Kühlregal …) zum Abhaken/Teilen (Telegram/WhatsApp). Gericht tauschen per Zuruf („Mittwoch lieber was mit Hähnchen“), „als gekocht markieren“ + Bewertung → lernt Vorlieben. Vorlieben werden gemerkt (nur einmal abfragen). Teil des Pakets Fitness- & Ernährungs-Coach (ab Plus). Preise/Angebote: Sentinel sucht per Websuche die aktuellen Wochenangebote/Prospekte des gewählten Markts (Wohnort-PLZ) und plant die Gerichte um die Angebote herum („Hähnchen diese Woche bei Lidl im Angebot“); Angebotspreise echt, Rest als „ca.“. Später echte Prospektdaten per Lizenz (kaufDA/Bonial, Marktguru) – siehe Wünsche.
- 02.12. Dolmetscher: Sprache automatisch erkennen (Robsen in Mexiko). Jetzt muss die Fremdsprache vorher feststehen. Neu: Gegenüber spricht irgendeine Sprache → Sentinel erkennt sie selbst, übersetzt auf Deutsch, Robsens Antwort automatisch zurück in diese Sprache (Gesprächsmodus hin und her). Technik: Android-Spracherkennung braucht eine feste Sprache → Audio aufnehmen und serverseitig mit Spracherkennung inkl. Sprach-Erkennung (z. B. Whisper-API) auswerten, oder auf neueren Androids die eingebaute Spracherkennung mit Auto-Sprache nutzen. Auch: Text/Schild/Speisekarte per Foto → Sprache erkennen + übersetzen.
- Absturz-Ursache 1.88: wartet auf ersten Absturzbericht per Telegram (Wächter seit 1.90)

## Wünsche (größer, nicht für die Abend-Runde)
- 05.12. Ideenliste Robsen (per Sprache, aus Mexiko):
  - Öffentliche Webcams in der Nähe: „Zeig mir die nächste Kamera“ → offizielle Stadt-/Strand-/Hafen-/Verkehrs-Webcams aus Verzeichnissen, auf Karte/Livebild. Nur öffentliche Webcams, nie private/ungesicherte Kameras.
  - Gesichtserkennung mit Gesichtsscan: Sentinel erkennt seinen Besitzer (Entsperren/Bestätigen über Android-Biometrie), Begrüßung nur für ihn.
  - Fingerabdruck-Scan: Bestätigung per Fingerabdruck (Android BiometricPrompt), z. B. für sensible Aktionen/Einstellungen.
  - Ingenieurs-Skizzen erstellen: technische Skizzen/Zeichnungen per Sprache (z. B. Maße, Bauteile, Grundriss) als Bild/PDF.
  - Flightradar: „Was fliegt da gerade über mir?“ / Flug verfolgen (Flugnummer → Status, Position, Ankunft).
  - Businesspläne erstellen (Aufbau, Zahlen, Finanzplan) als Dokument.
  - Sentinel als Vertriebsleiter / Business-Assistent für eigene Firma oder Nebengewerbe: Kunden, Angebote, Nachfassen, Termine, Umsätze, To-dos – „steuert das Business“.
  - Webseiten bauen: per Gespräch eine Website erstellen (z. B. für Firma/Nebengewerbe/Verein: Texte, Bilder, Kontakt, Preise), Vorschau in der App, Änderungen per Zuruf („Farbe blauer“, „Öffnungszeiten ändern“), veröffentlichen mit eigenem Link (z. B. über Cloudflare Pages), später eigene Domain. Passt zum Business-Assistenten (ab Plus/Business).
  - KI-Agenten für eigene Business-Ideen: Sentinel setzt eine Idee Schritt für Schritt um, z. B. eBay-Shop aufbauen – Robsen schickt einfach Produktfotos an Sentinel oder per Telegram → Sentinel erkennt das Produkt (Marke, Modell, Zustand) und erstellt daraus Titel, Beschreibung, Preis (Vergleich per Websuche), Kategorie → fertige CSV-Datei für den eBay-Massen-Upload (Seller Hub, Vorlage „Angebote erstellen“), später Bestand/Preise per CSV aktualisieren. Ausbaustufe: Shop direkt verbinden (eBay-Login per OAuth, eBay Sell/Inventory-API; braucht eBay-Entwicklerkonto + App-Freigabe) → Angebote gehen ohne CSV direkt online; vor dem Einstellen zeigt Sentinel die Angebote zur Bestätigung („10 Angebote fertig – einstellen?“), da öffentlich + eBay-Gebühren. Weitere Agenten: Etsy/Kleinanzeigen/Amazon, Social-Media-Posts, Kundenanfragen beantworten. Läuft als Aufgabe im Hintergrund mit Zwischenstand per Telegram. Ab Plus/Business.
  - Eigenes Merch erstellen & verkaufen: Sentinel entwirft per Gespräch eigene Designs (Sticker, T-Shirts, Tassen, Hoodies – z. B. Logo/Spruch für Blackkeytion), Mockup-Vorschau, dann Print-on-Demand-Shop verbinden (Printful/Printify/Spreadshirt/Redbubble – Druck + Versand übernimmt der Anbieter, kein Lager) oder Druckdatei für eigene Sticker-Druckerei. Angebote auch in eBay/Etsy-Agent. Nur eigene Designs – keine Marken, Logos oder bekannten Figuren (Urheber-/Markenrecht). Vor dem Veröffentlichen Bestätigung.
  - Paket-Tracking: Sendungsnummer oder Versandmail → wann kommt das Paket, Meldung bei Zustellung.
- Noch offen: Health Connect (Samsung Health/Google Fit: Schlaf, Puls) · Sentinel teilen / NFC-Übergabe · WhatsApp Business als Plus-Funktion (Cloud-API, Meta-Verifizierung, Kosten pro Nachricht) · Homescreen-Widget · Pakete vom Server nachladen · Video-KI voll automatisch · Preisvergleich mit echter Prospekt-Datenquelle (Lizenz/Partner) statt Websuche
- Neuheiten-Regel: Bei jeder neuen Funktion APP_VERSION erhöhen und in NEUHEITEN eintragen → Sentinel fragt beim nächsten Öffnen „Möchtest du meine neuen Funktionen kennenlernen?“

## Erledigt
- 26.11. (1.94) Gesperrte Pakete (Gratis/Basis): Sentinel liefert Paket-Inhalte (z. B. Ernährungsplan) nicht mehr, sondern sagt kurz „gehört zum Paket …, ab Plus dabei – Abos zeigen?“ (Robsen-Wunsch, spart Tokens und verkauft)
- 26.11. (1.92) „Keine Antwort“ beim Ernährungsplan: Ursache = Antwortlänge (Gratis max. 1000 Tokens, Plan wurde mitten im Werkzeugaufruf abgeschnitten). Fix: Limit Gratis 2000 / Basis 3000, abgeschnittene Antworten → automatisch kürzere Fassung holen (zählt nicht), Längen-Hinweis je Abo im Prompt
- 24.11. (v83, Store 1.91): „Was ich kann“ kompakt – Kästchen pro Fähigkeit, sortiert nach Gratis / Basis / Plus (Pakete) / Pro / Business, eigenes Abo markiert, ohne „Neu in Version“ · 💬-Knopf oben + Einstellung: Text auf dem Display ein/aus · Gezeigte Übersicht + „Was möchtest du einrichten?“ landen im Verlauf (kein „hab ich nicht gezeigt“ mehr) · Behauptete Aktionen ohne Werkzeug → einmal automatisch nachfassen (ausführen oder ehrlich sagen) · alte Fragen nicht nochmal beantworten (Regel seit v82)
- 23.11. (v82, Store 1.89) nach Google-Entfernung („stürzt nach dem Öffnen ab“): Absturz-Wächter (Stacktrace + Gerät + Android-Version → Server → Telegram an Robsen), Spracherkennung/Sprachausgabe/Start abgesichert (keine Abstürze mehr durch Fehler in Rückrufen), WLAN-Hardware optional · Jede Frage zählt, gratis nur Name & Wohnort (Server) · Ausreden lassen: 2 s Wartezeit nach Satzende, Einstellung „Ich spreche mit Pausen“ (3 s) · Korrekturen ersetzen alte Infos inkl. Terminen · keine ungefragten Wiederholungen (Wetter, Rezept per Telegram)
- 18.11. abends (v81, Store 1.88): Antworten als Text/Untertitel (abschaltbar) · Antippen während Sentinel spricht = sofort still · Telegram-Assistent in den Einstellungen (BotFather öffnen, Token einfügen, Chat-ID automatisch + Begrüßung) · Gratis beim Kennenlernen nur noch fürs Kennenlernen/Einrichten (fremde Themen per [extra] oder Nutz-Werkzeug zählen normal, Server)
- 17./18.11. nachts – **v80 „Was die Großen können“** (Store 1.87):
  - Update-Ansage: nach jedem Update fragt Sentinel, ob man die neuen Funktionen kennenlernen will, zählt sie auf und fragt „Was möchtest du davon einrichten?“
  - Anrufen (Telefon-App mit Nummer), WhatsApp/SMS fertig vorschreiben
  - Radio (tausende Sender, radio-browser.info), leiser beim Sprechen
  - Morgen-Briefing zur Wunschzeit (sonst per Telegram)
  - Live-Dolmetscher Deutsch ↔ ~25 Sprachen (hört ohne Weckwort, spricht in der Fremdsprache)
  - Schrittzähler (Handy-Sensor, neue Berechtigung „Körperliche Aktivität“)
  - Ernährung & Körper: Kalorien/Protein/KH/Fett per Zuruf oder Foto, Wasser, Gewicht, Ziele, Fasten-Timer
  - Wiederkehrende Erinnerungen (stündlich mit Zeitfenster, täglich, werktags, wöchentlich) → Trink-/Pausen-Erinnerung
  - Sprach-Tagebuch (privat, auf dem Gerät)
  - MHD-Wächter privat + Laden (Warnung + Telegram)
  - Ablage: Verträge, Versicherungen, Garantien, Belege (mit Foto als PDF)
  - Dokumenten-Scanner: Foto → PDF, mehrseitig
  - Kühlschrank-Koch, Hausaufgabenhilfe, Kassenzettel → Haushaltsbuch, Pflanzen-Doktor
  - Neue Pakete ab Plus: Fitness- & Ernährungs-Coach Pro, Sparfuchs (Preisvergleich per Websuche), Einzelhandel MHD & Abschriften, Spiele & Quiz, Schlaf & Entspannung, Geburtstage & Geschenke, Reise-Organizer, Verträge & Kündigungen
- 17.11. abends: Kopieren in die Zwischenablage über Android (prompt_kopieren), Notlösung Eingabefeld; Tageslimits (z. B. Bilder) zählen nicht mehr als Fehler (v79, Store 1.86 – eingereicht)
- 17.11. Piepton beim Zuhören (v74, Store 1.73)
- 17.11. „Da kam gerade keine Antwort an“ bei schwierigen Fragen im Gratis-Modus (v75)
- 17.11. Gratisfragen zählten jeden Zwischenschritt mit (v76 + Server)
- 17.11. Fragen-Zähler oben links (v77)
- 17.11. Antwortet „einen Tick zu langsam“ → 1 s statt 1,6 s Wartezeit, Antwortzeit im Protokoll (v78, Store 1.77 – in Prüfung)
