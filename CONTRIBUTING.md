# Contributing to Engclaw

Thanks for helping out. Please read the [Code of Conduct](CODE_OF_CONDUCT.md) first. Questions and ideas are welcome in [GitHub Issues](https://github.com/pikann/engclaw/issues).

## Set up

You need:

- [Bun](https://bun.sh) (installs dependencies and runs scripts).
- Git.
- CMake and a C compiler (on Windows, an MSYS2 MINGW64 shell). The app bundles its own pinned `espeak-ng`, so players install nothing. `bun run dev`, `package` and `dist` build and stage it into `apps/desktop/resources/espeak-ng/` automatically the first time (`./scripts/espeak/build.sh` does the same by hand; `FORCE=1` rebuilds). The app looks for `ESPEAK_NG`, then that folder, then common install locations, then `PATH`. The unit tests do not need it.

Supported development machines are macOS on Apple Silicon, Windows x64 and Linux x64 (the `onnxruntime-node` binaries limit this).

```bash
git clone https://github.com/pikann/engclaw.git
cd engclaw
bun install
bun run dev
```

The first time you record, the app asks to download about 1.5 GB of models from Hugging Face. They are stored in the Electron user data folder (change it in Settings → AI models).

## Build, run and test

```bash
bun run dev          # run the app with hot reload
bun run lint         # ESLint
bun run typecheck    # tsc for every workspace
bun run test         # Vitest unit and golden tests (no models or network needed)
bun run build        # production build into apps/desktop/out
bun run package      # unpacked app in apps/desktop/release (needs espeak-ng staged)
bun run test:e2e     # Playwright end-to-end tests (see below)
bun run license:check
```

### Engclaw account (optional)

Signing in to an Engclaw account needs the cloud address, which a plain dev run does not have ("Signing in is not available in this build"). Copy `.env.example` to `.env` (git-ignored) in the repository root or in `apps/desktop`; fill in the staging values. `bun run dev` reads `ENGCLAW_*` lines from it, a real environment variable wins over the file, and a packaged build never reads the file (the release workflow bakes `ENGCLAW_CLIENT_ID` and `ENGCLAW_USER_POOL_ID` in from repository variables, and fails before building if either is missing or malformed).

Before opening a PR, `lint`, `typecheck` and `test` must pass. CI also runs `license:check` and a package build.

### End-to-end tests

The e2e tests drive the built app with Playwright and a fake microphone. They use the dev-only design-system route, so build with that flag first:

```bash
VITE_DESIGN_SYSTEM=1 bun run build
bun run test:e2e          # headless
bun run test:e2e:headed   # watch it run
```

On Linux without a display use `xvfb-run --auto-servernum bun run test:e2e`. CI runs this manually from the Actions tab.

Rebuild before re-running: the specs load the built `out/` folder, not your sources.

The helpers in `apps/desktop/e2e/support` let a spec cover practice, shadowing, game and converse without models or network:

- `audio.ts`: sound fixtures the fake microphone plays in a loop (`speech`, `speechThenSilence`, `speechThenClatter`, `silence`, `tone`, `quiet`). Pick one with `launchApp({ audio })`.
- `speech-stubs.ts`: replaces the on-device ASR, pronunciation analysis, intonation and TTS with scripted answers and logs each call with the RMS of the audio it received, which proves the fixture reached the app.
- `fake-llm.ts`: a scriptable OpenAI-compatible provider on a loopback port (replies, HTTP errors, broken streams, tool calls, stalls) that records every request.
- `launch.ts`: `launchApp`, plus `breakMic` / `fixMic` to simulate a denied, missing or busy microphone.
- `shadowing.ts`: opens a cached video session offline, with a stand-in for the YouTube player.

Chromium's fake mic only works with `--no-sandbox` (on macOS its audio service cannot open the WAV otherwise and records silence), so the launchers always pass it. Specs that need the real models still use `ENGCLAW_E2E_USER_DATA`.

## Regenerate the README GIFs

The GIFs in `docs/media` are recorded from the real UI by `apps/desktop/media/readme-gifs.spec.ts`. Like the e2e specs they use the fake microphone and the scripted speech engine and fake LLM, so they are deterministic and need no models, microphone or network (the shadowing video is a drawn look-alike of a video player, because the real one is a native view that screenshots cannot see, and it needs the network). The navigation sidebar is collapsed in every GIF. The quick translate GIF places live screenshots of the floating button and small window over a drawn mail app, since they are windows of their own. Requires `ffmpeg` on your `PATH`.

```bash
cd apps/desktop
bun run media                                             # build, then record all the GIFs
bunx playwright test -c playwright.media.config.ts -g game  # re-record one scene (needs a build)
```

Change what a GIF shows by editing its scene (scores, text, pauses). Keep each GIF under about 500 KB; the status bar is cropped automatically.

## How the code is organised

Read the [architecture overview](docs/architecture.md) first. In short:

- `apps/desktop/src/main`: privileged services (models, YouTube, SQLite, AI provider, updates).
- `apps/desktop/src/utility`: ML inference, phonemizer and the scoring pipeline.
- `apps/desktop/src/renderer`: React UI.
- `packages/pronounce` (and `prosody`): pure TypeScript scoring, tested in plain Node.
- `packages/ipc-contract`: zod schemas for every IPC call. Add a method here first; main, preload and renderer all depend on it.

Rules that are checked by tests or review: no Node APIs in the renderer, every IPC payload is validated, and no generic fs/shell access is exposed to the UI (see `tests/security.test.ts`).

### The overview video

`docs/media/tour.mp4` (and `tour.gif`, at the top of the READMEs) shows every feature with a caption. It is built from the same scenes, recorded at full resolution:

```bash
cd apps/desktop
bun run media:tour   # also needs Google Chrome, for the title and caption cards
```

Captions and which part of each scene is shown are in `apps/desktop/media/tour.ts`; re-check them after changing a scene. `ENGCLAW_TOUR_MASTERS=<folder>` reuses the recordings of an earlier run.

## Regenerate the golden data

The scoring port is tested against outputs from the Python [OpenPronounce](https://github.com/Halleck45/OpenPronounce) reference, stored in `tests/golden`. Regenerate only when you change the algorithm on purpose or move to a newer upstream commit. The steps (Python 3.10+, `espeak-ng`, `ffmpeg`, network on first run) are in [tests/golden/README.md](tests/golden/README.md). Record the new upstream commit there and explain the diff in your PR.

The dictionary and game content databases in `apps/desktop/resources/data` are built by the scripts in `scripts/data` (for example `bun scripts/data/build-dictionary.ts`). Crawlers cache under the git-ignored `.cache/`; never commit raw crawled pages. Read the `*_SOURCES.md` files next to the databases for licensing rules first.

## Bundled models

Two small models and one voice pack ship in the installer. `bun run vad` downloads the pinned Silero VAD model (speech detection) into `apps/desktop/resources/vad/`, and `bun run pitch` takes the pinned SwiftF0 model (pitch) out of its published Python package into `apps/desktop/resources/pitch/`. `bun run voice` downloads the pinned Kokoro voice pack of the male practice voice into `apps/desktop/resources/voices/`; it ships with the app so that an installed reference voice model is not downloaded again. All three check SHA-256. `bun run test`, `dev`, `package` and `dist` run them for you; run all three once before `test:e2e` on a fresh clone. The model files are git-ignored.

## Export or update models

Users cannot choose models; a model change is an app release that pins a new revision in `apps/desktop/resources/models.json`. The full procedure (ONNX export, verification, publishing, checksums) is in the [model export guide](docs/model-export.md).

## Translate

Most translators do not need Git: translate on Hosted Weblate once the project is open (setup and rules in [docs/translating.md](docs/translating.md)). Weblate sends your work as a pull request, and its commits must carry the DCO sign-off described below. If you prefer a pull request, follow [Add a locale](#add-a-locale) and run `bun scripts/i18n-report.ts` to see your language's completeness. Pronunciation guidance is its own file, `guide.json`, so a phonetics reviewer can check it separately. Product and phonetics terms are in `packages/i18n/glossary.csv`.

## Add a locale

1. Copy `packages/i18n/locales/en` to `packages/i18n/locales/<tag>` (a BCP 47 tag such as `fr`, `pt-BR` or `zh-Hant`) and translate every value in `common.json`, `guide.json` and `main.json` (a language may leave strings untranslated; they show English). Keep the keys and `{{placeholders}}` unchanged; plural keys (`_one`, `_other`) follow the target language's plural forms.
2. Add one entry to `packages/i18n/locales/meta.json`: `"<tag>": { "name": "<the language's own name>", "dir": "ltr" }` (`"rtl"` for right-to-left scripts). That is the only registration: the folder is discovered automatically in the app, the main process and the tests, and the language pickers read the name from this table. Do not add `language.<code>` keys.
3. The OS language is matched against the preferred-language list with script and region (`zh-TW` and `zh-HK` pick Traditional Chinese, `zh-CN` and `zh-SG` Simplified, `pt-PT` any Portuguese locale). A language the user saved always wins.
4. Run `bun run test`. `tests/i18n-parity.test.ts` fails on unknown keys, empty values, changed `{{placeholders}}` and wrong plural forms. Plural keys must carry exactly the categories `Intl.PluralRules` reports for the language (`_one`/`_other` for English, `_one`/`_few`/`_many`/`_other` for Russian, only `_other` for Vietnamese). `bun run i18n:check` (also run by CI) checks that every locale has the same files as English, is in the canonical JSON layout (2 spaces, final newline) and lists its keys in English's order, and applies the `--min 90` bar below. Missing keys are allowed and fall back to English; `bun scripts/i18n-report.ts` prints each locale's completeness (`--min 90` applies the release bar).

### Check the layout in a language

A development-only pseudo-locale, `en-XA`, is generated from English (accented letters, about 40% longer, text in `[brackets]`). It is in the language picker of dev builds and of builds made with `VITE_DESIGN_SYSTEM=1`, never in releases. To check that main screens do not clip or overflow at the minimum window size (960x600), and to capture a screenshot of each:

```bash
VITE_DESIGN_SYSTEM=1 bun run --cwd apps/desktop build
E2E_LOCALE=en-XA bun run --cwd apps/desktop test:e2e e2e/i18n-layout.spec.ts
```

Use `E2E_LOCALE=<tag>` to run the same check on a real locale. The spec also checks that Chinese, Japanese and Korean text wraps inside a narrow column.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/), e.g. `feat(i18n): add Vietnamese strings`.
- Keep PRs focused; one change per PR. Fill in the PR template.
- Add or update tests with behavior changes.

## Developer Certificate of Origin (DCO)

Engclaw uses the [DCO](https://developercertificate.org/) instead of a CLA. Every commit must be signed off to certify you have the right to submit it under the project license (GPL-3.0-or-later):

```bash
git commit -s -m "feat: my change"
```

This adds a `Signed-off-by: Your Name <you@example.com>` line.

## License of contributions

By contributing, you agree your contribution is licensed under `GPL-3.0-or-later`.

## What not to commit

- Model weights, benchmark audio, or crawled copyrighted content (for example etymonline or learnthat text).
- API tokens, signing certificates or other secrets.

## Dependencies

New dependencies must have a license compatible with GPL-3.0-or-later. CI runs `bun run license:check` and fails on disallowed licenses. After adding one, run `bun run license:generate` to refresh `THIRD_PARTY_LICENSES.md`.

## Security

Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
