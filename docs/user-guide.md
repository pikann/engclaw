# Engclaw user guide

Engclaw helps you practise English pronunciation. Everything runs on your computer: there is no account, and your audio is never uploaded.

## First run: download the models

The first time you use a scoring feature, Engclaw asks to download its speech models. The dialog shows each model's name, size and license and the free space on your disk.

- Total download is about 1.5 GB. You can pause and resume; an interrupted download continues where it stopped, and every file is checked against a checksum.
- Models are stored in the app data folder. To put them on another drive, open **Settings → AI models → Change folder** (or "Advanced: download location" in the dialog). Models already downloaded are not moved.
- Once installed, practice and the game work offline.
- After an update that replaces a model, the app asks to download the new one and then deletes the old files.

| Model              | Needed for                   |
| ------------------ | ---------------------------- |
| Phone model        | Pronunciation, Game          |
| Speech recognition | Speak freely, Converse       |
| Voice (Kokoro)     | Hear the reference, examples |

## Practice

Open **Practice** and choose a mode:

- **Read aloud**: type or paste a sentence, press the record button, read it, and stop (or let it stop after silence).
- **Speak freely**: say anything; Engclaw transcribes it and scores your sounds against what you said.

The result shows an overall score out of 100 and, beside it, **Accuracy** (sounds said as expected), **Words** (words the app recognised; not part of the score) and **Pace** (your speed against the reference voice; 100 is as fast or faster). Tabs show **Result**, **Phonemes**, **Pitch** and **Words**:

- **Phonemes** compares the sounds you made with the expected sounds, and marks the differences.
- **Pitch** and energy charts compare your intonation with a reference.
- **Words** lists the words to work on. Press **Hear it** (or select a single sound) to see the mouth shape (front view) and a side view of where the tongue, jaw and lips go, animated together (a blue zigzag marks voiced sounds, a dashed arrow marks nasal sounds).
- **Hear it** plays the reference voice, so you can compare by ear.

Your attempts are saved in **History**, where you can replay recordings, delete attempts, and export or import them as a file. Recording is capped at 15 minutes per clip.

Microphone blocked? On macOS open System Settings → Privacy & Security → Microphone and enable Engclaw; on Windows open Settings → Privacy & security → Microphone and allow desktop apps. Then restart the app.

## Shadowing

Shadowing means repeating a speaker as closely as you can, in time.

1. Open **Shadowing** and paste a YouTube link. The video needs captions (CC); videos without a transcript cannot be used.
2. The transcript is split into sentences. Play a sentence, loop it, then record yourself and read your score and the words to fix.
3. Switch the **Mode** to **Dictation** to test listening instead: sentences are played with some words blanked out, you type what you hear, then press **Check**. A summary lists the words to review and lets you practise them.
4. Turn on **IPA** to show phonetic spelling under the words.
5. Turn on **Translation** to show the current subtitle in your interface language. The toggle is off by default. When enabled, it sends the displayed subtitle text to the AI provider you configured in **Settings → AI provider**.

