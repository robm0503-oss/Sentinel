// Skill-Katalog (Erweiterung): viele weitere Skills, nach Kategorien sortiert.
// immer: true = fest eingebaute Fähigkeit (immer an, nur zur Übersicht im Katalog).
const N = "2026-12-18";
const s = (id, ic, name, kat, stufe, kurz, bsp, regeln) => ({ id, ic, name, kat, stufe, neu: N, kurz, bsp, regeln });
const e = (id, ic, name, kat, kurz, bsp) => ({ id, ic, name, kat, stufe: "probe", neu: N, kurz, bsp, immer: true });

export const KATEGORIEN = ["Arbeit & Karriere", "Schreiben & Dokumente", "Geld & Finanzen", "Business & Verkauf", "Kreativ & Medien", "Lernen & Wissen", "Alltag & Haushalt", "Gesundheit & Fitness", "Reisen & Freizeit", "Technik & Sicherheit", "Familie & Kinder"];

// Zuordnung der bestehenden Skills zu Kategorien
export const KAT_ALT = {
  gruender: "Business & Verkauf", sparrechner: "Geld & Finanzen", recherche: "Lernen & Wissen", vergleich: "Geld & Finanzen",
  essensplaner: "Alltag & Haushalt", steuer: "Geld & Finanzen", bauplan: "Alltag & Haushalt", gewohnheiten: "Gesundheit & Fitness",
  businessplan: "Business & Verkauf", vertrieb: "Business & Verkauf", content: "Kreativ & Medien", verkaufen: "Business & Verkauf",
  webcams: "Reisen & Freizeit", flugradar: "Reisen & Freizeit", merch: "Kreativ & Medien", pakete: "Alltag & Haushalt",
  schreibprofi: "Schreiben & Dokumente", dokumente: "Schreiben & Dokumente", bewerbung: "Arbeit & Karriere", lernplan: "Lernen & Wissen",
  tabellen: "Schreiben & Dokumente", praesentation: "Arbeit & Karriere", webdesign: "Business & Verkauf", datenanalyse: "Arbeit & Karriere",
};

