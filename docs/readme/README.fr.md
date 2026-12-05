<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · Français · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Ceci est un résumé en français. La version complète et à jour est [le README en anglais](../../README.md).

_Pas les moyens de payer un cours d’anglais, alors j’en ai construit un. Gratuit, open source, et il ne soupire jamais devant votre « th ». Attention : il note sévèrement._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Autres fichiers et sommes de contrôle](https://github.com/pikann/engclaw/releases/latest)

![Visite d’Engclaw : pratique, shadowing, jeu, API, dictionnaires, conversation, traduction et traduction rapide.](../media/tour.gif)

[Télécharger la vidéo (MP4, 1080p, 74 secondes)](../media/tour.mp4)

Engclaw est une application de bureau open source (macOS, Windows, Linux) pour travailler la prononciation de l’anglais. Elle évalue votre façon de dire une phrase par rapport à une référence, son par son, et permet le shadowing avec des vidéos YouTube. Vous pouvez apprendre l’anglais ou le chinois (Chine).

- **Pratique** : lisez à voix haute ou parlez librement, puis voyez les sons, mots et intonations à corriger.
- **Shadowing** : répétez les phrases d’une vidéo YouTube avec transcription, ou testez-vous en dictée.
- **Jeu de prononciation** : réussissez les chapitres mot par mot et gagnez des étoiles.
- **Apprendre l’API** : apprenez les sons de l’anglais un par un, à l’oreille et à la voix.
- **Dictionnaire** : cherchez des mots avec API, racines et familles, et révisez avec des cartes.
- **Traduire** (facultatif): traduisez avec plusieurs propositions ou faites corriger une phrase par votre fournisseur d’IA.
- **Conversation** (facultatif) : parlez avec un agent IA via un fournisseur que vous configurez.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Pratique" width="760"><br><sub><b>Pratique</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Apprendre l’API" width="420"><br><sub><b>Apprendre l’API</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Retours pendant la conversation" width="420"><br><sub><b>Retours pendant la conversation</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Traduire" width="420"><br><sub><b>Traduire</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Dictionnaires à télécharger" width="420"><br><sub><b>Dictionnaires à télécharger</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Traduction rapide" width="760"><br><sub><b>Traduction rapide</b></sub></td>
  </tr>
</table>

## Fonctionnement de l’évaluation

Tout s’exécute sur votre ordinateur : un modèle reconnaît les sons de votre enregistrement, espeak-ng produit les sons attendus, ils sont comparés et chaque écart est signalé. La note sur 100 est une aide, pas un examen.

## Confidentialité

- Aucun serveur, aucun compte, aucune télémétrie.
- Vos enregistrements, votre historique et vos réglages restent sur votre machine.
- Le réseau n’est utilisé qu’au besoin : modèles depuis Hugging Face, vidéo YouTube choisie, recherche de mises à jour sur GitHub (désactivable), images Wikimedia (désactivable) et votre fournisseur d’IA si vous en configurez un.

## Configuration requise

|                     |                                                            |
| ------------------- | ---------------------------------------------------------- |
| **macOS**           | Apple Silicon (arm64) uniquement                           |
| **Windows / Linux** | x64                                                        |
| **Espace disque**   | Environ 1,5 Go pour les modèles vocaux, plus l’application |
| **Mémoire**         | 8 Go de RAM ou plus conseillés                             |

## Installation

Téléchargez le fichier de votre système avec les liens ci-dessus. À la première évaluation, Engclaw affiche le nom, la taille et la licence des modèles et demande avant de télécharger.

## YouTube

Récupérer sous-titres et audio en dehors du lecteur officiel peut être contraire aux conditions d’utilisation de YouTube. Cette fonction est réservée à un usage personnel et éducatif, sous votre responsabilité. Engclaw n’est pas affilié à YouTube ni à Google.

## Documentation

- [Guide d’utilisation](../user-guide.md) (English)
- [Contribuer](../../CONTRIBUTING.md) (English)

## Licence

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 ou ultérieure. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
