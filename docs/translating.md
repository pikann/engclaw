# Translating Engclaw

Engclaw's interface is translated on [Hosted Weblate](https://hosted.weblate.org) (setup status below). You can also translate by pull request, as described in [CONTRIBUTING.md](../CONTRIBUTING.md#add-a-locale).

## What gets translated

Strings live in `packages/i18n/locales/<tag>/`:

| File          | What it holds                                                                   | Who reviews it                       |
| ------------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| `common.json` | The app interface                                                               | Any native speaker                   |
| `guide.json`  | Pronunciation guidance: English sounds, Mandarin pinyin, how to make each sound | Someone who knows phonetics, ideally |
| `main.json`   | Menus, dialogs and update prompts                                               | Any native speaker                   |

`guide.json` is a separate Weblate component so specialist reviewers can take it on separately. Only `en` is the source; a language that has no guidance translation shows the English text.

## Outside the app window

- **macOS microphone prompt:** `permission.microphone` in `main.json`. The packaging hook writes it into the app for every language that translates it. Keep the English value identical to `NSMicrophoneUsageDescription` in `apps/desktop/electron-builder.yml`.
- **Windows installer:** its texts come with NSIS. To offer another language, add it to `nsis.installerLanguages` in `electron-builder.yml`.
- **README:** short translated summaries live in `docs/readme/README.<language>.md` and are linked from the top of the main README. The English README is the authoritative one.

## Rules for translators

- Keep `{{placeholders}}` exactly as they are. Move them where your grammar needs them, but never rename or remove one. The `bun run test` check and `bun scripts/i18n-report.ts` fail on a changed placeholder.
- Plural strings come in forms (`_one`, `_other`, and `_few`, `_many`, `_zero`, `_two` where your language has them). Weblate shows the forms your language needs; fill every one.
- Do not translate phonetic content: IPA symbols (`/ʃ/`), practice sentences, dictionary entries and pinyin. They appear inside strings on purpose.
- Do not translate the product name Engclaw.
- Use the glossary (`packages/i18n/glossary.csv`). It lists product and phonetics terms and says which meaning is meant (for example **final** is the vowel part of a Mandarin syllable, **deck** is a set of flashcards).
- An empty or missing string falls back to English, so leave a string empty rather than guessing.

### Strings that need context

i18next JSON files cannot hold comments, so context is given here and in Weblate's **Explanation** field for the string:

- Count strings such as `history.errors` and `models.size`: use the plural forms.
- Strings ending in `Hint`: the grey help text under a setting, a full sentence.
- `pronunciation.*`, `englishGuide.*`, `mandarinGuide.*`: teach a sound to a learner of English or Mandarin. If your language has no equivalent sound, describe the closest one and say so.
- Strings that contain `{{sound}}`, `{{word}}` or `{{final}}`: the placeholder is learning content shown between your words; do not inflect around it if your language would change its form.

## Hosted Weblate setup

Status and decisions are in the Paca Decisions Log. The owner applies for the project; this repository is ready for it.

1. Apply for the **Libre** plan at <https://weblate.org/hosting/> (free hosting for public projects under a free licence; Engclaw is `GPL-3.0-or-later` and public). Terms, string limits and support level change, so read the current page when applying and record the result in the Decisions Log. If it is declined, choose another platform (or self-host Weblate) and record that instead.
2. Create the project **Engclaw** and add the GitHub repository. Use a GitHub App or a machine account with write access to a **fork** or to a `weblate` branch, and set the component to **create pull requests** instead of pushing to `main`.
3. Add one component per file group:

   | Setting           | `Interface`                                                                                              | `Pronunciation guide`                 | `Main process`                       |
   | ----------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------ |
   | File mask         | `packages/i18n/locales/*/common.json`                                                                    | `packages/i18n/locales/*/guide.json`  | `packages/i18n/locales/*/main.json`  |
   | Monolingual base  | `packages/i18n/locales/en/common.json`                                                                   | `packages/i18n/locales/en/guide.json` | `packages/i18n/locales/en/main.json` |
   | File format       | i18next JSON file v4                                                                                     | i18next JSON file v4                  | i18next JSON file v4                 |
   | Source language   | English                                                                                                  | English                               | English                              |
   | Translation flags | Check placeholders with the flag `placeholders:"{{":"}}"`                                                | same                                  | same                                 |
   | Language names    | Do not let Weblate add languages; new languages are added in a PR together with their `meta.json` entry. |                                       |                                      |

4. **DCO.** `CONTRIBUTING.md` requires every commit to carry a `Signed-off-by:` line. In each component set the _Commit message_ template to end with a sign-off line, and turn on the contributor agreement stating the DCO text so that each Weblate user certifies their contributions. Check the template variables available in your Weblate version (the author name and email) and look at the first generated commit to confirm the line is present before accepting translation pull requests.
5. Import `packages/i18n/glossary.csv` as the project glossary.
6. Set _Pronunciation guide_ reviewers separately from the other components (a Weblate team with that component only).
7. New languages: add the `locales/<tag>/` folder and the `meta.json` entry in a pull request, then add the language in Weblate.

Weblate commits pull requests with machine-translated strings marked _needs editing_; the 90% completeness bar for a release is applied with `bun scripts/i18n-report.ts --min 90`.

## Machine pre-fill

`bun scripts/i18n-prefill.ts <tag>` fills the strings a new language lacks with machine translations that a person then reviews.

- **Dry run by default.** Without `--apply` nothing is sent; it prints how many strings it would translate, which are left alone, and an estimate of tokens and cost (set `I18N_PRICE_IN_PER_MTOK` and `I18N_PRICE_OUT_PER_MTOK` to get a dollar figure). For one new language the estimate is about 1,000 strings, roughly 50,000 tokens in total.
- **Agree the service and cost with the project owner before the first `--apply`.** It works with any OpenAI-compatible chat-completions endpoint, configured only through the environment (`I18N_API_URL`, `I18N_API_KEY`, `I18N_MODEL`). Keys and tokens are never written to a file or committed.
- **Only missing or empty strings are filled.** A human translation is never overwritten, and a plural group a person has started is left alone.
- **Placeholders and plural forms are kept.** The service is asked for the language's plural categories; an answer that loses a `{{placeholder}}` or a form is rejected and the string stays English. If the merged result fails the locale checks, nothing is written.
- **The glossary is sent with every request**, including which terms must stay as they are.
- **Mouth, tongue and throat instructions stay in English** until a person who knows phonetics has translated them, as do strings with no translatable words.
- **Review marking.** Filled keys are listed in `packages/i18n/review/<tag>.json`. The picker does not label these languages. On Weblate, upload the translated files with the option that marks new strings as needing edit.
