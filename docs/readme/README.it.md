<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · Italiano · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Questo è un riassunto in italiano. La versione completa e aggiornata è [il README in inglese](../../README.md).

_Un corso di inglese costava troppo, così ne ho costruito uno. Gratis, open source, e non sospira mai per il tuo «th». Avviso: è severo nel voto._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Altri file e checksum](https://github.com/pikann/engclaw/releases/latest)

![Un giro di Engclaw: esercizio, shadowing, gioco, IPA, dizionari, conversazione, traduzione e traduzione rapida.](../media/tour.gif)

[Scarica il video (MP4, 1080p, 74 secondi)](../media/tour.mp4)

Engclaw è un’app desktop open source (macOS, Windows, Linux) per esercitare la pronuncia inglese. Valuta suono per suono come dici una frase rispetto a un riferimento e permette lo shadowing con i video di YouTube. Puoi studiare inglese o cinese (Cina).

- **Esercizio**: leggi ad alta voce o parla liberamente e scopri quali suoni, parole e intonazione correggere.
- **Shadowing**: ripeti frasi di un video YouTube con trascrizione, o mettiti alla prova con il dettato.
- **Gioco di pronuncia**: supera i capitoli una parola alla volta e raccogli stelle.
- **Impara l’IPA**: impara i suoni inglesi uno a uno, con l’orecchio e la voce.
- **Dizionario**: cerca parole con IPA, radici e famiglie e studiale con le schede.
- **Traduci** (facoltativo): traduci con più opzioni o fai correggere una frase tramite il tuo provider di IA.
- **Conversazione** (facoltativa): parla con un agente IA tramite un fornitore configurato da te.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Esercizio" width="760"><br><sub><b>Esercizio</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Impara l’IPA" width="420"><br><sub><b>Impara l’IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Correzioni nella conversazione" width="420"><br><sub><b>Correzioni nella conversazione</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Traduci" width="420"><br><sub><b>Traduci</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Dizionari scaricabili" width="420"><br><sub><b>Dizionari scaricabili</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Traduzione rapida" width="760"><br><sub><b>Traduzione rapida</b></sub></td>
  </tr>
</table>

## Come funziona la valutazione

Tutto gira sul tuo computer: un modello riconosce i suoni della registrazione, espeak-ng genera quelli attesi, vengono confrontati e ogni differenza è segnalata. Il punteggio su 100 è un aiuto, non un esame.

## Privacy

- Nessun server, nessun account, nessuna telemetria.
- Registrazioni, cronologia e impostazioni restano sul tuo computer.
- La rete si usa solo se serve: modelli da Hugging Face, il video YouTube scelto, controllo aggiornamenti su GitHub (disattivabile), immagini da Wikimedia (disattivabile) e il tuo fornitore IA, se lo configuri.

## Requisiti

|                     |                                              |
| ------------------- | -------------------------------------------- |
| **macOS**           | Solo Apple Silicon (arm64)                   |
| **Windows / Linux** | x64                                          |
| **Spazio su disco** | Circa 1,5 GB per i modelli vocali, più l’app |
| **Memoria**         | Consigliati almeno 8 GB di RAM               |

## Installazione

Scarica il file per il tuo sistema dai link in alto. Al primo uso della valutazione Engclaw mostra nome, dimensione e licenza dei modelli e chiede prima di scaricarli.

## YouTube

Recuperare sottotitoli e audio fuori dal player ufficiale può violare i Termini di servizio di YouTube. La funzione è solo per uso personale e didattico, sotto la tua responsabilità. Engclaw non è affiliato a YouTube né a Google.

## Documentazione

- [Guida utente](../user-guide.md) (English)
- [Contribuire](../../CONTRIBUTING.md) (English)

## Licenza

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 o successiva. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
