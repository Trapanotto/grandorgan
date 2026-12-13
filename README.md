# Grand Organ · Royal Albert Hall

Spielbare Browserorgel für Maus und Computertastatur. Die Anwendung erzeugt den Klang lokal und lädt weder Tonaufnahmen noch Laufzeitbibliotheken von einem CDN.

## Start

Mit Node.js 24 oder 26 und npm im Projektordner ausführen.

```sh
npm ci
npm run dev
```

Die von Vite ausgegebene lokale Adresse im Desktopbrowser öffnen. Ein Tastendruck startet die Audioausgabe. Für das AudioWorklet ist HTTPS oder localhost erforderlich. Die 3D-Ansichten brauchen WebGL 2. Ohne WebGL bleibt die Bildschirmklaviatur nutzbar.

## Spielen

Die Orgel startet in der Ich-Perspektive am Spieltisch. Mit **A, D und G** kannst du sofort einen Akkord spielen. Das **Stuhlsymbol** senkt den Blick auf die Orgelbank. Mit dem Pfeil neben dem Stücktitel wählst du das Programm.

| Stück | Länge bis zur letzten Tastenfreigabe | Stimmen |
|---|---|---|
| J. S. Bach · Toccata und Fuge d-Moll, BWV 565 | 9:15 | Great, Pedal und wechselnde Koppeln |
| César Franck · Prélude aus op. 18, FWV 30 | 4:04,8 | Swell, Choir und Pedal |
| Dieterich Buxtehude · Erhalt uns, Herr, bei deinem Wort, BuxWV 185 | 1:40,25 | Solo, Great und Pedal |

Mit **▶ Toccata & Fuge · BWV 565** über der Klaviatur beginnt das vollständige Werk von J. S. Bach. Du kannst pausieren, in der Zeitleiste springen, die Ansicht wechseln oder mitspielen. Die Auswahl neben der Pausentaste führt direkt zur Toccata, zur Fuge, zum Rezitativ, zum Presto oder zum Finale. Unter **Innenleben** lässt sich ab 0:20 verfolgen, wie sich der erste große Akkord über dem tiefen Pedal-D aufbaut. Bei 0:39 hörst du den ersten schnellen Lauf, bei 0:46 sein leiseres Echo.

Das **Handsymbol** während der Wiedergabe zeigt in der Ich-Perspektive und auf der Orgelbank eine mögliche Spielbewegung. Für die Füße mit **V** die **Pedalklaviatur** auswählen. Die **Pedalklaviatur** lässt sich auch direkt mit der Maus spielen. Das Programm berechnet den Finger- und Fußsatz aus den Tönen. Die Bewegungen dienen der Veranschaulichung und sind keine nachspielbare Fingersatzausgabe.

Unter **Klang** lassen sich Hallanteil und Nachhallzeit getrennt einstellen. **Saal** beginnt bei 42 % und 3,7 Sekunden. Für BWV 565 wechselt die Simulation zu **Dom** mit 60 % und 7,6 Sekunden, sofern du den Raumklang noch nicht selbst eingestellt hast. Bei den beiden anderen Werken gilt dann wieder **Saal**. Eigene Einstellungen haben Vorrang. Beim Wechsel des Hörplatzes verändern sich Stereobild, Laufzeit, Direktpegel und Reflexionen.

Die Orgel wechselt während des Stücks selbst die Registrierung. Wenn du einen Zug, eine Koppel, einen Schweller oder eine Registrierung änderst, übernimmst du die Kontrolle. Mit dem Buchsymbol kehrst du an der aktuellen Stelle zur Automatik zurück. **Stopp** und das Stückende stellen die vorherige Registrierung und Klaviatur wieder her.

