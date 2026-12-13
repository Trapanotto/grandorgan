# Prüfung der Neuentwicklung

## Ausgangsbefund

Der Vergleich bezieht sich auf den [Ausgangsstand ccdab57](https://github.com/Trapanotto/grandorgan/tree/ccdab57f62bdb1225610ef9dda0023b12d6892aa). Nach dem Auftrag zum vollständigen Neubau wurde die bestehende Implementierung verworfen.

- **Klang** – Die frühere Synthese fasste viele Register eines Tastendrucks zu höchstens sechs Pfeifenoszillatoren zusammen. Gemeinsame Pfeifen konnten dadurch über getrennte Tasten doppelt hörbar werden. Das neue Modell verwaltet die klingende Menge für das gesamte Instrument.
- **Bedienung** – Die alte Interaktionsdatei vereinte unter anderem Tastatur, CSS, Registrierung, Kamerafahrten und Wiedergabe. Die Neuentwicklung trennt Disposition und Traktur, Signalverarbeitung, Geometrie und Oberfläche. Die 3D-Bibliothek wird nach der spielbaren Oberfläche geladen.
- **Nachvollziehbarkeit** – Der alte Stand enthielt keine automatisierten Tests. Der neue Synthesekern lässt sich direkt mit PCM-Puffern testen. Das erleichtert die Prüfung kleiner Fehler, die bei großem Hall schwer zu hören sind.
- **Umfang** – Der Neubau konzentriert sich auf das Live-Spiel und die sichtbare Windversorgung. Toccata und Fuge BWV 565 sind als vollständige spielbare Partitur eingebaut. MIDI-Dateiimport, externe MIDI-Geräte und die alten Speicherformate gehören nicht zu dieser Fassung. Die zwölf Generalpistons sind lokal speicherbar. Weitere historische Setzerbänke und die vollständige Divisionalsteuerung sind nicht nachgebildet.

## Sechs getrennte Runden

Ein zweiter Agent hat die neue Implementierung in sechs aufeinanderfolgenden Runden gelesen und kritisiert. Die Befunde wurden zwischen den Runden bearbeitet. Die Browserprüfung erfolgte separat. Eine Beurteilung durch einen Orgelbauer oder eine Hörjury steht aus.

| Runde | Befund | Änderung und Prüfung |
|---|---|---|
| 1 · Ton | Kurze Anschläge konnten beim Laden verschwinden. Tutti sättigte zu früh. Wiederholte Glockenschläge brachen ab. | Zeitversetzte Warteschlange, Ventildauer, Leistungsregelung und unabhängige Nachklänge. PCM-Tests für Kurzimpuls, zehnstimmiges Tutti, Stimmung und Glocken. |
| 2 · Bedienung | Wechsel der Klaviatur konnte die Mausfreigabe verlieren. Auswahlfelder blockierten die Tastatur. | Globale Freigabe, Fokuskorrektur, fortlaufende weiße Tasten auf A bis L. Tests für den Tastenumfang und gemeinsame Pfeifen. |
| 3 · Innenleben | Die angezeigte Frequenz war nominal. Die Luftbewegung folgte auch Schlaginstrumenten. | Istfrequenz, Fußdruck und Ansprache aus dem AudioWorklet. Tests bei A = 415 Hz und mit reinen Glockenschlägen. |
| 4 · Grafik | Beleuchtung und Logenraster passten nicht zusammen. Das Gesims war abgeschnitten. | Licht an Logen und Bogenlaibungen ausgerichtet, Balkonstaffelung und Kamera korrigiert. Mehrere Blickwinkel im Browser geprüft. |
| 5 · Spieltisch | Das unterste Manual war verdeckt. Die Knöpfe dienten nur der Dekoration. | Tastentisch neu proportioniert, 172 beschriftete Bedienelemente mit der Traktur verbunden. Ein Mausklick auf Zug 1 erhöhte den Registerstand von 12 auf 13. |
| 6 · Maßstab und Umfang | Der Boden deckte die Ellipse nicht ab. Große Pfeifen hatten abweichende Körperlängen. Setzer und Schweller fehlten am 3D-Modell. | Elliptischer Boden, getrennte Pfeifenfüße, umschaltbarer Metermaßstab, Generalpistons und bewegliche Schwelltritte. Im Browser eine Registrierung nach Tutti wiederhergestellt und den mittleren Schweller von 91 auf 29 Prozent gezogen. |

## Nachprüfung

`npm test` führt die automatischen Prüfungen aus. `npm run build` prüft die TypeScript-Typen und erzeugt den statischen Build. Für die manuelle Prüfung unter `npm run preview` die Ansicht wechseln, Tasten mit Maus und Tastatur spielen, ein Register auf einem gehaltenen Ton ändern, die Windanzeige und den Metermaßstab prüfen und mit Escape alle Töne abschalten.
