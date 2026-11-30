# Golden test data (Python OpenPronounce reference)

Outputs of the upstream Python [OpenPronounce](https://github.com/Halleck45/OpenPronounce) (MIT, v0.3.0, CPU)
used to verify the TypeScript port. One case = `audio/<id>.wav` (16 kHz mono) + `cases/<id>.json`
(`result` is the full `compare_audio_with_text` output: `score`, `acoustic_distance`, `differences`
with `expected_phones` / `heard_phones` / `heard_phones_confidence` / `phoneme_error_rate` / `errors`,
`transcribe`, and `prosody.f0` / `prosody.energy`).

Cases: 7 bundled OpenPronounce samples + 24 speechocean762 test utterances spread over the human score range.

## Regenerate

Needs `espeak-ng`, `ffmpeg`, Python >= 3.10, network on first run (models, dataset, gTTS).

```bash
git clone https://github.com/Halleck45/OpenPronounce.git /tmp/OpenPronounce
git -C /tmp/OpenPronounce checkout 74bc17ea406e6f057f15eea0e70951e1931af868
python -m venv .venv && source .venv/bin/activate
pip install -e /tmp/OpenPronounce pyarrow huggingface_hub
python tests/golden/generate.py --openpronounce /tmp/OpenPronounce
```

## Logits (model adapter and word timing golden tests)

`model-adapter.golden.test.ts` compares the app's phone model output with
`logits/phone-bundled-developer.json` (not committed). Make it with
`python tests/golden/logits.py --model facebook/wav2vec2-lv-60-espeak-cv-ft --name phone --case bundled-developer`
(needs `torch`, `transformers`, `soundfile`).

`logits/phone-timing-<case>.json` holds the app's phone model log posteriors for `bundled-harvard` and
`bundled-developer`, used by `prosody.golden.test.ts`: only the blank and the tokens of the case's
expected phones, rounded to 2 decimals, with those phones per word (`words`). To regenerate, run the
`phone` model on the case's audio and keep those columns.

## Pitch

`pitch/bundled-developer.json` is the pitch (Hz per 16 ms frame, 0 unvoiced, range 75 to 500 Hz) of that
case's audio from SwiftF0 0.3.0, used by `pitch.test.ts` to catch changes in the model or the wrapper. It
is a snapshot, not an outside reference; regenerate it only when the pinned model changes on purpose.
Upstream's `prosody.f0` came from librosa's pYIN, so only its length is compared.

## Caveats

- Engclaw has its own score and English transcription model, so upstream's `score`, `acoustic_distance` and
  `transcribe` are **not** comparable; compare phones, errors, PER and prosody.
- Generated with upstream commit `74bc17ea406e6f057f15eea0e70951e1931af868` (v0.3.0) on CPU. Record the new commit here if you regenerate against another one.
