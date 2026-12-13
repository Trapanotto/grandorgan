# Vom Fotomodell zum vermessenen Saal

## Den größten Unsicherheitsfaktor zuerst klären

Die Royal Albert Hall hat ihren Zuschauerraum bereits für ein 3D-Modell vermessen lassen. [OmegaGeo beschreibt diesen Auftrag](https://omegageo.co.uk/royal-albert-hall-case-study/). Ob das Modell noch vorliegt, ob die Orgel darin detailliert erfasst ist und welche Nutzung erlaubt wäre, ist offen. Der aktuelle Build enthält keine Vermessungsdaten von OmegaGeo.

Zuerst würde ich bei der Hall nach einem freigegebenen Ausschnitt fragen. Schon ein Grundriss mit Quer- und Längsschnitt würde die Höhen der Ränge, Tiefe der Bühne und Position der Orgel wesentlich besser festlegen. Bei jedem Datensatz sollten Aufnahmedatum, Einheit, Bezugshöhe, Toleranz und erlaubte Nutzung festgehalten werden. Die Konfiguration der mobilen Bestuhlung und der Orchesterpodeste gehört zum jeweiligen Aufnahmetag.

## Was im Programm nachprüfbar ist

- Die [historischen Bezugsmaße und die Disposition](model.md) geben den groben Rahmen vor. Die [Dokumentation von Mander](https://mander-organs.com/the-grand-organ-royal-albert-hall/) beschreibt mehrere Umbauphasen. Die Simulation orientiert sich musikalisch an der Fassung von 2004. Originalmaße aus dem 19. Jahrhundert belegen die heutige Einbausituation nur eingeschränkt.
- **Saalpanorama** nutzt eine Zentralperspektive aus dem [Saalfoto bei Pipedreams](https://pipedreams.publicradio.org/gallery/united_kingdom/london_royal-albert-hall_mander.shtml). Die [Kameraparameter](../src/view/survey.ts) sind an acht Bildpunkte angepasst. Dazu zählen Scheitel und Fuß des rechten Bogens, Pfeifenband, Behang, Wappen, Bühnenhöhe sowie Anfang und Ende des mittleren Sitzblocks. Die vorderen und hinteren Stuhlkanten wurden nach dem Umbau der Arena neu zugeordnet.
- Der [Projektionstest](../tests/navigation.test.ts) projiziert die modellierten Bezugspunkte auf ein 700 × 524 Pixel großes Bild. Er verlangt einen quadratischen Mittelwert der Punktabstände unter sechs Pixeln und weniger als neun Pixel pro Punkt. Die Punkte dienten gleichzeitig zur Anpassung. Der Test schützt daher nur gegen Abweichungen von dieser Perspektive. Er misst weder die Baugenauigkeit noch die Übereinstimmung anderer Blickwinkel. Bei breiteren Fenstern zeigt die Anwendung zusätzliche Seitenflächen.
- Die [Spieltischfotos](https://www.matfrygbr.co.uk/rah_org_case.html) führen die Gestaltung von Holz, Tasten, Beschlägen und Registerfeldern. Die drei Zeiger sind im Programm Orchestral, Swell und Solo zugeordnet. Ihre historische Belegung ist anhand der Fotos offen. Der [Kameratest](../tests/desk.test.ts) prüft die Erreichbarkeit an einzelnen Punkten auf den modellierten Bedienelementen.
- Die Lichtberechnung nutzt eine feste Bühnenleuchte mit einer 2048 × 2048 Pixel großen Tiefenkarte. Eine Aufnahme des virtuellen Saals aus einem Punkt am Prospekt liefert sechs Reflexionsflächen für das Metall. Lampenfarben, Glanz, Schattenstärke und die Positionen der Leuchten sind gestalterische Annahmen.

## Welche Daten die nächste Fassung braucht

| Bereich | Möglichst konkret anfragen | Wie sich der Fortschritt prüfen lässt |
|---|---|---|
| Saal | Reduzierte Punktwolke als E57, alternativ IFC, DXF-Schnitte oder maßstäbliches GLB. Höhen der Logenbrüstungen, Sitzstufen, Deckenreflektoren und Bühnenkanten | Modell und Vermessung über gemeinsame Punkte ausrichten. An unabhängigen Profilen Abstände in Zentimetern je Rang ausweisen |
| Orgelprospekt | Frontalansicht und Schnitt mit Turmachsen, Durchmessern, Labienhöhen und Tiefenversatz der Pfeifen. Ergänzende Bilder von beiden Seiten | Die Umrisse und verdeckten Bereiche aus mehreren bekannten Kamerapositionen vergleichen |
| Spieltisch | Breite und Höhen der Manuale, Wangenwinkel, Tastenhub, Abstand zur Bank, Registerbelegung, Fotos der Zeiger und des Pedals mit Maßstab | Aufmaß in Millimetern vergleichen. Danach alle 3D-Bedienelemente aus Sitz- und Stehposition prüfen |
| Licht und Material | Freigegebene Detailfotos von Holz, Zinn, Vergoldung, Polster und Stuck bei dokumentierter Beleuchtung. Belichtungsreihen mit Farbkarte | Mit gleicher Belichtung und gleichem Weißabgleich aus unabhängigen Perspektiven vergleichen. Glanz bei Kamerabewegung prüfen |
| Klang | Mit Zustimmung erhobene Winddrücke, Mensuren, Ansprache sowie frequenzabhängige Nachhall- und Abklingkurven an mehreren Hörorten | Modellparameter aus den Messwerten ableiten und an weiteren Tonhöhen und Hörorten prüfen. Die Klangerzeugung bleibt lokal und synthetisch |

Für die nächste Bildprüfung vor der Anpassung mindestens zwei Fotos zurückhalten, etwa den schrägen Blick aus einer Loge und die Sicht von der Orgelbank. Brennweite, Bildbeschnitt und Kamerahöhe mitliefern, sofern bekannt. Auf die übrigen Aufnahmen kalibrieren. Anschließend die zurückgehaltenen Perspektiven mit festen Kameraparametern nachstellen. Abweichungen nach Bauteil getrennt berichten.

Die vermessene Geometrie sollte zuerst neben den bisherigen Abmessungen geprüft werden. Danach können einzelne Bauteile ausgetauscht werden. Das vollständige Aufmaß kann außerhalb des Browsers bleiben. Für den Browser eignen sich vereinfachte Modelle in mehreren Detailstufen, komprimierte Materialkarten und vorberechnetes indirektes Licht. Bewegliche Tasten, Register und Ventile behalten eigene Geometrie und ihre Verbindung zur Klangerzeugung.

## Entwurf einer Anfrage an die Royal Albert Hall

*Dieser Entwurf wurde nicht verschickt.*

> Dear Royal Albert Hall team,
>
> We are developing an interactive browser simulation of the Grand Organ and the auditorium. OmegaGeo describes a measured auditorium survey undertaken for the Hall. Would a reduced model of the public auditorium, or a dimensioned plan and two sections, be available for reference? We are especially interested in the stage, tiers, acoustic reflectors and the organ elevation.
>
> Could you advise which configuration and date the survey represents, who holds the rights, and whether we may use it to derive simplified geometry for an interactive web application? Please distinguish internal reference use from distribution of derived geometry. If a separate contact looks after the organ drawings or console measurements, we would appreciate an introduction.
>
> Thank you for your guidance.