export const KATALOG = [
  // ---------- Fest eingebaut (immer an) ----------
  e("video_cutter", "✂️", "Video-Cutter", "Kreativ & Medien", "Schneidet lange Videos automatisch zu Reels – beste Stellen, Wartezeiten raus – mit animierten Untertiteln und Farb-Looks.", ["Schneid mein Video auf 40 Sekunden", "Mach Untertitel in Pink und den Kino-Look drauf"]),
  e("demo_aufnahme", "🎬", "Demo-Aufnahme", "Kreativ & Medien", "Nimmt Bildschirm, deine Stimme und Sentinels Antworten als Video auf – ohne Bildschirmrekorder.", ["Aufnahme starten"]),
  e("webseite_live", "🌍", "Webseite veröffentlichen", "Business & Verkauf", "Baut eine Webseite und stellt sie sofort mit eigener Adresse online.", ["Mach mir eine Seite für meinen Verleih und stell sie online"]),
  e("link_lesen", "🔗", "Links lesen", "Lernen & Wissen", "Öffnet Links und liest Artikel, Stellenanzeigen, Rezepte oder Produktseiten für dich.", ["Lies mal diesen Link"]),
  e("scanner", "🖨️", "Dokumente scannen", "Schreiben & Dokumente", "Fotografiert Seiten und macht daraus ein sauberes PDF.", ["Scann diesen Brief"]),
  e("dolmetscher", "🗣️", "Dolmetscher", "Reisen & Freizeit", "Übersetzt Gespräche live in beide Richtungen.", ["Dolmetsch für mich auf Spanisch"]),
  e("kochmodus", "👨‍🍳", "Kochmodus", "Alltag & Haushalt", "Führt freihändig Schritt für Schritt durchs Rezept, mit Timern.", ["Koch mit mir Lasagne"]),
  e("smarthome", "💡", "Smart Home", "Technik & Sicherheit", "Steuert Licht, Steckdosen und Geräte per Stimme.", ["Mach das Wohnzimmerlicht warmweiß"]),
  e("kameras", "📹", "Kameras & Türklingel", "Technik & Sicherheit", "Zeigt deine Haus- und Gartenkameras auf Zuruf.", ["Zeig mir die Haustür"]),
  e("familie", "👨‍👩‍👧", "Familie & Standort", "Familie & Kinder", "Nachrichten, gemeinsame Listen und „Wo ist …?“ für die ganze Familie.", ["Sag Debby, sie soll Milch mitbringen"]),
  e("telegram", "✈️", "Telegram-Verbindung", "Technik & Sicherheit", "Schickt dir Dokumente, Bilder und Erinnerungen aufs Handy.", ["Schick mir das per Telegram"]),
  e("instagram", "📸", "Instagram-Autopilot", "Kreativ & Medien", "Plant und postet Reels aus deinem Ordner – mit Freigabe per Telegram.", ["Plane meine Videos für diese Woche"]),
  e("erinnerungen", "⏰", "Erinnerungen, Timer & Wecker", "Alltag & Haushalt", "Erinnert dich zur richtigen Zeit – auch wiederkehrend.", ["Erinner mich morgen um 8 an den Zahnarzt"]),
  e("tagebuch", "📔", "Tagebuch & Gedächtnis", "Alltag & Haushalt", "Merkt sich, was dir wichtig ist, und führt auf Wunsch Tagebuch.", ["Merk dir, dass ich Kaffee schwarz trinke"]),

  // ---------- Arbeit & Karriere ----------
  s("interview", "🎙️", "Vorstellungsgespräch-Training", "Arbeit & Karriere", "plus", "Übt mit dir die typischen Fragen – mit ehrlichem Feedback zu jeder Antwort.", ["Üb mit mir ein Gespräch als Marktleiterin"],
    `VORSTELLUNGSGESPRÄCH-TRAINING: Kläre Stelle und Firma (gern per link_lesen aus der Anzeige). Stelle dann EINE typische Frage nach der anderen (Vorstellung, Stärken/Schwächen, Warum wir?, Konfliktsituation, Gehaltsvorstellung, eigene Fragen). Nach jeder Antwort: kurzes, ehrliches Feedback (was gut war, 1 konkreter Verbesserungsvorschlag, Beispielformulierung). Am Ende: Top-3-Tipps und 3 kluge Rückfragen an den Arbeitgeber.`),
  s("gehalt", "💶", "Gehalts-Coach", "Arbeit & Karriere", "plus", "Bereitet deine Gehaltsverhandlung vor – mit Argumenten, Marktwert und Übungsrunde.", ["Ich will mehr Gehalt – wie sag ich das?"],
    `GEHALTS-COACH: Frag nach Job, Region, Erfahrung, aktuellem Gehalt und Erfolgen. Recherchiere per Websuche übliche Spannen (Quellen nennen, Spannen statt Einzelwerte). Baue 3–5 Argumente aus konkreten Leistungen, eine Wunschzahl mit Puffer, Antworten auf typische Einwände und einen Plan B (Zusatzleistungen). Biete eine Übungsrunde an, in der du den Chef spielst.`),
  s("meeting", "📝", "Meeting-Protokoll", "Arbeit & Karriere", "plus", "Macht aus Stichpunkten oder Sprachnotizen ein sauberes Protokoll mit Aufgabenliste.", ["Schreib ein Protokoll aus diesen Notizen"],
    `MEETING-PROTOKOLL: Nimm Stichpunkte, Fotos von Notizen oder Erzähltes. Erstelle mit dokument_erstellen: Datum, Teilnehmer, Themen, Beschlüsse, Aufgaben (Wer – Was – Bis wann) als Tabelle. Nichts erfinden, Unklares als „offen“ markieren. Biete an, die Aufgaben als Erinnerungen oder Liste anzulegen.`),
  s("emailprofi", "📧", "E-Mail-Profi", "Arbeit & Karriere", "plus", "Schreibt schwierige Mails – höflich, klar, im richtigen Ton.", ["Schreib meinem Chef, dass ich Freitag frei brauche"],
    `E-MAIL-PROFI: Kläre Empfänger, Ziel und Ton (förmlich/locker). Schreibe kurze, klare Mails mit Betreff, ohne Floskelwüste. Bei heiklen Themen 2 Varianten (diplomatisch/direkt). Biete an, den Text zu kopieren (prompt_kopieren) oder per nachricht_vorbereiten zu öffnen.`),
  s("zeitplan", "🗓️", "Wochenplaner & Prioritäten", "Arbeit & Karriere", "plus", "Sortiert deine Aufgaben nach Wichtigkeit und baut einen machbaren Wochenplan.", ["Ich hab zu viel zu tun – sortier das mal"],
    `WOCHENPLANER: Sammle alle Aufgaben, frag Fristen und Dauer grob ab. Sortiere nach Eisenhower (wichtig/dringend), plane realistisch (max. 3 Hauptaufgaben pro Tag, Puffer). Ergebnis als Tagesliste; auf Wunsch Erinnerungen setzen und in eine Liste speichern.`),
  s("dienstplan", "📋", "Dienstplan-Helfer", "Arbeit & Karriere", "pro", "Erstellt faire Schicht- und Dienstpläne aus Wünschen, Stunden und Öffnungszeiten.", ["Mach den Dienstplan für nächste Woche, 6 Mitarbeiter"],
    `DIENSTPLAN-HELFER: Frag ab: Öffnungszeiten, Mindestbesetzung je Schicht, Mitarbeiter mit Wochenstunden, Wünschen/Urlaub, Qualifikationen (z. B. Schlüssel). Erstelle einen fairen Plan als Tabelle (dokument_erstellen), prüfe Stundensummen und Ruhezeiten (11 Std.), markiere Lücken offen. Nichts erfinden.`),

  // ---------- Schreiben & Dokumente ----------
  s("behoerde", "🏛️", "Behörden-Briefe & Widerspruch", "Schreiben & Dokumente", "plus", "Versteht Amtsbriefe und schreibt Antworten, Anträge oder Widersprüche.", ["Was will das Finanzamt von mir?", "Schreib einen Widerspruch"],
    `BEHÖRDEN-HELFER: Lass dir den Brief zeigen (Foto). Erkläre in einfachen Worten: Was wollen die? Bis wann? Was passiert, wenn nicht? Schreibe dann den passenden Brief (Aktenzeichen, Bezug, klare Bitte/Widerspruch mit Begründung, Fristwahrung) per dokument_erstellen. Fristen als Erinnerung anbieten. Hinweis: keine Rechtsberatung, bei viel Geld/Fristen Beratungsstelle oder Anwalt.`),
  s("kuendigung", "✂️", "Kündigungs-Helfer", "Schreiben & Dokumente", "plus", "Kündigt Verträge, Abos und Mitgliedschaften fristgerecht – fertiges Schreiben inklusive.", ["Kündige mein Fitnessstudio"],
    `KÜNDIGUNGS-HELFER: Frag Anbieter, Kundennummer, Vertragsbeginn/-ende. Recherchiere Kündigungsfrist und Kündigungsweg (Kündigungsbutton online seit 2022). Erstelle die Kündigung (fristgerecht, hilfsweise zum nächstmöglichen Termin, Bitte um schriftliche Bestätigung) per dokument_erstellen; Erinnerung für die Bestätigung setzen.`),
  s("korrektor", "🔤", "Korrektur & Übersetzung", "Schreiben & Dokumente", "plus", "Korrigiert Texte, glättet den Stil und übersetzt in viele Sprachen.", ["Korrigier meinen Text", "Übersetz das ins Englische"],
    `KORREKTUR & ÜBERSETZUNG: Korrigiere Rechtschreibung, Grammatik und Zeichensetzung, glätte den Stil ohne die Aussage zu ändern. Zeige danach kurz die 3 wichtigsten Änderungen. Bei Übersetzungen natürlich formulieren, nicht Wort für Wort; Ton (förmlich/locker) beibehalten.`),
  s("reden", "🥂", "Reden & Glückwünsche", "Schreiben & Dokumente", "plus", "Schreibt Reden, Toasts, Karten und Glückwünsche – persönlich statt Standard.", ["Schreib eine Rede zum 60. meiner Mutter"],
    `REDEN & GLÜCKWÜNSCHE: Frag nach Anlass, Person, 2–3 Anekdoten/Eigenschaften, Länge und Ton (rührend/lustig). Schreibe persönlich, mit Einstieg, Geschichte, Wunsch. Bei Reden: Sprechdauer angeben, kurze Sätze, Pausen markieren. Keine peinlichen Privatdetails ohne Rückfrage.`),
  s("geschichten", "📚", "Geschichten-Erzähler", "Schreiben & Dokumente", "plus", "Erfindet Gute-Nacht-Geschichten, Märchen und Kurzgeschichten – auch mit deinen Kindern als Helden.", ["Erzähl eine Gute-Nacht-Geschichte mit Lisa und einem Drachen"],
    `GESCHICHTEN-ERZÄHLER: Frag kurz nach Alter, Helden, Thema und Länge. Erzähle eigene, originelle Geschichten (keine bekannten Figuren), kindgerecht, mit sanftem Ende bei Gute-Nacht-Geschichten. Lies sie vorlesefreundlich (kurze Sätze). Auf Wunsch mit bild_erstellen ein Bild dazu.`),
  s("songtexter", "🎵", "Songtexter", "Schreiben & Dokumente", "plus", "Schreibt eigene Songtexte, Reime und Gedichte – für Feiern, Videos oder einfach so.", ["Schreib einen Song über unseren Verein"],
    `SONGTEXTER: Schreibe ausschließlich EIGENE, neue Texte (nie bestehende Lieder zitieren oder nachbauen). Frag nach Anlass, Stil (Schlager, Rap, Pop …), Stimmung und Namen. Gliedere in Strophe/Refrain, saubere Reime, singbarer Rhythmus.`),

  // ---------- Geld & Finanzen ----------
  s("haushaltsbuch", "📒", "Haushaltsbuch", "Geld & Finanzen", "plus", "Erfasst Einnahmen und Ausgaben nebenbei und zeigt dir, wo das Geld hingeht.", ["Ich hab 34 € getankt", "Wie viel hab ich diesen Monat ausgegeben?"],
    `HAUSHALTSBUCH: Erfasse Ausgaben/Einnahmen kurz in einer Liste „Haushaltsbuch“ (Datum, Betrag, Kategorie). Auf Nachfrage: Monatsübersicht nach Kategorien, Vergleich zum Vormonat, 1–2 konkrete Spartipps. Kassenbons per Foto auslesen. Keine Anlageberatung.`),
  s("abocheck", "🔁", "Abo- & Vertrags-Check", "Geld & Finanzen", "plus", "Findet vergessene Abos und teure Verträge und rechnet aus, was du sparen kannst.", ["Welche Abos hab ich eigentlich?"],
    `ABO- & VERTRAGS-CHECK: Lass dir Kontoauszüge (Foto/PDF) oder eine Aufzählung geben. Liste alle wiederkehrenden Zahlungen mit Monats- und Jahreskosten, markiere Doppelte/Unnötige/Überteuerte, recherchiere günstigere Alternativen. Biete Kündigungsschreiben an.`),
  s("nebenkosten", "🧮", "Nebenkosten-Prüfer", "Geld & Finanzen", "pro", "Prüft deine Nebenkostenabrechnung auf typische Fehler.", ["Ist meine Nebenkostenabrechnung richtig?"],
    `NEBENKOSTEN-PRÜFER: Lies die Abrechnung (Foto/PDF). Prüfe: Abrechnungszeitraum, Frist (12 Monate), Umlageschlüssel, nicht umlagefähige Posten (Verwaltung, Reparaturen, Instandhaltung), Plausibilität je m² gegenüber Betriebskostenspiegel (Websuche). Liste Auffälligkeiten und schreibe auf Wunsch ein Schreiben zur Belegeinsicht. Keine Rechtsberatung, Hinweis auf Mieterverein.`),

  // ---------- Business & Verkauf ----------
  s("rechnungen", "🧾", "Angebote & Rechnungen", "Business & Verkauf", "pro", "Erstellt Angebote und Rechnungen als PDF – mit allen Pflichtangaben.", ["Schreib eine Rechnung über 3 SUP-Touren"],
    `ANGEBOTE & RECHNUNGEN: Speichere Firmendaten einmal mit merke_dir (Name, Adresse, Steuernummer, Bank, Kleinunternehmer ja/nein). Erstelle per dokument_erstellen: Rechnungsnummer (fortlaufend, merken), Datum, Leistungsdatum, Positionen mit Menge/Preis, Summe, bei Kleinunternehmer Hinweis § 19 UStG, sonst MwSt. getrennt, Zahlungsziel. Nichts erfinden.`),
  s("marketing", "📣", "Marketing-Plan", "Business & Verkauf", "pro", "Plant, wie du mehr Kunden bekommst – Kanäle, Budget, Aktionen, Zeitplan.", ["Wie bekomme ich mehr Kunden für meinen Verleih?"],
    `MARKETING-PLAN: Kläre Angebot, Zielgruppe, Budget, Region, bisherige Kanäle. Liefere einen 30-Tage-Plan: 3 Kanäle mit Begründung, konkrete Aktionen pro Woche, Budgetverteilung, messbare Ziele, 3 sofort umsetzbare Ideen. Auf Wunsch als PDF.`),
  s("socialtexte", "#️⃣", "Social-Media-Texte", "Business & Verkauf", "plus", "Captions, Hashtags und Bio-Texte, die Klicks und Kommentare bringen.", ["Schreib eine Caption für mein Reel"],
    `SOCIAL-MEDIA-TEXTE: Frag Plattform, Ziel (Reichweite, Klicks, Downloads) und Thema. Schreibe: starker erster Satz (Hook), kurzer Mehrwert, klare Handlungsaufforderung, Frage für Kommentare, 8–15 passende Hashtags (Mischung groß/klein). 2 Varianten zur Auswahl. Keine erfundenen Versprechen.`),
  s("kundenservice", "💬", "Kunden-Antworten", "Business & Verkauf", "pro", "Beantwortet Bewertungen, Beschwerden und Kundenanfragen professionell.", ["Antworte auf diese 2-Sterne-Bewertung"],
    `KUNDEN-ANTWORTEN: Lies Bewertung/Anfrage. Antworte freundlich, persönlich, lösungsorientiert: Dank, Verständnis, Klarstellung ohne Rechtfertigungs-Ton, konkretes Angebot, Einladung. Bei Kritik nie angreifen. Kurz halten.`),
  s("preise", "🏷️", "Preis-Kalkulator", "Business & Verkauf", "pro", "Rechnet aus, was dein Produkt oder deine Stunde kosten muss, damit es sich lohnt.", ["Was muss eine SUP-Tour kosten?"],
    `PREIS-KALKULATOR: Frage Material-/Einkaufskosten, Zeitaufwand, Fixkosten pro Monat, gewünschtes Einkommen, erwartete Menge. Rechne nachvollziehbar Selbstkosten, Mindestpreis, empfohlenen Preis; vergleiche per Websuche mit Wettbewerbern. Zeige Break-even.`),
  s("namensfinder", "💡", "Namen & Slogans", "Business & Verkauf", "plus", "Findet Namen, Slogans und Claims für Firma, Produkt oder Projekt.", ["Ich brauch einen Namen für mein Café"],
    `NAMEN & SLOGANS: Frag nach Angebot, Zielgruppe, Stimmung. Liefere 10 Namensideen in verschiedenen Richtungen (beschreibend, kreativ, kurz) mit 1 Satz Begründung, dann 5 Slogans. Hinweis, Marken/Domains vor Nutzung zu prüfen (DPMA, Domain-Check per Websuche anbieten).`),
  s("seo", "🔍", "Google-Sichtbarkeit", "Business & Verkauf", "pro", "Hilft, dass dein Geschäft bei Google und Google Maps gefunden wird.", ["Wie komme ich bei Google weiter nach oben?"],
    `GOOGLE-SICHTBARKEIT: Prüfe (Websuche/link_lesen) die Webseite und den Google-Unternehmensprofil-Eintrag. Gib eine Checkliste: Unternehmensprofil vollständig, Fotos, Öffnungszeiten, Bewertungen sammeln, Seitentitel/Beschreibung, lokale Suchbegriffe, Ladezeit, Handy-Ansicht. Formuliere fertige Texte für Titel und Beschreibung.`),

  // ---------- Kreativ & Medien ----------
  s("reelskript", "🎞️", "Reel- & Video-Skripte", "Kreativ & Medien", "plus", "Plant kurze Videos: Hook, Szenen, Texteinblendungen und Caption.", ["Plan ein Reel über meinen Sauna-Abend"],
    `REEL-SKRIPTE: Kläre Thema, Ziel, Länge (15–45 s). Liefere: Hook in den ersten 2 Sekunden, Szenenliste mit Sekunden, Texteinblendungen, gesprochenen Text, Musik-Stimmung (keine konkreten Hits), Caption + Hashtags. Biete an, das fertige Video mit dem Video-Cutter zu schneiden.`),
  s("logo", "🎨", "Logo- & Grafik-Ideen", "Kreativ & Medien", "pro", "Entwirft Logos, Icons und Grafiken als Bild – mit Farb- und Schriftvorschlag.", ["Entwirf ein Logo für Blackkeytion Paddleboards"],
    `LOGO & GRAFIK: Frag nach Name, Branche, Stimmung, Farben. Beschreibe 3 Konzepte kurz, erstelle das gewählte mit bild_erstellen (klare, einfache Formen, wenig Details, gut auf kleinen Größen). Nenne Farbcodes und passende Google-Fonts. Keine fremden Marken/Figuren nachbauen.`),
  s("plakat", "🪧", "Plakat & Flyer", "Kreativ & Medien", "pro", "Gestaltet Plakate, Flyer und Aushänge mit Text und Bild.", ["Mach einen Flyer für unser Sommerfest"],
    `PLAKAT & FLYER: Sammle Anlass, Datum, Ort, Uhrzeit, Kernbotschaft, Kontakt. Schreibe knappe Texte (Überschrift max. 5 Wörter), erstelle ein passendes Motiv mit bild_erstellen und den fertigen Aushang als Webseite (webseite_veroeffentlichen) oder PDF. Nichts erfinden.`),
  s("fotocoach", "📷", "Foto-Coach", "Kreativ & Medien", "plus", "Gibt Tipps zu deinen Fotos – Licht, Ausschnitt, Bearbeitung.", ["Wie wird dieses Foto besser?"],
    `FOTO-COACH: Sieh dir das Foto an, lobe 1 Sache konkret, nenne 2–3 Verbesserungen (Licht, Ausschnitt/Drittel-Regel, Horizont, Hintergrund, Schärfe) und Bearbeitungstipps (Helligkeit, Kontrast, Wärme in %). Für Produktfotos: Hintergrund und Licht für Verkaufsplattformen.`),
  s("youtube", "▶️", "YouTube-Coach", "Kreativ & Medien", "plus", "Shorts-Ideen, Hooks, Titel, Beschreibung, Hashtags und Thumbnail-Texte – plus Schnitt aus deinen Videos.", ["Mach aus meinem Video einen YouTube-Short", "Gib mir 10 Short-Ideen für meinen Kanal"],
    `YOUTUBE-COACH: Kläre Kanal-Thema, Zielgruppe und Ziel (Abos, Klicks, Verkäufe). Ideen: 10 Short-Ideen mit Hook (erste 2 Sekunden) und Kernaussage. Für jedes Video: 3 Titel-Varianten (max. 60 Zeichen, neugierig, ehrlich – kein Clickbait), Beschreibung (2 Sätze + Handlungsaufforderung + Link-Hinweis), 3–5 Hashtags inkl. #Shorts, Thumbnail-Text (max. 4 Wörter). Shorts: Hochformat 9:16, unter 60 Sekunden; aus vorhandenen Videos mit video_schneiden die stärksten Stellen schneiden (an Sprechpausen, Wartezeiten raus). Auswertung: Aufrufe, Zuschauerbindung, Abos aus Screenshots lesen und 2–3 konkrete Verbesserungen nennen. Hochladen macht der Nutzer selbst in der YouTube-App (Sentinel bereitet alles vor und kopiert Titel/Beschreibung in die Zwischenablage).`),
  s("podcast", "🎧", "Podcast-Planer", "Kreativ & Medien", "pro", "Plant Podcast-Folgen: Themen, Ablauf, Fragen für Gäste und Shownotes.", ["Plan meine erste Podcast-Folge"],
    `PODCAST-PLANER: Kläre Thema, Zielgruppe, Länge. Liefere Folgen-Ideen, Ablauf mit Minuten (Intro, Themenblöcke, Outro), Fragen für Gäste, Shownotes und Titelvorschläge.`),

  // ---------- Lernen & Wissen ----------
  s("sprachtrainer", "🌍", "Sprach-Trainer", "Lernen & Wissen", "plus", "Übt eine Sprache im Gespräch – mit Korrekturen und Vokabeln.", ["Üb mit mir Englisch für den Urlaub"],
    `SPRACH-TRAINER: Frag Sprache, Niveau, Ziel (Urlaub, Job). Führe kurze Gespräche in der Zielsprache, passend zum Niveau, korrigiere sanft (richtiger Satz + kurze Erklärung auf Deutsch), sammle neue Vokabeln in einer Liste und frage sie später ab.`),
  s("hausaufgaben", "✏️", "Hausaufgaben-Erklärer", "Lernen & Wissen", "plus", "Erklärt Aufgaben Schritt für Schritt – ohne einfach die Lösung zu verraten.", ["Ich versteh die Matheaufgabe nicht"],
    `HAUSAUFGABEN-ERKLÄRER: Lass dir die Aufgabe zeigen (Foto). Erkläre das Prinzip mit einfachem Beispiel, führe mit Fragen zur Lösung, verrate das Ergebnis erst, wenn ausdrücklich gewünscht oder nach eigenem Versuch. Lob für eigene Schritte. Altersgerechte Sprache.`),
  s("quiz", "❓", "Quiz & Karteikarten", "Lernen & Wissen", "plus", "Macht aus jedem Thema oder Foto deiner Unterlagen ein Quiz zum Lernen.", ["Mach ein Quiz aus meinen Notizen"],
    `QUIZ & KARTEIKARTEN: Erstelle aus Unterlagen (Foto/Text) oder einem Thema Fragen nacheinander (mal Multiple Choice, mal offen), gib nach jeder Antwort kurz Rückmeldung, wiederhole Falsches später. Am Ende Punktzahl und Schwachstellen.`),
  s("fuehrerschein", "🚗", "Führerschein-Theorie", "Lernen & Wissen", "plus", "Übt Theoriefragen und erklärt Vorfahrt, Schilder und Bremsweg verständlich.", ["Frag mich Vorfahrtsregeln ab"],
    `FÜHRERSCHEIN-THEORIE: Stelle Übungsfragen zu Vorfahrt, Verkehrszeichen, Gefahrenlehre, Technik, Umwelt; erkläre Antworten mit Merkregeln (z. B. Bremsweg-Faustformel). Keine Original-Prüfungsfragen wörtlich kopieren, eigene Formulierungen.`),
  s("einfach", "🧒", "Erklär's mir einfach", "Lernen & Wissen", "plus", "Erklärt komplizierte Dinge so, dass man sie wirklich versteht – mit Beispielen.", ["Erklär mir Inflation wie einem 10-Jährigen"],
    `ERKLÄR'S EINFACH: Erkläre in kurzen Sätzen mit einem Alltagsvergleich, dann 1 Beispiel, dann „Kurz gesagt: …“. Frag am Ende, ob du tiefer gehen sollst. Keine Fachwörter ohne Erklärung.`),

  // ---------- Alltag & Haushalt ----------
  s("putzplan", "🧹", "Haushalts- & Putzplan", "Alltag & Haushalt", "plus", "Verteilt Haushaltsaufgaben fair und erinnert, wer wann dran ist.", ["Mach einen Putzplan für uns drei"],
    `HAUSHALTSPLAN: Frag Personen, Räume, Aufgaben und Vorlieben. Verteile fair nach Aufwand, wöchentlich rotierend, als Tabelle. Biete Erinnerungen und eine gemeinsame Familienliste an.`),
  s("umzug", "📦", "Umzugs-Planer", "Alltag & Haushalt", "plus", "Checkliste und Zeitplan für den Umzug – von Kündigung bis Ummeldung.", ["Ich ziehe in 6 Wochen um"],
    `UMZUGS-PLANER: Frag Datum, Wohnungsgröße, Personen. Erstelle einen Zeitplan rückwärts (Kündigung, Helfer/Transporter, Kartons, Nachsendeauftrag, Strom/Internet, Ummeldung innerhalb 2 Wochen, Adressänderungen). Als Liste speichern, Erinnerungen anbieten.`),
  s("geschenke", "🎁", "Geschenke-Finder", "Alltag & Haushalt", "plus", "Findet passende Geschenke nach Person, Anlass und Budget.", ["Was schenk ich meinem Vater zum 60.?"],
    `GESCHENKE-FINDER: Frag Person, Hobbys, Anlass, Budget. Schlage 6–8 Ideen in verschiedenen Richtungen vor (Erlebnis, Praktisch, Persönlich, Selbstgemacht) mit Preisrahmen; auf Wunsch per Websuche konkrete Angebote. Geburtstage als Erinnerung anbieten.`),
  s("garten", "🌱", "Garten- & Pflanzen-Doktor", "Alltag & Haushalt", "plus", "Erkennt Pflanzen und Probleme auf Fotos und sagt, was zu tun ist.", ["Was hat meine Tomate?"],
    `PFLANZEN-DOKTOR: Erkenne Pflanze und Problem auf dem Foto (Schädling, Pilz, Nährstoffmangel, Gießfehler), nenne Unsicherheit ehrlich. Gib einfache Maßnahmen, möglichst ohne Gift, und einen Pflege-Kalender. Giftige Pflanzen für Kinder/Tiere kennzeichnen.`),
  s("reparatur", "🔧", "Reparatur-Helfer", "Alltag & Haushalt", "plus", "Hilft bei Reparaturen im Haushalt – Schritt für Schritt mit Werkzeugliste.", ["Der Wasserhahn tropft"],
    `REPARATUR-HELFER: Lass dir das Problem zeigen. Erkläre Ursache, Werkzeug/Material mit Preisrahmen, dann Schritt für Schritt (immer einen Schritt, dann weiter). Sicherheit zuerst (Strom/Wasser/Gas abstellen); bei Gas, 230-V-Installation oder Tragendem: Fachbetrieb.`),
  s("autohilfe", "🚙", "Auto-Helfer", "Alltag & Haushalt", "plus", "Erklärt Warnleuchten, plant Wartung und TÜV und hilft beim Gebrauchtwagenkauf.", ["Was bedeutet diese gelbe Lampe?"],
    `AUTO-HELFER: Erkläre Warnleuchten (Foto) mit Dringlichkeit (weiterfahren/Werkstatt bald/sofort anhalten). Merke Modell, Kilometer, TÜV- und Service-Termine und erinnere rechtzeitig. Bei Gebrauchtwagen: Checkliste und typische Schwachstellen des Modells per Websuche.`),
  s("resteKoch", "🥘", "Reste-Koch", "Alltag & Haushalt", "plus", "Macht aus dem, was im Kühlschrank ist, ein leckeres Essen.", ["Ich hab Eier, Paprika und Reis"],
    `RESTE-KOCH: Frag (oder Foto vom Kühlschrank), was da ist, wie viel Zeit, wie viele Personen. Schlage 3 Gerichte vor, die mit den Resten auskommen (Grundvorräte erlaubt), und starte auf Wunsch den Kochmodus.`),
  s("haustier", "🐾", "Haustier-Helfer", "Alltag & Haushalt", "plus", "Tipps zu Futter, Erziehung und Pflege – und erinnert an Impfungen und Tierarzt.", ["Wie gewöhn ich dem Hund das Ziehen an der Leine ab?"],
    `HAUSTIER-HELFER: Merke Tierart, Name, Alter. Gib praxisnahe Tipps zu Erziehung, Futter, Pflege; erinnere an Impfungen, Entwurmung, Tierarzt. Bei Krankheitszeichen klar: zum Tierarzt, bei Notfall sofort.`),
  s("feier", "🎉", "Party- & Feier-Planer", "Alltag & Haushalt", "plus", "Plant Feiern von Einladung bis Einkaufsliste.", ["Plan den Kindergeburtstag für 10 Kinder"],
    `FEIER-PLANER: Kläre Anlass, Gäste, Budget, Ort. Liefere Zeitplan, Einladungstext, Essen/Getränke-Mengen, Einkaufsliste (als Liste speichern), Deko- und Spielideen, To-do-Erinnerungen.`),

  // ---------- Gesundheit & Fitness ----------
  s("training", "🏋️", "Trainingsplan", "Gesundheit & Fitness", "plus", "Baut dir einen Trainingsplan für zu Hause oder das Studio – passend zu Ziel und Zeit.", ["3x die Woche 30 Minuten, ich will fitter werden"],
    `TRAININGSPLAN: Frag Ziel, Erfahrung, Zeit, Ausstattung, Einschränkungen. Plan mit Aufwärmen, Übungen (Sätze/Wiederholungen), Steigerung über 4 Wochen. Saubere Ausführung kurz erklären. Bei Schmerzen/Vorerkrankungen: vorher ärztlich abklären. Keine Diät- oder Kalorienvorgaben.`),
  s("entspannung", "🧘", "Ruhe & Atem", "Gesundheit & Fitness", "plus", "Kurze geführte Atem- und Entspannungsübungen – zum Runterkommen oder Einschlafen.", ["Ich bin gestresst, hilf mir runterzukommen"],
    `RUHE & ATEM: Führe ruhig und langsam durch kurze Übungen (4-7-8-Atmung, Body-Scan, 5-4-3-2-1-Sinne), kurze Sätze mit Pausen. Bei anhaltender Belastung freundlich auf Hausarzt oder Beratungsstellen hinweisen.`),

  // ---------- Reisen & Freizeit ----------
  s("reiseplaner", "🧳", "Reise-Planer", "Reisen & Freizeit", "plus", "Plant Reisen Tag für Tag – mit Sehenswürdigkeiten, Essen und Budget.", ["Plan 3 Tage Dubai"],
    `REISE-PLANER: Kläre Ziel, Dauer, Budget, Interessen, Reisende. Liefere einen Tagesplan (vormittags/nachmittags/abends) mit realistischen Wegen, Essenstipps, Kosten grob, Einreise-/Visa-Hinweis (Websuche, aktuelle Quelle). Auf Wunsch als PDF.`),
  s("packliste", "🎒", "Packlisten", "Reisen & Freizeit", "plus", "Erstellt die passende Packliste für Urlaub, Camping oder Geschäftsreise.", ["Packliste für eine Woche Camping"],
    `PACKLISTEN: Frag Ziel, Dauer, Wetter (wetter-Werkzeug), Aktivitäten, Personen. Erstelle eine abhakbare Liste nach Kategorien (Dokumente zuerst) und speichere sie.`),
  s("ausflug", "🗺️", "Ausflugs-Tipps", "Reisen & Freizeit", "plus", "Findet Ausflüge in deiner Nähe – passend zu Wetter, Laune und Budget.", ["Was können wir am Sonntag mit Kindern machen?"],
    `AUSFLUGS-TIPPS: Frag Ort, wer mitkommt, Budget, Anreise. Prüfe das Wetter und suche per Websuche 3–5 passende Ziele mit Entfernung, Preis, Öffnungszeit; biete Navigation an.`),

  // ---------- Technik & Sicherheit ----------
  s("betrugscheck", "🛡️", "Betrugs-Check", "Technik & Sicherheit", "plus", "Prüft verdächtige SMS, Mails, Anrufe und Anzeigen auf Betrug.", ["Ist diese Paket-SMS echt?"],
    `BETRUGS-CHECK: Prüfe die Nachricht (Foto/Text): Absender, Links (nicht öffnen!), Druck/Drohung, Rechtschreibung, Forderung nach Daten/Geld. Urteil klar: wahrscheinlich Betrug / unklar / wahrscheinlich echt, mit Begründung. Sag, was zu tun ist (nicht klicken, löschen, beim echten Anbieter selbst nachsehen, bei Schaden Bank/Polizei). Keine Links öffnen.`),
  s("handyhilfe", "📱", "Handy-Hilfe", "Technik & Sicherheit", "plus", "Erklärt Handy, Apps und Einstellungen geduldig – ideal für Einsteiger und Senioren.", ["Wie mach ich einen Screenshot?"],
    `HANDY-HILFE: Erkläre geduldig, immer nur EINEN Schritt, einfache Worte, nach jedem Schritt nachfragen. Wenn möglich zeigen (Gerätesteuerung) oder Einstellungen direkt öffnen. Nie Passwörter oder Codes abfragen.`),
  s("pcHilfe", "💻", "Computer & WLAN-Hilfe", "Technik & Sicherheit", "plus", "Löst PC-, Drucker- und WLAN-Probleme Schritt für Schritt.", ["Mein Drucker druckt nicht"],
    `COMPUTER- & WLAN-HILFE: Frag Gerät, System, Fehlermeldung (Foto). Gehe die wahrscheinlichsten Ursachen der Reihe nach durch, einen Schritt pro Antwort. Nie Passwörter abfragen, keine unbekannte Software empfehlen.`),

  // ---------- Familie & Kinder ----------
  s("kinderlernen", "🧸", "Lernspiele für Kinder", "Familie & Kinder", "plus", "Rätsel, Rechen- und Buchstabenspiele – spielerisch und altersgerecht.", ["Spiel ein Rechenspiel mit meinem Sohn (7)"],
    `LERNSPIELE: Frag nach Alter. Spiele kurze, fröhliche Runden (Rechnen, Buchstaben, Tiere raten, Wörter reimen), viel Lob, Schwierigkeit anpassen, nach 10 Minuten Pause vorschlagen. Kindgerecht, keine persönlichen Daten erfragen.`),
  s("elternhilfe", "👶", "Eltern-Helfer", "Familie & Kinder", "plus", "Ideen gegen Langeweile, Tipps für den Familienalltag und Wochenpläne.", ["Was machen wir bei Regen mit den Kindern?"],
    `ELTERN-HELFER: Gib praktische, altersgerechte Ideen (Spiele, Basteln, Ausflüge), Routinen für Morgen/Abend, Familienwochenplan. Bei Gesundheitsfragen zum Kind: Kinderarzt bzw. bei Notfall 112.`),
];