Recent videos are listed so you can come back to them. Shadowing needs an internet connection and relies on YouTube; see the YouTube note in the [README](../README.md#youtube).

## Pronunciation game

The **Game** is a map of chapters, each focused on a word, phrase or idiom. Say it correctly five times to pass a chapter. Stars (up to three per chapter) are kept as your best result, and later chapters unlock as you pass earlier ones. Use the arrow keys to move around the map, or switch to the list view.

## IPA learning

**IPA learning** (in the sidebar, English only) teaches the sounds of American English as a game. Its map has five worlds, one per family of sounds. Select a sound to preview it, then play its chapter:

1. **Meet** the sound: hear it, see the mouth and tongue, and read how to make it.
2. **Listen**: hear one of two nearly identical words and pick it, five times.
3. **Say** five words. A word passes when the chapter's sound is clear; after two misses you can leave it for later.
4. **Challenge**: say a sentence full of the sound.

Every world is open from the start, and sounds open in order within each world. Stars (up to three) reward a good ear and few recordings. Your best result is kept and is part of history export and import. Sounds that the scorer cannot tell apart share a chapter: /ɔ/ with /ɑ/, and /ɝ/ with /ɚ/.

## Dictionary

Search a word to see its definitions, IPA and audio, examples, synonyms and antonyms (per meaning, with a summary on top; select one to open it), and a picture for concrete words (from Wikimedia Commons; this can be switched off in **Settings → General**). The **Roots & family** tab shows word origins and related words. Words can be added to flashcards; the number of new cards and reviews per day is set in Settings. Select any word in a result or transcript to look it up.

## Converse (optional)

Converse is a speaking-practice chat with an AI agent. It needs a provider you set up in **Settings → AI provider**: an OpenAI-compatible API (OpenAI, Gemini, OpenRouter) or a local server such as Ollama or LM Studio. Converse sends your conversation text and short pronunciation summaries to that provider. If you turn on **Translation** in Shadowing, the provider also receives the displayed subtitle text. Your audio stays on your device. API keys are stored encrypted on your device. Without a provider the rest of the app works normally.

## Settings

- **General**: language (English or Vietnamese), theme, silence auto-stop, update check on launch, dictionary illustrations, flashcard limits.
- **AI models**: model status, sizes, folder.
- **AI provider**: provider setup for Converse and Shadowing translation.
- **Privacy**: what stays on your device and the only connections the app makes.
- **Licenses**: third-party notices.
- **Delete all data** removes history, recordings and preferences. Downloaded models are kept.

## Troubleshooting

- **Scoring feels slow**: the models are large. The first attempt after launch loads them; later ones are faster. Close other heavy apps and keep enough free memory.
- **Download fails**: check your connection and disk space; it resumes where it stopped.
- **A YouTube video won't load**: pick another video with captions. YouTube changes can break this feature until the app is updated.
- **Feedback**: click **Feedback** at the bottom of the sidebar to report a bug or request a feature on GitHub (a free GitHub account is needed).
- **Something else**: search [Issues](https://github.com/pikann/engclaw/issues) or ask in [Discussions](https://github.com/pikann/engclaw/discussions).

## Learning language: English or Chinese (China)

Use **Learning language** in the top bar to select **English** or **Chinese (China)**. This is separate from the interface language in Settings. The choice is saved across restarts. Switching starts a new practice session, stops playback and clears the previous dictionary selection and shadowing session.

| Feature                    | English                                      | Chinese (China / Mandarin)                                                                                                                                                 |
| -------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dictionary                 | English definitions, IPA, roots and families | Offline CC-CEDICT; search simplified/traditional characters, pinyin with or without tones, or English definitions; display simplified Chinese, pinyin and English meanings |
| Practice                   | Existing phone-level scoring                 | Record or import audio; recognize Mandarin and compare characters against your sentence; free speaking uses Mandarin transcription                                         |
| Hear reference             | Kokoro                                       | Bundled espeak-ng Mandarin voice (basic synthetic speech)                                                                                                                  |
| Shadowing                  | English captions, IPA                        | Mandarin captions (`zh`, `zh-CN`, `zh-Hans`, `cmn`), pinyin, Chinese word lookup, dictation and recording                                                                  |
| Converse                   | English speaking partner                     | Mandarin speaking partner with simplified Chinese replies, Mandarin transcription and speech; requires your AI provider                                                    |
| History                    | English attempts                             | Mandarin attempts, stored separately by language                                                                                                                           |
| Game, roots and flashcards | Existing English corpus                      | Not yet available; English content is not shown as Mandarin material                                                                                                       |

The Mandarin model (`asr-zh`, about 1.28 GB) is downloaded with the usual consent prompt when first needed. Dictionary lookup, pinyin and synthesized Mandarin speech do not require that download. From source, build the bundled speech executable with `bun run --cwd apps/desktop espeak` (requires CMake and a C/C++ compiler). Packaged apps include it.

**Mandarin scoring is experimental character recognition accuracy**, calculated as `100 × max(0, 1 − character edits / reference character count)`, ignoring punctuation and spaces. It does not measure phoneme accuracy, tone accuracy, or acoustic similarity. A recognizer can accept a mispronunciation or mishear correct speech. English phoneme and acoustic score tiles are omitted for Mandarin. The English stress/prosody guide is disabled for Mandarin; a shadowing recording can still show the pitch comparison with the original clip, without claiming a tone grade.

CC-CEDICT definitions are English, even with a Vietnamese interface. Source and license details: [dictionary data attribution](../apps/desktop/resources/data/DICTIONARY_SOURCES.md).

### Videos without CC captions

Some Chinese videos have subtitles drawn into the image, with no downloadable YouTube CC track. If no matching track is available, click **Generate transcript from audio**. Engclaw downloads audio in small windows and runs the selected local speech recognizer. If the model is missing, the usual model-download consent prompt appears first. Progress is shown in seconds; Cancel stops the operation. A complete transcript is cached with the video and reused on subsequent opens. Recognized words can be wrong and the 20-second segment timings are approximate; this is not OCR of subtitles drawn into the video.

YouTube can refuse audio downloads (HTTP 403) even when the video plays in its embedded player. In that case generation stops, displays the download error, and does not save an incomplete transcript. Retry later or use another video.

Mandarin comparison normalizes simplified and traditional characters to simplified orthography before calculating character accuracy. Original caption text is preserved for display. Traditional dictionary clicks resolve through the exact traditional aliases in CC-CEDICT, and pinyin is displayed without IPA slash delimiters.

## Interface languages

Choose the language of menus, buttons and messages in **Settings → General → Language**, or from the **Language** menu of the app (type to search by name). On first launch Engclaw follows your system language when it has a matching translation. The first setup step shows that choice with a searchable list, next to the language you want to learn (English or Mandarin; the game and IPA learning are English only for now).

Available languages: English, Tiếng Việt, Español, Português (Brasil), Français, Deutsch, Italiano, Polski, Русский, Українська, Türkçe, Bahasa Indonesia, 简体中文, 繁體中文, 日本語, 한국어, Nederlands, Svenska, Norsk bokmål, Dansk, Suomi, Čeština, Slovenčina, Magyar, Română, Български, Ελληνικά, Hrvatski, Српски, Slovenščina, Lietuvių, Latviešu, Eesti, Català, Português (Portugal), Bahasa Melayu, Filipino, ไทย, हिन्दी, বাংলা, मराठी, தமிழ், తెలుగు, Kiswahili, العربية, فارسی, עברית, اردو.

Arabic, Persian, Hebrew and Urdu mirror the interface to read right to left; learning text, charts and IPA stay left to right. The macOS microphone prompt follows your system language for English, Vietnamese, Spanish, Portuguese (Brazil), French, German, Italian, Polish, Russian, Ukrainian, Turkish, Indonesian, Chinese, Japanese and Korean. The Windows installer does so for those and for Dutch, Danish, Swedish, Norwegian, Finnish, Portuguese (Portugal), Czech, Slovak, Hungarian, Arabic and Thai.

Pronunciation tips for specific mouth and tongue movements stay in English until a person who knows phonetics has reviewed a translation. Want to help translate or review a language? See [Translating Engclaw](translating.md).
