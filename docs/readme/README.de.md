<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · Deutsch · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Dies ist eine Kurzfassung auf Deutsch. Vollständig und aktuell ist [das englische README](../../README.md).

_Ein Englischkurs war zu teuer, also habe ich einen gebaut. Kostenlos, Open Source, und er seufzt nie über dein „th“. Vorwarnung: Er bewertet streng._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Weitere Dateien und Prüfsummen](https://github.com/pikann/engclaw/releases/latest)

![Ein Rundgang durch Engclaw: Üben, Shadowing, Spiel, IPA, Wörterbücher, Gespräch, Übersetzen und Schnellübersetzung.](../media/tour.gif)

[Video herunterladen (MP4, 1080p, 74 Sekunden)](../media/tour.mp4)

Engclaw ist eine Open-Source-Desktop-App (macOS, Windows, Linux) zum Üben der englischen Aussprache. Sie bewertet Laut für Laut, wie du einen Satz im Vergleich zu einer Referenz sprichst, und ermöglicht Shadowing mit YouTube-Videos. Du kannst Englisch oder Chinesisch (China) lernen.

- **Üben**: lies laut vor oder sprich frei und sieh, welche Laute, Wörter und Betonungen du verbessern solltest.
- **Shadowing**: sprich Sätze aus einem YouTube-Video mit Transkript nach oder teste dich mit Diktat.
- **Aussprachespiel**: schaffe Kapitel Wort für Wort und sammle Sterne.
- **IPA lernen**: lerne die englischen Laute einzeln, mit Ohr und Stimme.
- **Wörterbuch**: schlage Wörter mit IPA, Wurzeln und Wortfamilien nach und lerne mit Karteikarten.
- **Übersetzen** (optional): mit mehreren Vorschlägen übersetzen oder einen Satz korrigieren lassen, über Ihren KI-Anbieter.
- **Gespräch** (optional): sprich mit einem KI-Agenten über einen von dir eingerichteten Anbieter.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Üben" width="760"><br><sub><b>Üben</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="IPA lernen" width="420"><br><sub><b>IPA lernen</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Rückmeldung im Gespräch" width="420"><br><sub><b>Rückmeldung im Gespräch</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Übersetzen" width="420"><br><sub><b>Übersetzen</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Herunterladbare Wörterbücher" width="420"><br><sub><b>Herunterladbare Wörterbücher</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Schnellübersetzung" width="760"><br><sub><b>Schnellübersetzung</b></sub></td>
  </tr>
</table>

## So funktioniert die Bewertung

Alles läuft auf deinem Rechner: Ein Modell erkennt die Laute deiner Aufnahme, espeak-ng erzeugt die erwarteten Laute, beide werden verglichen und jede Abweichung markiert. Die Punktzahl bis 100 ist eine Hilfe, keine Prüfung.

## Datenschutz

- Kein Server, kein Konto, keine Telemetrie.
- Aufnahmen, Verlauf und Einstellungen bleiben auf deinem Gerät.
- Das Netzwerk wird nur bei Bedarf genutzt: Modelle von Hugging Face, das gewählte YouTube-Video, Update-Prüfung auf GitHub (abschaltbar), Bilder von Wikimedia (abschaltbar) und dein KI-Anbieter, falls eingerichtet.

## Voraussetzungen

|                     |                                                 |
| ------------------- | ----------------------------------------------- |
| **macOS**           | Nur Apple Silicon (arm64)                       |
| **Windows / Linux** | x64                                             |
| **Speicherplatz**   | Etwa 1,5 GB für die Sprachmodelle, dazu die App |
| **Arbeitsspeicher** | Empfohlen sind mindestens 8 GB RAM              |

## Installation

Lade über die Links oben die Datei für dein System. Bei der ersten Bewertung zeigt Engclaw Name, Größe und Lizenz der Modelle und fragt vor dem Download.

## YouTube

Untertitel und Audio außerhalb des offiziellen Players abzurufen, kann gegen die Nutzungsbedingungen von YouTube verstoßen. Die Funktion ist nur für private, lehrreiche Zwecke gedacht, und du bist für die Nutzung verantwortlich. Engclaw ist weder mit YouTube noch mit Google verbunden.

## Dokumentation

- [Benutzerhandbuch](../user-guide.md) (English)
- [Mitwirken](../../CONTRIBUTING.md) (English)

## Lizenz

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 oder neuer. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
