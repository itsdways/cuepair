# CuePair

A local QA check for two SRT subtitle tracks of the same cut. A translation can split or merge cues freely. CuePair compares **time covered**, not subtitle numbers or cue counts. Start with the bilingual English/Nepali example.

## Browser demo (no install)

**[Try CuePair in your browser →](https://itsdways.github.io/cuepair/)**

Open `docs/index.html` directly in a modern browser; the bundled HTML also runs on a static host. Try the valid English/Nepali sample or introduce a gap, then paste or open your own SRT tracks. Files stay in the browser. To regenerate from the shared CLI core, run `node build-demo.mjs`. The browser report uses the same comparison algorithm, with optional JSON glossary and pace settings. It is not a translation evaluator.

## Run

Requires Node.js 20+. No dependencies, accounts, or uploads.

    node cuepair.mjs examples/en.srt examples/ne.srt
    node cuepair.mjs original.srt translated.srt --gap-ms 750 --max-cps-a 18 --max-cps-b 16
    node --test test.mjs

The JSON report lists malformed or reversed timings, overlapping cues in each track, and time spans covered in one track but not the other. The default uncovered threshold is 500 ms per contiguous span. A shorter gap is ignored. The sample has two English cues and one Nepali cue, covering the same four seconds.

Optional reading-pace thresholds count visible, non-whitespace grapheme clusters per second using the local Unicode segmenter. This avoids counting Devanagari combining marks or joined emoji as separate letters. Thresholds are off by default; choose values for your audience and language. The tool does not judge translation quality, detect speech, check media duration, or correct timing offsets. Overlaps and gaps may be intentional; review reports before changing subtitles. Start from tracks already synchronized to the same edit.

## Check a client glossary after export

Pass a UTF-8 JSON array with a literal `source` phrase and one or more acceptable `targets` per rule:

    [{"source":"lake","targets":["तालको","ताल"]}]

    node cuepair.mjs examples/en.srt examples/ne.srt --glossary examples/glossary.json

The first track is the source. For each source occurrence, CuePair looks for any approved target phrase in second-track cues whose time spans actually overlap the source cue(s). A phrase may span touching or overlapping cues, but not cues separated by a positive gap. Cue numbering and sentence splits need not match. Misses appear as `glossary-missing` in `first.issues`, with both sets of cue IDs and the source time window. No subtitle files are changed.

Matching uses Unicode canonical normalization, case-insensitive matching and collapsed whitespace. Letters, combining marks, numbers and joiners prevent partial-word matches. Punctuation is literal within a phrase. List inflected forms and spelling variants explicitly. This check flags candidates for human review: it does not detect synonyms or semantic equivalents, distinguish speaking turns in overlapping text, or prove that a match in a longer merged cue translates the exact occurrence.

For retained technical terms in unspaced Chinese text, opt in on that rule:

    [{"source":"Esc","targets":["Esc"],"targetBoundary":"han-adjacent"}]

This accepts `按Esc退出。` and `按 Esc 退出。` while rejecting `Escape`, `Esc2` and other embedded Latin terms. Only adjacent Han characters are treated as valid additional target boundaries. Source matching and all default rules remain strict; this is not general Chinese word segmentation.

Exit codes: 0 no findings, 1 findings, 2 usage, I/O, or configuration error. Output stays on your machine.

The sample subtitles are synthetic. Contributions are welcome: include a small synthetic SRT reproducer and the expected result. [MIT license](LICENSE).
