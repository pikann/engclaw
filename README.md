<p align="center">
  <img src="apps/desktop/build/icon.svg" alt="Engclaw logo" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

<p align="center">
  <strong>An open-source English pronunciation coach that scores your speech sound by sound, on your own computer.</strong>
</p>

<p align="center">
  <a href="https://github.com/pikann/engclaw/releases/latest"><img src="https://img.shields.io/github/v/release/pikann/engclaw?label=release&color=007A7B" alt="Latest release"></a>
  <a href="https://github.com/pikann/engclaw/actions/workflows/ci.yml"><img src="https://github.com/pikann/engclaw/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-007A7B" alt="License: GPL-3.0-or-later"></a>
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-007A7B" alt="Platforms: macOS, Windows, Linux">
</p>

<p align="center">
  <a href="https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg"><img src="https://img.shields.io/badge/Download%20for-macOS-007A7B?style=for-the-badge&logo=apple&logoColor=white" alt="Download Engclaw for macOS (Apple Silicon)"></a>
  <a href="https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe"><img src="https://img.shields.io/badge/Download%20for-Windows-007A7B?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik0yIDMuNiAxMC40IDIuNXY4LjFIMnpNMTEuNCAyLjQgMjIgMXY5LjZIMTEuNHpNMiAxMS42aDguNHY4LjFMMiAxOC41ek0xMS40IDExLjZIMjJWMjNsLTEwLjYtMS40eiIvPjwvc3ZnPg%3D%3D" alt="Download Engclaw for Windows (x64)"></a>
  <a href="https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage"><img src="https://img.shields.io/badge/Download%20for-Linux-007A7B?style=for-the-badge&logo=linux&logoColor=white" alt="Download Engclaw for Linux (x64 AppImage)"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#how-scoring-works">How scoring works</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="#contributing">Contributing</a>
</p>

**Read this in:** English · [Tiếng Việt](docs/readme/README.vi.md) · [Español](docs/readme/README.es.md) · [Português (Brasil)](docs/readme/README.pt-BR.md) · [Français](docs/readme/README.fr.md) · [Deutsch](docs/readme/README.de.md) · [Italiano](docs/readme/README.it.md) · [Polski](docs/readme/README.pl.md) · [Русский](docs/readme/README.ru.md) · [Українська](docs/readme/README.uk.md) · [Türkçe](docs/readme/README.tr.md) · [Bahasa Indonesia](docs/readme/README.id.md) · [简体中文](docs/readme/README.zh-CN.md) · [繁體中文](docs/readme/README.zh-TW.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md)

<p align="center">
  <img src="docs/media/tour.gif" alt="A tour of Engclaw: practice, shadowing, dictation, the game, IPA learning, dictionaries, flashcards, Converse with grammar feedback, translation, sentence analysis and quick translate." width="880">
</p>

## Why Engclaw

> _Couldn't afford an English course, so I built one. Free, open source, and it never sighs at my "th".
> Fair warning: it's a tough grader._

- **Feedback on individual sounds.** See which sounds, words and intonation to fix, not just a single "good job".
- **Private by design.** Speech is scored on your computer. Practising needs no account, and there is no telemetry.
- **Free and open source.** Licensed under GPL-3.0-or-later, for macOS, Windows and Linux.

## Features

| Feature                | What you can do                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Practice**           | Read a sentence aloud or speak freely, then see which sounds, words and intonation to fix.                                                                                                    |
| **Dictation**          | Type the words blanked out of a YouTube video's sentences, then check and review.                                                                                                             |
| **Shadowing**          | Repeat sentences from a YouTube video with a transcript and get a score for each one.                                                                                                         |
| **Pronunciation game** | Pass chapters one word at a time and collect stars.                                                                                                                                           |
| **IPA learning**       | Learn English sounds one by one, by ear and by voice.                                                                                                                                         |
| **Dictionary**         | Look up words with IPA, roots and word families, and have AI write example sentences¹.                                                                                                        |
| **Your dictionaries**  | Add downloadable dictionaries in many languages, or import your own StarDict, MDict or Kindle (DRM-free) dictionary.                                                                          |
| **Flashcards**         | Keep words, phrases and idioms in sets, review them on a schedule, play or say each card, and share a set as a CSV file. Make a whole set with AI¹.                                           |
| **Translate**¹         | Choose from several translations or have a sentence corrected, with context such as "an email to my boss".                                                                                    |
| **Writing**¹           | IELTS-style feedback on your writing: estimated bands, corrections and an improved version (English).                                                                                         |
| **Analyze**¹           | Break a sentence or paragraph down: meaning and tone, grammar, idioms, phrasal verbs and harder words.                                                                                        |
| **Quick translate**¹   | Open translation or analysis from any app with a shortcut, tray icon or floating button.                                                                                                      |
| **Converse**¹          | Talk with an AI speaking partner. In English, words with an unclear sound are marked so you can hear and retry them, and each message gets grammar feedback with more natural ways to say it. |

