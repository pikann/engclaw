# Engclaw user guide

Engclaw helps you practise English pronunciation. Speech is scored on your computer and no account is needed. Your audio is uploaded only if you sign in and turn on recording sync.

## First-run setup

A new installation opens a short setup in the full window. Every step can be skipped, closing the app resumes at the same step, and **Settings → General** runs it again.

![The dictionary step of first-run setup](media/setup.png)

1. **Languages**: the app's language (preselected from your system) and the language to learn.
2. **Speech models**: download or update them. A download carries on while you move to the next step.
3. **Dictionaries**: turn on the dictionaries you want and pick the default. See [Your dictionaries](#your-dictionaries).

Nothing is downloaded unless you press the button that says how much. If you upgrade from an earlier version, you see only the steps that have something to do, such as an updated model or a dictionary in your language.

## Home

![Home with one card per feature](media/home.png)

Home has one card per feature: Practice, Shadowing, Dictation, Converse, Game, IPA learning, Translate, Writing, Dictionary and Flashcards (Mandarin learners see the ones that support Chinese). The Flashcards card shows how many cards are due. Select a card to open it. At most one notice appears above them, only when something needs doing: you are offline, models are downloading, missing or outdated. Without an AI provider the Converse, Translate and Writing cards say they need one.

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

- **Read aloud**: type or paste a sentence, press the record button, read it, and stop (or let it stop after silence). The pronunciation guide for your text sits to the right: a picture of the mouth and tongue moves in time with the **Hear** buttons, and picking a word (or Mandarin syllable) shows how to shape it.
- **Speak freely**: say anything; Engclaw transcribes it and scores your sounds against what you said.

The result shows an overall score out of 100 and, beside it, **Accuracy** (sounds said as expected), **Words** (words the app recognised; not part of the score) and **Pace** (your speed against the reference voice; 100 is as fast or faster). Tabs show **Result**, **Phonemes**, **Pitch** and **Words**:

- **Phonemes** compares the sounds you made with the expected sounds, and marks the differences.
- **Pitch** and energy charts compare your intonation with a reference.
- **Words** lists the words to work on. Press **Hear it** (or select a single sound) to see the mouth shape (front view) and a side view of where the tongue, jaw and lips go, animated together (a blue zigzag marks voiced sounds, a dashed arrow marks nasal sounds).
- **Hear it** plays the reference voice, so you can compare by ear.

### Practice voice (English)

Choose a **Female** or **Male** voice in **Settings → General → Practice voice (English)**, where **Play sample** lets you listen. The default is female.

The choice changes both what you hear (examples, the game, cards and voice chat) and the reference your recordings are scored against. The two voices speak at about the same pace, so their scores are close, but not identical: in our test on 600 recordings a score differed by about 1.4 points on average, and by 5 points or more for about 4 recordings in 100. Intonation comparisons that use the voice as the reference can differ more. Single mouth sounds (IPA) and Mandarin do not use this setting. The male voice is included with the app, so nothing extra is downloaded.

Your attempts are saved in **History**, where you can replay recordings, delete attempts, and export or import them as a file. Recording is capped at 15 minutes per clip.

Microphone blocked? On macOS open System Settings → Privacy & Security → Microphone and enable Engclaw; on Windows open Settings → Privacy & security → Microphone and allow desktop apps. Then restart the app.

## Shadowing

Shadowing means repeating a speaker as closely as you can, in time.

1. Open **Shadowing** and paste a YouTube link. The video needs captions (CC); videos without a transcript cannot be used.
2. The transcript is split into sentences. Play a sentence, loop it, then record yourself and read your score and the words to fix.
3. To test listening instead, use [Dictation](#dictation).
4. Turn on **IPA** to show phonetic spelling under the words.
5. Turn on **Translation** to show the current subtitle in your interface language. The toggle is off by default. When enabled, it sends the displayed subtitle text to the AI provider you configured in **Settings → AI provider**.

Recent videos are listed so you can come back to them. Shadowing needs an internet connection and relies on YouTube; see the YouTube note in the [README](../README.md#youtube).

## Dictation

**Dictation** (in the sidebar) trains your ears on a YouTube video. It uses the same kind of link and captions as Shadowing, and needs an internet connection.

1. Open **Dictation** and paste a YouTube link. The video needs captions (CC).
2. Each sentence plays with some of its words blanked out. Listen, then type each missing word. **Space** moves to the next blank.
3. Press **Check** (or **Ctrl/⌘+Enter**). Each blank is marked correct, almost (the correct spelling is shown) or wrong (the answer is shown).
4. Move on to the next sentence, or press **Retry sentence** to try it again. **New blanks** hides a different set of words.
5. The **Hide** menu sets how many words are blanked (10% to 100%). **Plays** sets how many times a sentence plays automatically, and **Auto-advance after check** moves on when you got it right.

The sentence list shows your score for each sentence, and **Words to review** collects the words you missed. Press **?** to see the keyboard shortcuts.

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

Search a word to see its definitions, IPA and audio, examples, synonyms and antonyms (per meaning, with a summary on top; select one to open it), and a picture for concrete words (from Wikimedia Commons; this can be switched off in **Settings → General**). The **Roots & family** tab shows word origins and related words. With an AI provider, **Write examples with AI** under the definitions writes three example sentences for the word's main meanings, with a translation in the app's language; each can be heard, and **Write new examples** writes others. They are not saved (only the word, its language and its first meanings are sent). Words can be added to flashcards; the number of new cards and reviews per day is set in Settings. Select any word in a result or transcript to look it up.

### Your dictionaries

As on an e-reader, several dictionaries can be in use for each learning language. One is the **default** and answers first; at lookup you can switch to the others. If the default has no entry for a word, the next one answers and is named. The built-in dictionary keeps providing pronunciation, roots, synonyms, flashcards and **Ask the agent**.

Manage them in **Settings → Dictionaries**: switch each on or off, set the default, reorder, update and delete (built-in ones cannot be deleted).

**Download a ready-made dictionary.** Packs are built from Wiktionary, CFDICT and HanDeDict and work offline once downloaded. A pack is offered only where the open data covers enough common words (70% for English, 60% for Chinese); entry quality varies and is not reviewed by hand.

| Learning | Ready-made packs in                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| English  | Arabic, Bulgarian, Catalan, Chinese, Czech, Danish, Dutch, Finnish, French, German, Greek, Hungarian, Italian, Japanese, Korean, Norwegian, Polish, Portuguese, Romanian, Russian, Spanish, Swedish, Thai, Turkish, Ukrainian, Vietnamese |
| Chinese  | French, German, Japanese, Korean, and Chinese definitions (English is built in)                                                                                                                                                           |

There is no ready-made English pack yet for Bengali, Croatian, Estonian, Filipino, Hebrew, Hindi, Indonesian, Latvian, Lithuanian, Malay, Marathi, Persian, Serbian, Slovak, Slovenian, Swahili, Tamil, Telugu or Urdu, and none from Chinese into languages outside the table. For these, import a dictionary of your own.

**Import your own.** Choose or drop the files, then confirm the language pair. An imported dictionary is turned on and becomes the default. It stays on your computer, and its text is never sent to an AI provider.

| Format   | Files                                                             | Notes                                                                                     |
| -------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| StarDict | `.ifo`, `.idx`, `.dict` or `.dict.dz`, optional `.syn` and `res/` | Pick the `.ifo`, or a zip or tar archive (`.tar.gz`, `.tar.bz2`, `.tar.xz`)               |
| MDict    | `.mdx`, with a matching `.mdd` for pictures, sounds and styles    | Files marked encrypted are refused, including those that only scramble their index        |
| Kindle   | `.mobi`, `.prc` or `.azw` dictionaries                            | DRM-protected books and books that are not dictionaries are refused; DRM is never removed |

Speex (`.spx`) sounds are kept but cannot be played.

## Flashcards

**Flashcards** keeps the words, phrases and idioms you want to remember, and schedules reviews so each card comes back just before you would forget it. The number of new cards and reviews per day is set in **Settings → General**.

**Adding cards.** Add a word from the Dictionary, a phrase or idiom from a Translate analysis, or the target of a game chapter with **Add card**. You can also make one by hand with **New card**: type the word, phrase or idiom, pick its kind, and add a meaning and a note. A card is one entry however it is capitalised, so _Break the ice_ and _break the ice_ are the same card; if it already exists, Engclaw offers to add that card to the set instead, keeping its review history. A card holds up to 120 characters.

**Sets.** Cards live in sets, such as _My words_ or _Job interview_; one card can be in several sets. Create, rename and delete sets from the list. In a set, **Cards** lets you search, filter by kind, and select cards to move, copy, take out of the set or delete. To move one card, use the folder button on its row; **Move to** can also make a new set. Moving from **All cards** leaves the card in the chosen set only. Deleting a set asks what to do with cards that are in no other set: delete them too, or keep them in another set. Deleted cards leave every set, but their past reviews still count in your stats.

**Review, Quiz and Stats.** **Review** shows each due card; reveal the back (Space) and grade how well you knew it. The back shows the meaning, the note and the examples. **Quiz** asks multiple-choice questions from the set, and **Stats** shows how the set is going.

**Examples.** On the back of a card, or when you edit it, you can add your own example sentence. With an AI provider, **Write examples with AI** writes three examples that fit the card's kind (an idiom is used in its figurative sense) with a translation in the app's language; **Write new examples** replaces them and keeps the ones you wrote yourself. Each example can be heard and deleted.

**New set with AI** (needs an AI provider). Describe what you want to learn, for example _a job interview as a software developer_, and pick a level, a size (10, 20 or 30) and which kinds to include. Engclaw suggests a name and cards with their meanings and an example. Untick the ones you don't want, edit a meaning, or ask for more, then **Create set**. Nothing is saved before that. Cards you already have are linked to the new set instead of copied. A provider may refuse a topic; the app then says so.

**Play** (English cards). Every set has a pronunciation game: each English card is a chapter of the Game, said five times to pass, with up to three stars. The tab shows how many cards you have passed, and **Start playing** or **Keep playing** takes you to the next card. Cards in other languages are skipped. If you turn on **Count game passes as reviews** in **Settings → General**, passing a card also counts as a review graded Good.

**Speak** (English and Chinese cards). Practise saying the cards of a set, or of all cards. The Speak tab lists them; **Start speaking**, or pick a card to start from. Each card opens on a screen like a Game chapter: the card with its sounds, meaning, **Hear the reference**, mouth and tongue and examples on the left, and after you record, the full result on the right: score, accuracy, each word, the sounds and the pitch. Record as often as you like; the dots at the top show which cards were clear and which need practice, and a dot opens its card. **Next card** and **Previous** move through the set. At the end you see the average score and every card's last result, with **Practise these again** for the cards that need practice. Speak keeps your attempts in History, but does not count as a review and does not change your game stars. Cards in other languages are left out, and the tab says how many.

**Sharing a set.** **Export** in a set saves it as a CSV file you can send to someone; only the cards are shared (text, kind, language, meaning, IPA, note and examples), never your reviews. **Import set** reads such a file, or one you made in a spreadsheet (only a `text` column is needed). You first see a preview: the set's name, which you can change, which cards are new and which you already have, and any rows left out with the reason. Nothing is saved before **Import**. Cards you already have keep their content and progress and join the new set. A file can be up to 5 MB and 5,000 rows.

**What is sent:** for examples, the card's text, kind, language and meaning; for a new set, your description, level, size and kinds, plus the cards already suggested so they are not repeated. Your cards and reviews otherwise stay on your computer.

## Translate (optional)

Translate works with the AI provider you set up in **Settings → AI provider**.

1. Choose the languages. **From** is detected for you until you pick one; if the detected language is wrong, choose it and the text runs again.
2. Type or paste up to 5,000 characters.
3. Optionally fill in **Context** with the kind of writing it is, for example _An email to my boss_ or _A social media post_, so the suggestions suit that place.
4. Press **Translate**, or Ctrl/⌘ + Enter.

The text box stays editable. To look up a word you typed, select it and press **Look up**. Sentences get about three options, the first one recommended; a word or short phrase gets its meanings. **Select any English or Chinese word** to open the dictionary, whatever language you are learning.

**Correction.** Use the same language for **From** and **To** to have a sentence corrected: you see what changed (struck through and underlined), why, and a couple of more natural ways to say it. A single misspelled word gets spelling suggestions.

**Analyze.** Press **Analyze**, or Ctrl/⌘ + I, to break a sentence or paragraph of up to 2,000 characters down: what it means, its register and tone, and where it is used, then its grammar, idioms and phrasal verbs, useful phrases and collocations, harder words, and notes on context and culture. Explanations are in the app's language. The analysed words are underlined in the text; point at one, or move to it with Tab, to light up its explanation, and the other way round. A paragraph is shown one sentence at a time, with a short summary. From an item you can hear it, open a word in the dictionary or ask the agent about it.

**History** keeps the last 100 results on your computer, analyses included; reopening one sends nothing. You can delete entries, clear them or switch saving off.

**What is sent:** the text and the context you run, with the chosen languages, to your provider. Nothing is sent while you type, and Engclaw never reads your selection or clipboard.

### Quick access

On from the start: the tray icon, the shortcut, the floating button and starting at login. Change or turn off any of them in **Settings → Quick access**.

- Closing the main window leaves Engclaw in the menu bar or tray. Quit from the tray menu.
- The small window also has a **Dictionary** tab to search a word directly.
- Its **Analyze** button shows a compact analysis; Esc stops one that is running. **Open in Engclaw** carries the text and its result to the main window. In **Settings → Quick access** you can have the small window open on Analyze instead of Translate.
- **Alt+Shift+T** (⌥⇧T on macOS) opens a small translate window over whatever you are doing; press it again or Esc to close. Pin it to keep it open. You can change or turn off the shortcut. On macOS it takes over the character that combination types.
- The **floating button** rests half hidden at a screen edge; drag it to either side of any screen.
- **Start at login** (installed versions) starts Engclaw in the tray without a window.

Platform limits: macOS cannot tell an app that another one already uses a shortcut, so press it once to check. On Linux under Wayland there is no floating button, and the global shortcut depends on your desktop. A desktop without a tray (GNOME without a tray extension) cannot turn quick access on. These Windows and Linux limits come from the platform documentation and have not yet been verified on real machines.

## Writing (optional)

Writing gives IELTS-style feedback on English you write. It works with the AI provider you set up in **Settings → AI provider**, and is shown while you are learning English.

1. Open **Writing** and choose the type: an IELTS Task 2 essay, a General Training Task 1 letter, an Academic Task 1 report, or free writing.
2. Type or paste the question, or press **Suggest a question** (Task 2 and letters). The app cannot read images, so for an Academic report describe what the chart shows.
3. Write. The draft is saved as you type, the words are counted against the minimum, and you can start the exam timer.
4. Press **Get feedback**, or Ctrl/⌘ + Enter.

You get a band from 0 to 9 for each of the four criteria with strengths and things to improve, an overall band, the mistakes marked in your text with a correction and a reason, and what to work on first. Free writing is corrected without a band. **Write an improved version** rewrites your text at a slightly higher level and shows what changed. Check the same piece again after revising it to compare attempts; **My writing** lists every saved piece.

The bands are an AI estimate, not an official IELTS score, and they depend on the model you use. Engclaw is not affiliated with IELTS. One check takes up to 6,000 characters. The question and your text are sent to your AI provider.

## Converse (optional)

Converse is a speaking-practice chat with an AI agent. It needs a provider you set up in **Settings → AI provider**: an OpenAI-compatible API (OpenAI, Gemini, OpenRouter) or a local server such as Ollama or LM Studio. Converse sends your conversation text, your messages for grammar feedback, and short pronunciation summaries to that provider: for a spoken message, the score, up to three words with a sound to work on (how the word should sound, how to make that sound and what was heard), and your pace and intonation. If you turn on **Translation** in Shadowing, the provider also receives the displayed subtitle text. Your audio stays on your device. API keys are stored encrypted on your device. Without a provider the rest of the app works normally.

Speak with the microphone button. If the app writes your words wrong, you can correct them (below).

### Pronunciation feedback (English)

After you speak, up to three words with a sound that came out unclear are marked in your message (with captions hidden, a small label says how many words to check). Select a marked word:

- The app first asks **Did you say “…”?**, because speech recognition can write down the wrong word. **Yes** opens the sound: how to make it, similar example words, **Hear the reference**, **Show mouth**, **Play mine** and **Try again**, which records that word on its own and judges the new recording by the same rule that marks words; **Play mine** then plays your latest try. **No** lets you correct your latest message; on an older one it removes the mark.
- The agent may mention a word you confirmed. For a word you have not confirmed, it only treats it as possibly misheard.

Checks are an aid and can be wrong: some marked sounds will have been fine, and some real mistakes are not marked. Choose **Off**, **Light**, **Balanced** (default) or **Detailed** under **Settings → General → Pronunciation feedback**. Light marks only the clearest problems; Detailed marks more, with more false alarms.

### When your words are written wrong

If your latest message was spoken, select **Not what you said?** under it. Type what you meant, or pick a word to see similar-sounding words, each with its sounds and a **Hear** button. **Check again** compares the same recording with your text, so you don't need to repeat it, then replaces the message and makes a new reply. Every word you changed is then marked and its help opens straight away, with no “Did you say” question: what the app heard, how the word should sound, and **Hear the reference** and **Try again**. A sound is named only when the check finds one to suggest, and is worded as “may be” when it is less sure. The agent’s new reply also helps you say the word. If the text doesn't match the recording, you can keep editing or send it without pronunciation feedback. In Mandarin the corrected text is sent without a pronunciation check.

The recording of your latest spoken message is kept only in memory for this, and for **Play mine**. It is not saved, so after your next message, or after you leave the conversation or restart the app, those two are no longer available for it. The marks and your answers are saved with the conversation on your device.

### Grammar feedback

After each message you say (or type into **Ask the agent**), the app asks your AI provider to check its grammar. This runs beside the agent's reply and never holds it up. Under your message you then see one of:

- **Grammar**: your sentence with the wrong words struck through and the fixes underlined, a short reason for each change, and up to two more natural ways to say it.
- **Say it more naturally**: your grammar is right, but a native speaker might put it differently. Each suggestion shows its tone, such as casual or polite, and has a **Hear** button.
- **Looks good**: nothing to change.

Punctuation and capital letters never count as mistakes, because speech has none. One-word answers such as "yes" are not checked, and neither are the questions the app writes for you from the dictionary or a game chapter. If a check fails, the reason is shown with **Try again**, and the conversation carries on. The feedback is saved with the conversation on your device.

Each check is one more request to your AI provider (and counts toward an Engclaw plan's usage). Turn it off under **Settings → General → Grammar feedback**; then no check is sent.

## Settings

- **General**: interface language, practice voice, pronunciation and grammar feedback in Converse, theme, silence auto-stop, update check on launch, dictionary illustrations, flashcard limits, counting game passes as reviews, running setup again.
- **Quick access**: the tray, shortcut, floating button and starting at login.
- **AI models**: model status, sizes, folder.
- **Dictionaries**: your dictionaries, downloads and import.
- **AI provider**: provider setup for Converse, Translate, Writing, Shadowing translation, and AI examples and sets in Flashcards.
- **Privacy**: what stays on your device and the only connections the app makes.
- **Licenses**: third-party notices.
- **Delete all data** removes history, translations, writing, recordings and preferences. Downloaded models are kept.

## Troubleshooting

- **Scoring feels slow**: the models are large. The first attempt after launch loads them; later ones are faster. Close other heavy apps and keep enough free memory.
- **Download fails**: check your connection and disk space; it resumes where it stopped.
- **A YouTube video won't load**: pick another video with captions. YouTube changes can break this feature until the app is updated.
- **Feedback**: click **Feedback** at the bottom of the sidebar to report a bug or request a feature on GitHub (a free GitHub account is needed).
- **Something else**: search [Issues](https://github.com/pikann/engclaw/issues) or open a new one.

## Learning language: English or Chinese (China)

Use **Learning language** in the top bar to select **English** or **Chinese (China)**. This is separate from the interface language in Settings. The choice is saved across restarts. Switching starts a new practice session, stops playback and clears the previous dictionary selection and shadowing session.

| Feature                    | English                                      | Chinese (China / Mandarin)                                                                                                                                                 |
| -------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dictionary                 | English definitions, IPA, roots and families | Offline CC-CEDICT; search simplified/traditional characters, pinyin with or without tones, or English definitions; display simplified Chinese, pinyin and English meanings |
| Practice                   | Existing phone-level scoring                 | Record or import audio; recognize Mandarin and compare characters against your sentence; free speaking uses Mandarin transcription                                         |
| Hear reference             | Kokoro                                       | Bundled espeak-ng Mandarin voice (basic synthetic speech)                                                                                                                  |
| Shadowing                  | English captions, IPA                        | Mandarin captions (`zh`, `zh-CN`, `zh-Hans`, `cmn`), pinyin, Chinese word lookup and recording                                                                             |
| Dictation                  | English captions                             | Mandarin captions                                                                                                                                                          |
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
