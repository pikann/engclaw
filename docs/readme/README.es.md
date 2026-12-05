<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · Español · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Este es un resumen en español. La versión completa y actualizada es [el README en inglés](../../README.md).

_No podía pagar un curso de inglés, así que construí uno. Gratis, de código abierto y nunca suspira por tu «th». Aviso: califica con dureza._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Otros archivos y sumas de comprobación](https://github.com/pikann/engclaw/releases/latest)

![Un recorrido por Engclaw: práctica, shadowing, juego, AFI, diccionarios, conversación, traducción y traducción rápida.](../media/tour.gif)

[Descargar el vídeo (MP4, 1080p, 74 segundos)](../media/tour.mp4)

Engclaw es una aplicación de escritorio de código abierto (macOS, Windows, Linux) para practicar la pronunciación del inglés. Puntúa cómo dices una frase frente a una referencia, sonido por sonido, y te permite hacer shadowing con vídeos de YouTube. Puedes aprender inglés o chino (China).

- **Práctica**: lee en voz alta o habla libremente y ve qué sonidos, palabras y entonación corregir.
- **Shadowing**: repite frases de un vídeo de YouTube con transcripción, o ponte a prueba con dictado.
- **Juego de pronunciación**: supera capítulos palabra por palabra y consigue estrellas.
- **Aprende IPA**: aprende los sonidos del inglés uno a uno, de oído y de voz.
- **Diccionario**: busca palabras con IPA, raíces y familias, y estúdialas con tarjetas.
- **Traducir** (opcional): traduce con varias opciones o corrige una frase con tu proveedor de IA.
- **Conversar** (opcional): habla con un agente de IA mediante un proveedor que tú configures.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Práctica" width="760"><br><sub><b>Práctica</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Aprende IPA" width="420"><br><sub><b>Aprende IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Correcciones al conversar" width="420"><br><sub><b>Correcciones al conversar</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Traducir" width="420"><br><sub><b>Traducir</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Diccionarios descargables" width="420"><br><sub><b>Diccionarios descargables</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Traducción rápida" width="760"><br><sub><b>Traducción rápida</b></sub></td>
  </tr>
</table>

## Cómo funciona la evaluación

Todo se ejecuta en tu ordenador: un modelo reconoce los sonidos de tu grabación, espeak-ng genera los esperados, se comparan y se marca cada diferencia. La puntuación sobre 100 es una ayuda, no un examen.

## Privacidad

- Sin servidor, sin cuenta, sin telemetría.
- Tus grabaciones, historial y ajustes se guardan en tu equipo.
- Solo usa la red cuando hace falta: descargar modelos de Hugging Face, el vídeo de YouTube que elijas, buscar actualizaciones en GitHub (se puede desactivar), imágenes de Wikimedia (se puede desactivar) y tu proveedor de IA si configuras uno.

## Requisitos

|                      |                                                        |
| -------------------- | ------------------------------------------------------ |
| **macOS**            | Solo Apple Silicon (arm64)                             |
| **Windows / Linux**  | x64                                                    |
| **Espacio en disco** | Unos 1,5 GB para los modelos de voz, más la aplicación |
| **Memoria**          | Se recomiendan 8 GB de RAM o más                       |

## Instalación

Descarga el archivo para tu sistema con los enlaces de arriba. La primera vez que uses la puntuación, Engclaw muestra el nombre, tamaño y licencia de los modelos y pregunta antes de descargarlos.

## YouTube

Obtener subtítulos y audio fuera del reproductor oficial puede ir contra los Términos de Servicio de YouTube. La función es solo para uso personal y educativo, y tú eres responsable de cómo la usas. Engclaw no está afiliado a YouTube ni a Google.

## Documentación

- [Guía de usuario](../user-guide.md) (English)
- [Contribuir](../../CONTRIBUTING.md) (English)

## Licencia

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 o posterior. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
