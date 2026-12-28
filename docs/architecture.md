# Architecture overview

Engclaw is an Electron app that does its speech work locally and needs no server for practice. An optional account adds sync and a hosted AI provider. This page is the short version for contributors.

## Processes

```text
Renderer (React, sandboxed)  <-- typed IPC via preload -->  Main process (Node)
                                                              |  MessagePort
                                                              v
                                                     Utility process (ML)
```

- **Renderer** (`apps/desktop/src/renderer`): React UI, audio capture and playback, i18n. No Node access. Loaded from a custom `app://` protocol, with a strict CSP.
- **Preload** (`apps/desktop/src/preload`): the small typed API exposed with `contextBridge`.
- **Main** (`apps/desktop/src/main`): app lifecycle, windows, IPC handlers, model downloads, YouTube access, SQLite storage (history, dictionary, flashcards and their sets, game, per-set game and IPA learning progress), the AI provider/agent (Converse, Translate and its analysis, Writing feedback, flashcard examples and AI-made sets), auto-update.
- **Utility process** (`apps/desktop/src/utility`): runs `onnxruntime-node` (WebGPU with CPU fallback), the model adapter, Moonshine transcription (split at pauses by the Silero speech detector), the bundled `espeak-ng` phonemizer, Kokoro text-to-speech, SwiftF0 pitch tracking, and the scoring pipeline.

Audio flow: the renderer records, resamples to 16 kHz mono, and sends the buffer over IPC to the utility process, which returns a JSON analysis.

### Local API

For other apps on this computer (first Engclaw World), the main process can serve a small HTTP and WebSocket API (`main/local-api`) that records, transcribes, scores and speaks with the models above. Nothing listens until it is started. It binds `127.0.0.1` on a random port, and every request needs that launch's secret, the exact `Host` and no `Origin`. A window that is never shown records, with the same recorder as practice. The app's header says when an app is connected or uses the microphone or speech AI.

## Packages

| Package                 | Purpose                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/pronounce`    | Pure TypeScript scoring: CTC decode, phone comparison, forced alignment, DTW, the score. No Electron or DOM imports, so it runs in plain Node tests. |
| `packages/prosody`      | Pitch contours, intonation, word prosody and energy; the pitch itself is an input.                                                                   |
| `packages/ipc-contract` | zod schemas and types for every IPC call, shared by main, preload and renderer.                                                                      |
| `packages/models`       | Model catalog schema and the download manager (resume, checksum, atomic install).                                                                    |
| `packages/youtube`      | YouTube adapter, isolated so it can be replaced or removed.                                                                                          |
| `packages/dictionary`   | Dictionary lookup and flashcard scheduling.                                                                                                          |
| `packages/game`         | Game rules (attempt evaluation, stars) and IPA learning content and rules.                                                                           |
| `packages/i18n`         | Locale files and helpers.                                                                                                                            |

## Models and data

- `apps/desktop/resources/models.json` pins each model's Hugging Face repo, revision and per-file SHA-256. Models are downloaded at runtime, never committed.
- The speech detector (Silero VAD) and the pitch tracker (SwiftF0) are small enough to ship in the installer. `scripts/vad/fetch.mjs` and `scripts/pitch/fetch.mjs` fetch them at build time, checked by SHA-256. The male practice voice pack is shipped the same way (`scripts/voice/fetch.mjs`), so the `tts-ref` model stays unchanged.
- `apps/desktop/resources/data/` holds the dictionary and game-content SQLite databases, built by the scripts in `scripts/data`.
- `espeak-ng` is built from a pinned release by `scripts/espeak/build.sh` and shipped as a separate executable.

## Flashcards

Cards, sets and reviews are in the app's SQLite database (`apps/desktop/src/main/store/deck.ts`). A card is unique per language, kind and text, compared without case, and can belong to several sets. `set_game_progress` keeps the best result per set and card for the pronunciation game; game attempts record their `set_id`. SQLite foreign keys are off, so the store removes a card's set links and game progress itself when cards or sets are deleted. The AI writers (`apps/desktop/src/main/llm/flashcard-examples.ts` and `flashcard-set.ts`) send only the card or the topic, treat it as data rather than instructions, check the model's JSON, and can be cancelled; their IPC calls are `deck:examples` and `deck:setGenerate` (each with a cancel call), and `deck:setFromItems` creates a set from the chosen items in one transaction. The dictionary uses the same example writer through `dictionary:examples` (and `dictionary:examplesCancel`) with the word and its first senses; nothing is saved, and `components/dictionary/word-examples.tsx` keeps the results in memory for the session. Cards and the dictionary show examples with the shared `components/example-list.tsx`. Speaking practice needs no storage of its own: the Speak tab (`components/flashcards/set-speak.tsx`) opens `routes/flashcard-speak.tsx` (`/flashcards/speak?set=&card=`), which records each card with `useTake` (English or Chinese), shows the full result with `PronunciationResultSections`, saves attempts to the practice history, judges each attempt with `lib/word-check.ts` (every English word or Chinese character heard, no likely-wrong sound) and keeps the run in memory (`speak-run.ts`).

## Security rules

`contextIsolation` and `sandbox` on, no `nodeIntegration`, CSP, validated IPC only (zod), `setWindowOpenHandler` deny plus an https-only `openExternal` allow-list, and a permission handler allowing only the microphone. `tests/security.test.ts` guards some of these. Do not add generic fs/shell/ipcRenderer access to the renderer.

## More detail

The design decisions and specs live in the project's Paca docs (System Architecture, Decisions Log, ONNX Model Conversion & Delivery, OpenPronounce Algorithm Spec).
