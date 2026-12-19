# GeoBingo – Netlify + Supabase

Die Seite läuft auf **Netlify** (statische Seite + Netlify Functions). Die Spiellogik steckt in `netlify/functions/game.js`, die Räume liegen in der Supabase-Tabelle `rooms`. Du brauchst nur die vier Umgebungsvariablen aus der alten Version – es ändert sich nichts an deiner Einrichtung.

```
index.html                   Oberfläche (Start, Lobby, Weltkarte + Street View, Voting, Ergebnis)
netlify/functions/game.js    Spiellogik (Räume, Karten, Voting, Punkte, Geheimhaltung)
netlify/functions/config.js  öffentliche Werte für den Browser (/api/config)
supabase/schema.sql          Tabelle rooms (Browser-Zugriff gesperrt)
netlify.toml                 Netlify-Konfiguration (kein Build-Schritt nötig)
tests/                       npm test (benötigt: npm i jsdom)
```

## Einrichtung
1. **Supabase:** SQL Editor → New query → Inhalt von `supabase/schema.sql` → Run. (Löscht alte Räume im alten Format, das ist gewollt.)
2. **GitHub:** Alle Dateien in dein Repository hochladen – `index.html`, `netlify.toml`, Ordner `netlify` und `supabase` müssen im **Hauptverzeichnis** liegen. `.env` nie hochladen.
3. **Netlify:** Das Repository per **Add new site → Import an existing project → GitHub** verbinden (Build command leer, Publish directory `.`). Ein Drag&Drop-Upload funktioniert für Functions **nicht**.
4. **Netlify → Site configuration → Environment variables** (Namen exakt so):

| Variable | Wert |
|---|---|
| `SUPABASE_URL` | `https://rcqwhrxwbyuhiezdovlc.supabase.co` |
| `SUPABASE_ANON_KEY` | öffentlicher Key (anon / Publishable) |
| `SUPABASE_SERVICE_KEY` | **geheimer** Key (service_role / Secret) – nur hier, nie im Code |
| `MAPILLARY_TOKEN` | Mapillary Client Token (beginnt mit `MLY\|`) |

5. **Deploys → Trigger deploy → Deploy project without cache** (nach dem Eintragen der Variablen zwingend).

## Prüfen
**Schnelltest (10 Sekunden):** Öffne in einem **neuen Browser-Tab** `https://DEINE-SEITE.netlify.app/.netlify/functions/config`.
- Du siehst Text wie `{"ready":true,...}` oder `{"ready":false,"missing":[...]}` → die Functions laufen, nur die Variablen müssen noch stimmen.
- Du siehst „Page not found“ (404) → die Functions wurden nicht deployt (siehe unten).
- Du siehst eine Login-/Passwortseite → die Seite ist bei Netlify geschützt (siehe unten).

Die Startseite muss **„Server bereit ✓“** zeigen, sonst steht dort der Grund:

| Anzeige | Ursache / Lösung |
|---|---|
| Netlify Functions nicht gefunden (HTTP 404) | Der Ordner `netlify/functions/` (mit `game.js` und `config.js`) fehlt im GitHub-Repository oder liegt in einem Unterordner. Beim Hochladen auf GitHub müssen **Ordner** mitgenommen werden, nicht nur Einzeldateien. In Netlify unter *Deploys → (letzter Deploy) → Functions* müssen `game` und `config` stehen. |
| Netlify blockiert die Anfrage (HTTP 401/403) | Die Seite ist privat/geschützt. Öffne sie direkt unter ihrer Adresse in einem neuen Tab, nicht in der Vorschau im Netlify-Dashboard (dort werden Login-Cookies oft blockiert). Für Freunde: *Site configuration → Access & security* prüfen, die Seite muss öffentlich sein. |
| Fehler in der Netlify Function (HTTP 5xx) | Netlify → *Logs → Functions* öffnen, dort steht die Fehlermeldung. |
| Variablen fehlen/falsch in Netlify | Variable fehlt/vertippt, oder nach dem Eintragen nicht neu deployt (Schritt 5) |
| Tabelle „rooms“ fehlt | Schritt 1 fehlt |
| Supabase verweigert den Zugriff | `SUPABASE_SERVICE_KEY` ist falscher Key oder anderes Projekt |

Die Seite probiert automatisch `/api/…` und danach `/.netlify/functions/…`. Funktioniert nur der zweite Weg, fehlt die Weiterleitung aus `netlify.toml` – das Spiel läuft trotzdem.

## Spielablauf
- **Weltkarte & Street View:** Auf die Karte tippen → Mapillary-Street-View am nächsten Bild; jederzeit anderen Ort antippen; Standort bleibt nach Neuladen erhalten. Umschalter 🗺️/📍 oben links.
- **Geheim:** Du siehst nur deinen Standort; fremde Standorte verlassen den Server nie, auch nicht nach Rundenende.
- **Karte:** Eigene zufällige 5×5-Karte pro Person. Feld antippen → Aufgabe lesen → „Als gefunden einreichen“ (zurückziehbar).
- **Voting** nach Ablauf der Zeit (oder wenn der Spielleiter beendet / alle 25 Felder eingereicht haben): jede Aufgabe einzeln, alle sehen dieselbe, eine Stimme pro Person, geheim bis zum Ergebnis, Mehrheit entscheidet, Gleichstand = zählt nicht.
- **Punkte:** Einfach 1 · Mittel 3 · Schwer 5 · Extrem 10, nur bei gewonnener Abstimmung, nie doppelt, Live-Rangliste. Komplette Reihe/Spalte/Diagonale = 🎉 Bingo.
- **Eigene Aufgaben:** In Lobby und Spiel; bleiben im Browser gespeichert und kommen in jeden neuen Raum mit. Pool: allgemein / nur eigene / Mischung.
- **Spielleiter:** Zeit (3–60 Min), Pool, 8 Kategorien, Schwierigkeiten, Spieler entfernen, vorzeitig beenden, Abstimmung abschließen, neue Runde.

## Grenzen
Free-Tarife (Netlify-Function-Aufrufe, Supabase-Pausierung inaktiver Projekte, Mapillary) haben Limits. Mapillary hat nicht überall Abdeckung. Räume älter als 24 h werden beim nächsten Erstellen eines Raums gelöscht.
