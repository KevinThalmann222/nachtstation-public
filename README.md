<p align="center"><kbd>FIRST-PERSON-HORROR · KAPITEL 01</kbd></p>

<h1 align="center">NACHTSTATION</h1>
<p align="center"><strong>Die Ankunft</strong></p>
<p align="center">Der Strom läuft noch. Deine Schwester ist irgendwo hier drin.</p>

<p align="center">
  <a href="https://nachtstation-die-ankunft.web.app/"><img src="docs/play-button.gif" width="374" alt="Nachtstation jetzt im Browser spielen"></a>
</p>

<p align="center"><a href="https://nachtstation-die-ankunft.web.app/">Direkt spielen</a> · <a href="docs/nachtstation-gameplay.mp4?raw=1">Gameplay-Video (MP4)</a> · Desktop · Maus und Tastatur</p>

## Ein Blick in die Nachtstation

<a href="docs/nachtstation-gameplay.mp4?raw=1"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/gameplay-poster.jpg"><img src="docs/gameplay-preview.gif" alt="Gameplay aus Nachtstation. Eine Taschenlampe tastet den Krankenhausflur ab, streift einen offenen Spind und bleibt auf der Stationstür stehen." width="960"></picture></a>

*Aufgenommen im Spiel. Der Ausschnitt verrät keine Schreckmomente.*

## Die Geschichte

Du bist auf der Suche nach deiner Schwester. Das Krankenhaus ist seit Jahren verlassen. Trotzdem flackern im Flur die Lampen, und aus der Station dringt das Piepen eines Geräts. Du folgst dem Geräusch bis zu einem leeren Bett.

Ein Foto trägt den Namen **Mara**. Im Personalraum steht ihr Spind offen. Auf dem Dienstplan ist ihr Name durchgestrichen. Die Stimme auf einer Kassette kennt einen Ort, an dem du weitersuchen sollst.

Und irgendetwas hat gemerkt, dass du da bist.

## Spielen

Die [vollständige Fassung](https://nachtstation-die-ankunft.web.app/) läuft kostenlos im Desktop-Browser mit WebGL 2. Kopfhörer helfen dir, Geräusche im Raum zu orten. Das Spiel enthält flackerndes Licht und plötzliche Schreckmomente.

Auf der Startseite startet der 30‑Sekunden‑Prolog in der 3D-Spielwelt. Er erzählt Maras Vorgeschichte und führt direkt zur ersten Perspektive im Flur. Du kannst den Prolog überspringen. Im Pausenmenü beginnt **Neu starten** nach Bestätigung einen frischen Spieldurchlauf.

| Taste | Aktion |
| --- | --- |
| WASD | Gehen |
| Maus | Umsehen |
| Shift / Strg | Sprinten / Schleichen |
| F | Taschenlampe umschalten |
| E | Türen, Funde und Kassette |
| Q | Mitgenommenes Foto herausnehmen oder einstecken |
| K | Personalschlüssel herausnehmen oder einstecken |
| Esc | Pause |

Wenn eine Browser-Einbettung die Mausbindung blockiert, schaltet das Spiel automatisch auf freie Maussteuerung um. Bewege die Maus im Spielfeld. Am Rand dreht sich die Kamera weiter.

## Entwicklung

Nachtstation nutzt **TypeScript, Three.js, Rapier und Web Audio**. Die Umgebung entsteht in Blender und wird als glTF exportiert. Die Grafikprofile steuern Renderauflösung, Schatten, Texturen und Effekte. Firebase Hosting liefert den Browser-Build aus.

```sh
npm ci
npm run build
```

Der öffentliche Quellstand lässt sich mit Node.js ab 22.12 bauen. Die drei von Atlas Kits stammenden F07-GLBs sind für die Veröffentlichung **innerhalb des Spiels auf Firebase** freigegeben. Ein vollständiger lokaler Spieltest mit `npm run dev` setzt dafür eigene, entsprechend berechtigte Dateien in `public/assets/models/` voraus. Für einen Spieltest ohne lokale Asset-Einrichtung nutze den Live-Link oben.

Für einen erneuten Blender-Export des Flurs muss das CC0-Original der Stahltür unter `blender/sources/archive-door/security-door.glb` liegen. Download und Lizenz stehen im Asset-Register.

## Veröffentlichung

Jeder Push auf den Standardbranch `main` startet den Workflow [Publish Nachtstation to Firebase](https://github.com/KevinThalmann222/nachtstation-public/actions/workflows/firebase-hosting.yml). Dazu zählt auch das Zusammenführen eines Pull Requests. GitHub Actions holt die drei F07-Laufzeitdateien aus einem privaten Asset-Repository, baut das Spiel und veröffentlicht es auf Firebase Hosting. Der Workflow meldet sich mit GitHub OIDC bei Google Cloud an und prüft nach dem Deployment, ob Firebase den erwarteten Commit ausliefert. Die öffentliche Spieladresse bleibt bei Updates gleich.

[Spielentwurf](GAME_DESIGN.md) · [Roadmap](ROADMAP.md) · [Asset-Register](ASSET_REGISTRY.json) · [Drittanbieter-Lizenzen](THIRD_PARTY_LICENSES.md)
