# Shortcut system: design

Status: proposal. Covers dictation, shadowing and translate.

## 1. What exists today

| Where | Keys | How it is wired |
|---|---|---|
| Global (any app) | `Alt+Shift+T` opens the quick translate window | `main/quick-access.ts` with Electron `globalShortcut`. One rebindable key, stored in `QuickAccessSettings.shortcut`. Recorder UI in `quick-access-settings.tsx`. Validation in `shared/shortcut.ts` (`checkShortcut`, `acceleratorFrom`, `shortcutLabel`). |
| Shadowing | `Space`, `←`, `→`, `R`, `[` `]`, `-` `=`, `,` `.`, `T`, `M`, `I`, `P` | Hard-coded `keydown` in `session.tsx`. `shortcutFor()` in `lib/sentence-loop.ts` maps keys to commands. |
| Dictation (a mode of the shadowing session) | `Ctrl/⌘` + `←` `→` `R` `Space` `Enter` `L` | Separate hard-coded table, `DICTATION_SHORTCUTS`, in the same file. |
| Translate | `Ctrl/⌘+Enter` runs, `Ctrl/⌘+I` analyzes | `onKeyDown` in `translator.tsx`. |
| Quick window | `Esc` cancels a running analysis, else hides | `routes/quick.tsx`. |

Problems:

1. Three separate key tables, each with its own guard logic (dialogs, inputs, modifiers). They have already drifted: `R` means replay in both modes, but dictation needs `Ctrl` while shadowing does not.
2. Nothing is rebindable except the global key, and only one global key exists.
3. Nothing is discoverable. `aria-keyshortcuts` is set on some buttons, but there is no cheat sheet.
4. Letter keys (`T M I P R L`) are hard-coded to English, and they clash with IME and non-QWERTY layouts, because the handlers use `e.key`.
5. Only translate can be reached from outside the app.

## 2. Goals and non-goals

Goals
- One registry of actions. Every shortcut is a named action with a default key, a scope and a label.
- Rebinding with conflict detection, reusing the existing recorder and validation.
- A cheat sheet (`?`) and key hints on tooltips.
- Global shortcuts for the three features, not just translate.
- Existing default keys keep working, so nobody has to relearn them.

Non-goals (v1): macros or chords such as `g t`, per-language profiles, and syncing bindings between devices.

## 3. Concepts

**Action**: a stable id such as `shadow.replay` or `dictation.check`.

**Scope** decides where a key is live, from most to least specific:

1. `global`: works while another app has focus (main process).
2. `app`: works anywhere in the main window (for example "go to Translate").
3. `shadowing`: only on the shadowing screen.
4. `dictation`: only while dictation mode is on. It overrides `shadowing` when both bind the same key.
5. `translate`: only on the translate screen and the quick window.

**Binding**: `{ action, accelerator | null }`. The accelerator uses the same Electron-style string as `shared/shortcut.ts` (`Alt+Shift+T`). `null` means unbound.

**Two kinds of default**
- *Bare keys* (`R`, `Space`) are safe only while the user is not typing. They are ignored inside inputs, textareas, contenteditable elements, radiogroups and dialogs. This is the existing rule from `session.tsx`.
- *Modified keys* (`Ctrl/⌘+…`) fire even while typing. Dictation needs this, because the user is in a blank field.

## 4. Proposed default map

Defaults are the current keys. New entries are marked **new**.

### Global (rebindable, off or on per key)
| Action | Default |
|---|---|
| `global.translate` | `Alt+Shift+T` (existing) |
| `global.translateClipboard` **new**: open translate with the selection or clipboard filled in | `Alt+Shift+C` |
| `global.shadow` **new**: bring the app to the shadowing screen | unbound |
| `global.dictation` **new**: open the last dictation session | unbound |

Unbound by default, because every global key takes a key from other apps (`macOS cannot tell us it is taken`, per the user guide). Only translate ships on.

### App
| Action | Default |
|---|---|
| `app.goTranslate` / `app.goShadowing` / `app.goDictionary` **new** | `Ctrl/⌘+1` `2` `3` |
| `app.shortcuts` **new**: open the cheat sheet | `?` (bare) or `Ctrl/⌘+/` |
| `app.toggleSidebar` (existing) | `Ctrl/⌘+B` |