¹ Optional, and uses an AI provider that you configure; the rest of the app works without one. Quick access is on by default, including start at login; turn it off in **Settings → Quick access**.

**Languages.** Choose **Learning language → English / Chinese (China)** in the header; Dictionary, Practice, Shadowing and Converse follow that choice. Mandarin support is experimental: it uses speech recognition to measure character accuracy, not individual sounds or tones. The interface is available in English, Vietnamese and 46 more languages (see [Interface languages](docs/user-guide.md#interface-languages)).

<details>
<summary><strong>See each feature in action</strong></summary>
<br>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/media/practice.gif" alt="Reading 'Hello, I am a developer' aloud in Practice: the pronunciation guide shows how to make each sound, the result marks the word 'hello', the score is under Details, and Hear it plays the word while the mouth and tongue animate" width="420"><br><sub><b>Practice</b>: read aloud, see what to fix</sub></td>
    <td align="center" width="50%"><img src="docs/media/shadowing.gif" alt="Shadowing: paste a YouTube link, load the video, record a sentence and get a score with the flagged word" width="420"><br><sub><b>Shadowing</b>: paste a YouTube link, repeat a line</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/media/dictation.gif" alt="Dictation: paste a YouTube link, type the words blanked out of a sentence, press Check and see each blank graded, with the correct spelling shown for a near miss" width="420"><br><sub><b>Dictation</b>: type what you hear, then check</sub></td>
    <td align="center" width="50%"><img src="docs/media/game.gif" alt="Pronunciation game: pick a chapter on the map, a low-scoring try does not count, a good one fills a star" width="420"><br><sub><b>Game</b>: pick a chapter, only a clean try counts</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/media/ipa.gif" alt="IPA learning: pick the sound /p/ on the map, see the mouth and tongue, pick the word you hear, then say a word and get a score" width="420"><br><sub><b>IPA learning</b>: meet a sound, hear it, say it</sub></td>
    <td align="center" width="50%"><img src="docs/media/coaching.gif" alt="Converse feedback: a marked word asks 'Did you say tree?', shows how to make the sound and the mouth, and a second try comes out clear" width="420"><br><sub><b>Converse feedback</b>: fix a sound mid-chat</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/media/translate.gif" alt="Translate: a Vietnamese sentence gets three English options for an email to a boss, then an English sentence is corrected" width="420"><br><sub><b>Translate</b>: options to choose from, or a correction</sub></td>
    <td align="center" width="50%"><img src="docs/media/dictionaries.gif" alt="Dictionaries: download an English to Vietnamese pack in Settings, make it the default, look up a word and switch to the built-in dictionary" width="420"><br><sub><b>Your dictionaries</b>: download one, switch at lookup</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/media/quick-translate.gif" alt="Quick translate: a floating button opens a small window over an email, a Vietnamese sentence is translated into English, copied and pasted into the message" width="420"><br><sub><b>Quick translate</b>: a small window over whatever you are doing (the mail app is a drawn stand-in)</sub></td>
    <td align="center" width="50%"><img src="docs/media/dictionary.gif" alt="Dictionary: search 'accel', open the word, hear it and watch the mouth and tongue for each sound" width="420"><br><sub><b>Dictionary</b>: IPA, roots, mouth and tongue</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/media/converse.gif" alt="Converse: saying a sentence and getting a spoken reply from the AI agent" width="420"><br><sub><b>Converse</b>: optional AI speaking partner</sub></td>
    <td align="center" width="50%"><img src="docs/media/flashcards.gif" alt="Flashcards: describe a job interview as a software developer, the AI suggests words, phrases and idioms, one is unticked and the set is created; then Speak opens the first card, it is recorded and comes out clear with a score of 92" width="420"><br><sub><b>Flashcards</b>: make a set with AI, then say each card</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/media/grammar.gif" alt="Converse grammar feedback: 'Yesterday I go to the market' is corrected to 'went' with a reason, and 'I am very hungry now' gets casual and polite ways to say it, one of which is played" width="420"><br><sub><b>Grammar feedback</b>: what to fix, and more natural ways to say it</sub></td>
    <td align="center" width="50%"><img src="docs/media/analyze.gif" alt="Analyze: a two-sentence paragraph is broken down into an overview, a third conditional, the phrasal verb 'call off', the idiom 'drop the ball' and a word; pointing at an underlined phrase lights up its explanation" width="420"><br><sub><b>Analyze</b>: grammar, idioms and words in a sentence</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="docs/media/writing.gif" alt="Writing: a question is suggested, an essay is pasted, and the feedback shows an estimated band for each of the four criteria, then marks 'cars is' and 'recieve' in the text with a correction and a reason for each" width="420"><br><sub><b>Writing</b>: estimated bands, and every mistake marked with a fix</sub></td>
  </tr>
</table>

<sub>The GIFs are scripted recordings of the real interface (fixed audio and results, so they look the same on every run). See [CONTRIBUTING.md](CONTRIBUTING.md#regenerate-the-readme-gifs).</sub>

</details>

## Installation

| Platform                  | Download                                                                                                                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **macOS** (Apple Silicon) | [.dmg](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg)                                                                                                   |
| **Windows** (x64)         | [.exe](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe)                                                                                                   |
| **Linux** (x64)           | [AppImage](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [.deb](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) |

Other files and checksums are on [GitHub Releases](https://github.com/pikann/engclaw/releases).

The first start opens a short setup, which you can skip: choose the app's language and the one to learn, download the speech models, and set up your dictionaries. Before downloading models, Engclaw shows their names, sizes and licenses and asks you.

### Requirements and limitations

Please read this before installing; these are the honest limits of the current release.

| Area                 | Requirement or limit                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **macOS**            | Apple Silicon (arm64) only. Intel Macs are not supported because `onnxruntime-node` ships no darwin/x64 binary.                                                                                                                                                                                                                                                                                                         |
| **Windows**          | x64.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Linux**            | x64 (AppImage and `.deb`).                                                                                                                                                                                                                                                                                                                                                                                              |
| **Disk space**       | About 1.5 GB for the speech models, plus the app itself (installer is under 250 MB).                                                                                                                                                                                                                                                                                                                                    |
| **Memory**           | The phone model is large (about 1.26 GB as a file). Plan for a few GB of free RAM while scoring; models load on demand and unload when idle. We have not published formal minimum specs yet, so treat 8 GB as a practical starting point on a machine with a recent CPU.                                                                                                                                                |
| **Speed**            | The phone model runs on your CPU, or on the GPU through WebGPU when available, with an automatic CPU fallback; transcription and the reference voice run on the CPU. The target is under about 3 seconds for a 5-second clip on a recent laptop. Older machines will be slower.                                                                                                                                         |
| **Network**          | Needed once to download the models, and for YouTube, word illustrations, updates, the AI agent and the optional account. Practice and the game work offline after the models are installed.                                                                                                                                                                                                                             |
| **Language**         | English phone-level pronunciation scoring; experimental Mandarin speech recognition and character accuracy. The built-in Mandarin dictionary is in English; other definition languages come from downloaded or imported dictionaries. The game has English content only; flashcard sets take any language, but Play uses English cards and Speak English and Chinese cards. The interface is available in 48 languages. |
| **Recording length** | Clips are limited to 15 minutes.                                                                                                                                                                                                                                                                                                                                                                                        |

## How scoring works

Engclaw does not ask a cloud service "does this sound OK?". It runs a stack of models on your computer and compares what you said with what you were supposed to say:

1. **Which sounds did you make?** A phone-recognition model (wav2vec2) listens to your recording and writes down the sounds it heard, as IPA phones, with no idea what you meant to say.
2. **Which sounds should you have made?** `espeak-ng` turns the target sentence into its expected phones.
3. **Compare.** The two phone sequences are aligned, and every mismatch is marked. This gives the phoneme error rate (PER) and the "words to fix" list.
4. **Which words did you say?** A transcription model (Moonshine) writes down what it hears, so you can see which words came through. It is shown to you and is not part of the score.
5. **Do you sound like it?** A reference voice (Kokoro) says the same sentence. The phone model listens to it too, and the two are compared frame by frame with dynamic time warping, along with how fast you spoke. Silence before and after your speech is left out.
6. **Intonation.** Pitch and energy curves are drawn for you and the reference.

The final score out of 100 comes from a small model fitted to human ratings of non-native speech ([speechocean762](https://huggingface.co/datasets/mispeech/speechocean762)). It reads how many sounds were wrong, how well each expected sound fits your audio, how close you were to the reference and how fast you spoke. The phone comparison is a TypeScript port of [OpenPronounce](https://github.com/Halleck45/OpenPronounce), checked against its Python output. Beside the score, **Accuracy** is the share of sounds said as expected, **Words** the share of words the transcription recognised, and **Pace** your speed against the reference.

> [!NOTE]
> **Fair warning: it is strict, and it has no sense of charm.** A confident "mostly right" earns a mediocre score, a swallowed vowel is a wrong vowel, and a perfectly fluent sentence with one mumbled word still gets a red mark on that word. In the game, a try only counts when the score reaches 50 _and_ no word is flagged, so "close enough" does not pass. To clear a chapter, you really do have to pronounce it well. That is the point, but do not be surprised if the robot is harder to impress than your friends.
>
> Scores are an aid, not an exam: a phone-level model can disagree with a human listener, especially for accents it has seen less of.

## Privacy

**Practising needs no account or server, and there is no telemetry.** Your recordings, history and settings are stored locally in the app data directory. The app only uses the network for the following:

| Purpose                                    | Service                      | When                   |
| ------------------------------------------ | ---------------------------- | ---------------------- |
| Speech models and dictionaries             | Hugging Face                 | When you download them |
| Captions and audio for Shadowing           | YouTube                      | When you open a video  |
| Update checks                              | GitHub                       | Can be turned off      |
| Illustrations for dictionary words         | Wikipedia, Wikimedia Commons | Can be turned off      |
| Converse, Translate, Writing and subtitles | Your AI provider             | Only if you set one up |
| Sync and Engclaw AI                        | Engclaw, Amazon Bedrock      | Only if you sign in    |

Your AI provider receives Converse messages with their short pronunciation summaries, Shadowing subtitles you translate, the text and context you run in Translate, and the question and text you ask for feedback on in Writing. For illustrations, only the word itself is sent to Wikimedia (`en.wikipedia.org`, `commons.wikimedia.org`, `upload.wikimedia.org`), with a generic Engclaw user agent, and pictures are cached locally. The full list is also shown in the app under **Settings → Privacy**.

### The optional Engclaw account

An account is only for Engclaw's own services. Signing in turns on sync, which keeps your flashcards and sets, practice results and the sentences you practised, game progress, coach conversations, saved translations, your writing and its feedback, and a few preferences in your account. Recordings are uploaded only if you turn that on. Synced data is encrypted in transit and at rest; it is not end-to-end encrypted.

If you choose the Engclaw AI provider, conversation text, the speech-analysis summary, sentences to translate and writing to check are sent to Engclaw's server and Amazon Bedrock, which may process them in any of its regions. We store token counts, never the text. Your audio is not sent for this.

## Models

Models are never committed. Two small ones, for speech detection and pitch, ship in the installer, as does the male practice voice. The rest are downloaded from Hugging Face Hub the first time a feature needs them, verified by SHA-256 checksum, and stored in the app data directory (you can change the folder in Settings → AI models). The app uses a fixed set of models, pinned by revision in [`apps/desktop/resources/models.json`](apps/desktop/resources/models.json); licenses are listed in [MODEL_LICENSES.md](MODEL_LICENSES.md). The selected learning language determines which models are needed. Mandarin uses its own ASR model and the bundled espeak-ng Mandarin voice, and does not require the English transcription or Kokoro models.

| Model                                                             | Used for                                  | Download size | License    |
| ----------------------------------------------------------------- | ----------------------------------------- | ------------- | ---------- |
| Phone recognizer, `wav2vec2-lv-60-espeak-cv-ft`                   | Pronunciation, game                       | about 1.26 GB | Apache-2.0 |
| Speech recognition, Moonshine v2 Small (English)                  | Practice, Converse, generated transcripts | about 142 MB  | MIT        |
| Mandarin speech recognition, wav2vec2-large-xlsr-53-chinese-zh-cn | Mandarin Practice, Shadowing and Converse | about 1.28 GB | Apache-2.0 |
| Reference voice, Kokoro-82M                                       | Hear it, examples                         | about 93 MB   | Apache-2.0 |

The phone and Mandarin recognizers run at original fp32 precision; int8 was tested on the phone recognizer and rejected because it changed its output too much. English transcription uses Moonshine's official 8-bit files, and the reference voice its 8-bit file; both run on the CPU. See [docs/model-export.md](docs/model-export.md) for how the ONNX files are produced.

## Development

You need [Bun](https://bun.sh), Git, CMake and a C compiler (to build the bundled `espeak-ng` once). See [CONTRIBUTING.md](CONTRIBUTING.md) for the full walkthrough.

```bash
git clone https://github.com/pikann/engclaw.git
cd engclaw
bun install
bun run dev        # start the app in development mode
```

Before opening a pull request:

```bash
bun run lint
bun run typecheck
bun run test
```

`bun run package` makes an unpacked production build in `apps/desktop/release`.

| Path           | Contents                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------ |
| `apps/desktop` | Electron app: main process, renderer, utility process, end-to-end tests                          |
| `packages/*`   | Pronunciation scoring, prosody, YouTube adapter, IPC contract, i18n, models, dictionary and game |
| `scripts`      | Build-time data pipelines, espeak-ng build, performance tools                                    |
| `tests`        | Cross-package tests and golden data                                                              |

## Documentation

| Document                                      | Covers                                          |
| --------------------------------------------- | ----------------------------------------------- |
| [User guide](docs/user-guide.md)              | Every feature, settings and troubleshooting     |
| [Architecture overview](docs/architecture.md) | Processes, packages and data flow               |
| [Contributing](CONTRIBUTING.md)               | Setup, testing, golden data and adding a locale |
| [Translating](docs/translating.md)            | Interface translations                          |
| [Model export guide](docs/model-export.md)    | Producing and publishing the ONNX model files   |

## Contributing

Contributions are welcome: code, translations, bug reports and ideas. Start with [CONTRIBUTING.md](CONTRIBUTING.md); commits need a [Developer Certificate of Origin](CONTRIBUTING.md#developer-certificate-of-origin-dco) sign-off, and everyone is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

- **Bugs and feature requests:** [open an issue](https://github.com/pikann/engclaw/issues).
- **Security problems:** report them privately, as described in [SECURITY.md](SECURITY.md).

### Roadmap

Near-term focus: signed and auto-updating releases, accessibility and performance hardening, more interface languages, and more game content. The roadmap is a direction, not a promise.

## YouTube

Fetching captions and audio outside the official player may be against YouTube's Terms of Service. This feature is intended for personal, educational use only, and you are responsible for how you use it. Engclaw has no server that proxies YouTube; the requests are made from your own machine for the video you open. Engclaw is not affiliated with or endorsed by YouTube or Google. The extraction code is isolated in `packages/youtube` so it can be removed or replaced, and YouTube can change its behavior at any time, which may break the feature until the app is updated.

## License

Engclaw is licensed under the [GNU General Public License v3.0 or later](LICENSE) (`GPL-3.0-or-later`). It bundles the `espeak-ng` binary (GPL-3.0-or-later). Third-party notices are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) and in Settings → Licenses.

## Acknowledgements

Engclaw's scoring algorithm is a TypeScript port of OpenPronounce, used under the MIT License. Dictionary data comes from Open English WordNet, CMUdict, CC-CEDICT and Wiktionary-derived data; downloadable packs also use CFDICT and HanDeDict. Each keeps its own licence (see [dictionary sources](apps/desktop/resources/data/DICTIONARY_SOURCES.md)). If you are a rights holder and want content removed, open an issue or contact the maintainers and it will be removed promptly.
