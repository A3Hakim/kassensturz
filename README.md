# Kassensturz

Persönliches Buchhaltungsprogramm für Laptop, Tablet und Handy. Eine installierbare Web-App ohne Werbung, ohne eigenen Server und ohne fremde Bibliotheken außer dem QR-Code-Generator.

- **Einnahmen und Ausgaben** mit eigenem Monatstag, Bankarbeitstag-Regel, Rhythmus und Verspätung
- **Plötzliche Ausgaben**, die sich auf alle Tage bis zum nächsten Eingang verteilen
- **Tagesbudget und Wochenendbudget**, vorausgerechnet bis zum nächsten Zahlungseingang, mit einer Vorschau über drei Monate
- **Einkaufsbudget** pro Woche, getrennt vom Tagesgeld
- **Obergrenze** für das Tagesgeld: Was darüber liegt, bleibt zur freien Verfügung
- **Schwelle** für das Tagesgeld: Liegt es darunter, pausiert das Wochenendgeld, bis es wieder reicht
- **Sparziel** pro Monat und vier Arten von **Sparplänen**
- **Abgleich** über ein privates GitHub-Repository, Ende-zu-Ende-verschlüsselt, auch offline nutzbar

## Aufbau

| Ort | Inhalt |
|---|---|
| `docs/` | die App selbst (so liefert GitHub Pages sie aus) |
| `docs/js/kern.js` | Rechenkern: Termine, Budget, Sparpläne, Zusammenführen |
| `docs/js/speicher.js` | lokaler Speicher (IndexedDB) |
| `docs/js/krypto.js`, `abgleich.js` | Verschlüsselung und Abgleich |
| `docs/js/ansichten.js`, `blaetter.js`, `app.js` | Ansichten, Formulare, Steuerung |
| `tests/` | `npm test` |
| `tools/` | Vorschauserver mit nachgebautem GitHub, Versionsliste, Symbole |

## So wird gerechnet

    frei = verfügbares Geld − feste und geplante Ausgaben − Einkaufsbudget − Sparraten − Puffer   (bis zum nächsten Eingang)
    Budget pro Werktag = frei ÷ (Werktage + Faktor × Wochenendtage), höchstens die Obergrenze
    zur freien Verfügung = frei − Tagesbudgets, soweit feste Ausgaben nach dem nächsten Eingang gedeckt bleiben

Alltagsausgaben von heute gehen vom heutigen Budget ab. Wer überzieht, hat an den folgenden Tagen entsprechend weniger, wer spart, mehr. Eingänge, die du bestätigen willst, zählen erst nach der Bestätigung.

Liegt das Budget pro Werktag unter der eingestellten Schwelle, bekommt das nächste Wochenende nichts und sein Geld geht an die übrigen Tage. Reicht das nicht, setzt auch das Wochenende danach aus, und so weiter, bis die Schwelle erreicht ist. Ein begonnenes Wochenende wird als Ganzes beurteilt.

Das Einkaufsbudget gilt von Montag bis Sonntag und liegt ab Wochenbeginn bereit. Ein Einkauf in diesem Rahmen ändert das Tagesbudget nicht, der Rest wird am Wochenende wieder frei. Gibt es eine Obergrenze, gehen unerwartete Ausgaben und überzogene Tage zuerst vom frei verfügbaren Geld ab.

## Abgleich und Datenschutz

Dieses Repository enthält nur Programmcode. Die Daten liegen auf den Geräten und verschlüsselt (AES-256-GCM, Schlüssel per PBKDF2 mit 600 000 Runden aus der Passphrase) in einem getrennten, privaten Repository. Jedes Gerät fragt bei geöffneter App alle 5 bis 20 Sekunden nach Neuem. Treffen Änderungen zusammen, gewinnt je Eintrag die neuere.

Ohne Passphrase lassen sich die Daten auf keinem neuen Gerät öffnen. Sie wird nirgends gespeichert.

## Entwickeln

    npm start                # Vorschau auf http://localhost:4325/
    npm test
    npm run version-setzen   # nach jeder Änderung an docs/, sonst bemerken die Geräte sie nicht

`http://localhost:4325/?probe=A` und `?probe=B` verhalten sich wie zwei Geräte und benutzen das nachgebaute GitHub (Repository `test/kassensturz-daten`, Schlüssel `test-token`).