### Shadowing
`play`/`pause` = `Space`, `prev` = `←`, `next` = `→`, `replay` = `R`, `speed−`/`speed+` = `[` `]`, `repeat−`/`repeat+` = `-` `=`, `auto−`/`auto+` = `,` `.`, `rail` = `T`, `record` = `M`, `ipa` = `I`, `prosody` = `P`. All existing. **New**: `shadow.reveal` (show or hide the transcript) = `H`; `shadow.bookmark` (save the sentence) = `S`.

### Dictation
`dictation.check` = `Ctrl/⌘+Enter` (today `Ctrl/⌘+Enter` from the translate box also exists, so there is nothing new to learn). The other existing ones are `back` / `next` = `Ctrl/⌘+←/→`, `replay` = `Ctrl/⌘+R`, `toggle` = `Ctrl/⌘+Space`, `cycleRepeat` = `Ctrl/⌘+L`. **New**: `dictation.reveal` (show the answer, counts as a miss) = `Ctrl/⌘+H`; `dictation.hint` (reveal one word) = `Ctrl/⌘+J`.

### Translate
`translate.run` = `Ctrl/⌘+Enter`, `translate.swap` **new** = `Ctrl/⌘+Shift+S`, `translate.focusInput` **new** = `Ctrl/⌘+L`, `translate.copy` **new** (copy the result) = `Ctrl/⌘+Shift+C`, `translate.speak` **new** (play the result) = `Ctrl/⌘+Shift+P`, `quick.hide` = `Esc` (fixed).

Open question: `Ctrl/⌘+L` is used by dictation for repeat and here for focus. That is allowed, because scopes differ, but the rebinding screen will show both. See section 6.

## 5. Architecture

```
shared/shortcuts/registry.ts    action ids, scope, default accelerator, i18n key   (pure data)
shared/shortcut.ts              keep: checkShortcut, acceleratorFrom, shortcutLabel (extend, don't fork)
shared/shortcuts/resolve.ts     resolve(bindings, scope stack, event) -> action | null   (pure)
shared/shortcuts/conflicts.ts   findConflicts(bindings) -> pairs within overlapping scopes (pure)

ipc-contract                    ShortcutSettings = { bindings: Record<ActionId, string|null> }
                                (extends QuickAccessSettings; migrates `shortcut` -> bindings['global.translate'])

main/quick-access.ts            registers every enabled `global.*` binding; reports per-key state
                                ('registered' | 'taken' | 'off'), as today but per action

renderer/lib/shortcuts/
  ShortcutsProvider             loads bindings, holds the active scope stack
  useShortcut(scope, handlers)  one window `keydown` listener for the whole app
  guards                        dialog / input / IME (e.isComposing) / repeat-key rules, in ONE place
```

Key decisions

- **Match on `e.code`, not `e.key`**, as `acceleratorFrom` already does, so bindings survive Option on macOS and non-QWERTY layouts. Show the key's printed label in the UI using `navigator.keyboard.getLayoutMap()` when available.
- **One listener, a scope stack.** Screens push their scope on mount (`useShortcut('shadowing', {...})`). The resolver walks the stack from the top, so dictation beats shadowing without per-file guard code. This removes the three tables in section 1.
- **Guards are data.** Each action has `allowWhileTyping: boolean` (true for modified keys). The listener applies the dialog, input and IME checks once.
- **Handlers stay local.** The registry names actions and the screens supply the functions, so `session.tsx` keeps `runShortcut`, `runCheck` and so on, minus the key logic.
- **Persistence** lives in the existing settings store, next to quick access. Only differences from the defaults are saved, so new default keys reach users who never customised.
- **Migration**: read the old `quickAccess.shortcut` into `bindings['global.translate']` once. Keep the old field for a release.

## 6. Conflicts and validation

- Reuse `checkShortcut` for `invalid` and `reserved`. Add one rule for in-app keys: bare keys are allowed only for actions marked `allowWhileTyping: false`.
- `findConflicts` flags two actions on the same accelerator when their scopes can be active together (`global` against anything, `app` against any screen, `shadowing` against `dictation`). The same key in `translate` and `dictation` is not a conflict.
- On conflict the recorder shows who has the key and offers **Swap** or **Cancel**. It never silently steals a key. This matches the current "previous one stays" behaviour in `QuickAccessUpdateResult.rejected`.
- Global keys keep the platform caveats already in the user guide (macOS cannot report that a key is taken, Wayland, etc.). Show the existing `taken` state per row.