| Bedienung | Wirkung |
|---|---|
| A S D F G H J K L | Weiße Tasten von C bis zum nächsten D |
| W E T Z U O | Schwarze Tasten auf QWERTZ. Auf QWERTY ersetzt Y das Z. |
| 1 bis 5 | Choir, Great, Swell, Solo oder Pedal auswählen |
| Pfeile links und rechts | Den Ausschnitt der Computertastatur oktavieren, außer beim Gehen |
| Vier Pfeiltasten oder Pfeilknöpfe | Im Rundgang und Pfeifengang gehen, mit der Maus die Blickrichtung ändern |
| Maus auf einer Klaviatur ziehen | Töne anspielen und wechseln |
| V | Alle 17 Standorte öffnen. Mit den Pfeilen wählen und mit Enter wechseln |
| 0 auf der Computertastatur | Zum Spieltisch in der Ich-Perspektive zurückkehren |
| M | Fokusmodus umschalten. Manualwahl und Bildschirmklaviatur bleiben sichtbar |
| R | Register der aktuellen Klaviatur einschließlich aktiver Koppeln öffnen |
| Strg+Z oder Cmd+Z | Letzte Änderung an Registern, Koppeln, Tremulanten oder Schwellern zurücknehmen |
| P | Gewähltes Stück starten, pausieren oder fortsetzen |
| Escape | Geöffnetes Menü schließen. Ohne Menü oder bei gehaltenen Tönen alle Stimmen und den Hall abschalten |
| Sprachkürzel in der Kopfzeile | Zwischen Deutsch und Englisch wechseln |

Unter **Grundstimmen** stehen sechs vorbereitete Registrierungen und zwölf lokale Speicherplätze bereit. Die Schaltfläche zeigt den Namen der aktuellen Registrierung. **Register** enthält alle 147 Züge mit Suche und Werkfilter. Versuche **69**, **Great Diapason** oder **8′**. Bei genau einem Treffer schaltet Enter den Zug. Unter **Koppeln** lassen sich die Manuale verbinden. **Schweller** steuert die drei Schwellkästen und Tremulanten.

Ein Hörversuch zum Einstieg. A, D und G zugleich halten. Währenddessen von Grundstimmen auf Prinzipalchor wechseln. Unter **Innenleben** eine der aktiven Reihen auswählen. Die Ventile öffnen sich, die Pfeifen sprechen zeitversetzt an, und der Druck im Hauptwerk sinkt. Nach dem Loslassen sind die Ventile geschlossen, während die Pfeifen und der Saal noch ausklingen.

## Erkunden

- **Saal** öffnet das Saalpanorama und bietet acht Perspektiven einschließlich der Deckenreflektoren. Mit den Pfeilen unten links wechseln, durch Ziehen drehen und mit dem Mausrad zoomen. Ein Rechtsklick mit Ziehen verschiebt den Blickpunkt.
- **Rundgang** führt über sieben Orchesterpodeste und drei Stufen zu den beiden Seitengängen des Parketts. Gehe bis zum Spieltisch, um ihn direkt zu bedienen. Über das Stuhlsymbol hinsetzen und wieder aufstehen. Beim Aufstehen kehrst du zum Ausgangspunkt des Sitzens zurück.
- **Spieltisch** öffnet sich beim Start in der Ich-Perspektive. Du stehst direkt vor den vier Manualen. Klicke oder gleite über die 3D-Tasten. Die Klaviatur unten bleibt sichtbar und folgt dem gespielten Manual. Zum Umsehen auf dem Holz oder mit der rechten Maustaste ziehen. Das Mausrad zoomt. Ein Klick auf **Spieltisch** richtet den Blick wieder auf die Manuale.
- Klicke in der Ich-Perspektive auf das **Notenheft**, um es näher anzusehen. Ein weiterer Klick bringt dich zurück. Bei der Wiedergabe folgt es automatisch dem Stück, auch beim Springen in der Zeitleiste. Die elf Bach-Seiten stammen aus der [gemeinfreien Ausgabe von Mutopia](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1780).
- Mit den Pfeilen unten links erreichst du beide Registerfelder, die Pedalklaviatur und die Gesamtansicht. Über einen Zug fahren, um den Namen zu lesen. Ein Klick zieht oder schiebt ihn. Die zwölf nummerierten Knöpfe unter dem Notenpult rufen die Speicherplätze ab. Die Schalter ADV und BACK am rechten Manualende wechseln zum nächsten oder vorherigen belegten Speicherplatz. Schwelltritte oder die drei kleinen Skalen oberhalb der Manuale senkrecht ziehen.
- Die Knöpfe unter den Tasten und neben dem Pedal rufen nur die Register des jeweiligen Werks aus dem gleich nummerierten Speicher ab. Für leere Speicher gibt es eigene Vorgaben. Der runde Knopf **0** im 3D-Spieltisch löscht die Register des zugehörigen Manuals. Koppeln, Tremulanten und Schweller bleiben erhalten.
- **Innenleben** zeigt eine ausgewählte Pfeifenreihe und eine schematische Windversorgung. **Pfeifen im Metermaß** zeigt die errechneten relativen Längen und Durchmesser mit Maßstab. Die übrige Mechanik bleibt schematisch. Über eine Pfeife fahren, um Frequenz und Abmessungen zu sehen.
- **Pfeifen einzeln hören**. Mit Umschalt + Klick auf einen Registerzug oder mit dem Windsymbol in der Registerliste die Reihe öffnen. Eine Pfeife gedrückt halten oder über mehrere streichen. Das Ventil öffnet auch bei ausgeschaltetem Register. Die Registrierung und die Wiedergabe bleiben erhalten. Links oben geht es zurück zur Auswahl.
- **Innenleben → Pfeifengang** öffnet den modellierten Wartungsgang. Die ausgewählte Reihe steht in Blickrichtung. Links auf einen klingenden Ton klicken, um seinen Pfeifenmund aus der Nähe zu sehen. Öffnende Ventile und der goldene Luftstrom folgen den Zuständen der Klangerzeugung. **Windanlage** führt zur Übersicht zurück.

## Entwicklung

```sh
npm test
npm run build
npm run preview
```

Der Produktionsbuild liegt in `dist/`. Das Verzeichnis kann unter einem beliebigen HTTPS-Unterpfad bereitgestellt werden. Die Quelldatei `index.html` benötigt die Vite-Transformation. Bei einem GitHub-Pages-Deployment den Inhalt von `dist/` verwenden.

Die Tests prüfen die Register über ihren gesamten Umfang, gemeinsame Pfeifen, Koppeln, Ansprache und Ausklang, Druckverlauf, Frequenz, Geometrie und Pegel bei einem zehnstimmigen Tutti. Sie spielen alle drei Werke mit automatischen Registerwechseln vollständig durch. Weitere Prüfungen gelten dem Ausklang, dem Hörplatzwechsel, den Wegen, der Geometrie der Reflektoren, den 172 Registerzügen einschließlich Koppeln und Tremulanten sowie der Bindung der Finger bei gehaltenen Tönen. Der Prozessor und die automatischen Audiotests benutzen denselben Synthesekern.

## Zu Toccata und Fuge

Die Noten stammen aus der gemeinfreien [Mutopia-Ausgabe von BWV 565](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1780) nach der Bach-Gesellschaft-Ausgabe von 1867. Die lokale Partitur in `src/instrument/bwv565.ts` enthält die Manualstimmen und das Pedal in allen 143 Takten. Die Fuge beginnt in der zweiten Hälfte von Takt 30.

Die Interpretation in `src/instrument/toccata.ts` dauert 9:15 Minuten bis zum Loslassen der letzten Tasten. Die Fuge setzt bei 3:04 ein. Vor der Fuge klingt der Schlussakkord der Toccata 3,8 Sekunden nach. Die Steigerung über dem Orgelpunkt und die Echos orientieren sich an [Xaver Varnus im Berliner Dom](https://www.youtube.com/watch?v=FHNLdHe8uxY). Die Pausen nach den Eingangsrufen sind auf den hörbaren Nachhall der Simulation abgestimmt. In der Fuge ist der Puls gleichmäßiger, vor dem Schlussakkord wird das Tempo wieder breiter. Die Anwendung enthält keinen Ton aus dem Video.

## Franck und Buxtehude

Die gemeinfreien Mutopia-Ausgaben von Pierre Pouillon enthalten das [Prélude von César Franck](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=936) und [Buxtehudes Choralvorspiel](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1745). Von Francks dreiteiligem Werk ist der erste Satz vollständig enthalten. Die fünf Notenseiten werden im Querformat über beide Buchseiten gelegt.

`src/instrument/editions.ts` enthält die Noteneinsätze aus den zugehörigen MIDI-Dateien mit 384 Schritten pro Viertel. Doppelte Spuren für Registereffekte entfallen, weil die Orgel selbst die Pfeifen aufruft. Die zeitliche Gestaltung, Verzierungen, Schwellbewegungen und Registrierung stehen in `src/instrument/concert.ts`.

[Nächste Schritte für die Rekonstruktion](docs/reconstruction.md) · [Maße, Quellen und Modellgrenzen](docs/model.md) · [Ausgangsbefund und sechs Prüfrunden](docs/review.md) · [Weitere sechs Prüfrunden](docs/second-review.md)