## 7. UI

1. **Settings → Shortcuts** (new card, same design system as Quick access): grouped by feature (Translate, Shadowing, Dictation, App, Global). Each row is a label, a `<kbd>` and the recorder button, with a reset-to-default icon and a "Reset all" at the bottom. The existing `QuickAccessCard` shortcut row moves here and the card keeps the on/off switches.
2. **Cheat sheet** (`?`): a dialog listing only the actions of the active scope stack, so the dictation sheet shows dictation keys plus the app keys.
3. **Inline hints**: tooltips append the label (`Replay  R`). `aria-keyshortcuts` comes from the registry, not hand-written strings.
4. Strings go through the existing i18n package. Add them in English first, then the other locales through the normal flow.

## 8. Accessibility and platform notes

- Every action stays reachable by mouse. Shortcuts only add a way in.
- No key can be bound to `Tab` or `Esc` alone, so the recorder never traps keyboard users (as today).
- `Ctrl` or `⌘` is picked per platform in the registry (`Mod+`), so one definition covers macOS and Windows/Linux.
- Ignore auto-repeat for toggles (`e.repeat`), and allow it for nav keys (`←` `→`).
- Respect IME composition (`e.isComposing`), which matters for Chinese and Japanese learners.

## 9. Rollout

1. Registry, resolver and conflict check, plus unit tests (pure code, no UI). Port the three tables to it with **no behaviour change**.
2. Provider, `useShortcut` and a cheat sheet. Delete the hard-coded listeners.
3. Settings → Shortcuts with rebinding, and the settings migration.
4. New actions (translate swap, copy, speak; shadow reveal, bookmark; dictation hint).
5. Extra global keys (clipboard translate, jump to shadowing or dictation).

Steps 1–2 are a pure refactor. They can ship alone and make the rest cheap.

## 10. Tests

- Unit: `resolve` (scope priority, guards), `findConflicts`, migration, and `acceleratorFrom` on `e.code` for non-QWERTY.
- Component: dictation `Ctrl+Enter` checks while the input is focused. A bare `R` does nothing inside the input. A dialog blocks every key.
- E2E: rebind a key, restart, and check it persists. A global key registers and shows `taken` when it fails (the existing `quick-access.test.ts` pattern).

## 11. Decisions for you

1. **Bare keys in dictation?** Today dictation needs `Ctrl/⌘`. The alternative is a "typing focus" model, where `Esc` leaves the field and bare keys then work. It is faster but more modal. Recommendation: keep `Ctrl/⌘`.
2. **How many global keys on by default?** Recommendation: only translate, plus clipboard-translate if you want it.
3. **`?` for the cheat sheet** conflicts with typing a `?` in text fields, so it only fires outside inputs. `Ctrl/⌘+/` works everywhere. Recommendation: bind both.
4. **Rebinding bare keys**: allow it (more flexible) or lock bare keys to the defaults (fewer support issues). Recommendation: allow it, since the conflict check covers it.

## 12. Implementation status

Steps 1–2 are in: `apps/desktop/src/shared/shortcuts/` (registry, resolver, guards, conflicts, label, tests), `lib/use-shortcuts.ts`, `components/shortcut-help.tsx`. The shadowing and dictation screens and the translate box now use them.

Deviations from the design, on purpose, to keep step 1 free of behaviour change:
- Keys are still matched on `KeyboardEvent.key`. Switching to `e.code` comes with rebinding (step 3).
- Dictation and shadowing are separate scope stacks (`['dictation','app']` and `['shadowing','app']`), as the screens were. `Ctrl+Alt+Enter` no longer runs translate.
- The cheat sheet (`?` or `Ctrl/⌘ /`) is on the shadowing and dictation screens only. Translate and the quick window come later.
- `shortcutFor()` in `lib/sentence-loop.ts` is no longer used by the app; only its tests still call it.
- Dictation also takes bare keys while no field has the focus: `←` `→` change sentence, `R` replays, `Space` jumps to the first empty blank. Inside a blank, `Space` moves to the next blank (a blank holds one word) and the `Ctrl/⌘` keys still work. `Ctrl/⌘+Space` stays play/pause.
