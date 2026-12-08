# Fonts

Static, subset WOFF2 files built once from the families' source fonts, plus the Devanagari name
plate. They are built from source rather than taken from Google's font CSS, so every axis is
pinned (static files), only the features the design uses are kept, and the subsets match the
characters the site writes.

| Family               | Faces built                                          | Used for                                               | License |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------ | ------- |
| Archivo              | 400, italic 400 and 600 at width 100                 | prose, small headings, interface                       | OFL 1.1 |
|                      | Expanded: 700 at width 125                           | h1, h2, hero statement, large numbers                  |         |
| JetBrains Mono       | 400, without its programming ligatures (`calt`)      | labels, facts, dates, versions, code                   | OFL 1.1 |
| Anek Latin           | 500 at width 100                                     | display face inside Nadira's room only                 | OFL 1.1 |
| Noto Sans Devanagari | none: 700 shaped with HarfBuzz and drawn as outlines | the name plate, `src/assets/plate/name-devanagari.svg` | OFL 1.1 |

None of the four has a Reserved Font Name, so the subsets keep their names. Each family's license
sits beside its files (`OFL.txt`). Archivo has no small caps, so labels are set in uppercase
JetBrains Mono; it also has no `↗ ⇄ ○ ●`, which the site only ever sets in JetBrains Mono.

## What is in a file

- **Latin**: Basic Latin, Latin-1, general punctuation and `€ ₹ № ™ ← ↑ → ↓ ↗ ⇄ − ≈ ≠ ≤ ≥ ○ ●`
  where the face has them. Every page needs this file.
- **Latin Extended** (`-ext`), for Archivo 400 only: transliteration (ā ī ū ś ṣ ṭ ḍ ṇ ṃ ḥ ṛ)
  and the rest of Latin Extended. Registered as its own family with a `unicode-range`, listed
  first in the font stacks, so it downloads only on a page that uses those characters; bold,
  italic and display text borrow its letters.
- **OpenType features kept**: kerning, ligatures, lining, oldstyle, tabular and proportional
  figures, case forms and fractions for the text faces; fewer for the display and mono faces.
  Hinting is dropped and overlaps are removed.

`fonts.json` records what was built: each source's URL (a pinned google/fonts commit) and
SHA-256, the unicode ranges, and every file with its glyph count and size. `astro.config.ts`
reads the ranges from it, so the CSS always matches the files.

## Serving

The Astro Fonts API (`local` provider, `astro.config.ts`) serves the files with metric-matched
fallbacks, so swapping fonts in moves nothing. `Base.astro` preloads three files: Archivo 400,
Archivo Expanded 700 and JetBrains Mono 400, which together must stay within 70 KB
(`tests/e2e/design.spec.ts`). Italic, 600 and the Latin Extended file load on use; Anek Latin is
declared only on a page that opens Nadira's room.

`src/og/fonts/` holds TTF instances of Archivo Expanded 700, Archivo 400 and JetBrains Mono 400
for the Open Graph cards (`src/og/render.ts`). They are never served. The cards also read the
served Latin Extended file and Anek Latin (for Nadira's room) as WOFF2, which Satori accepts; a
character none of these fonts has fails the build.

## Rebuilding

Locally only, with [uv](https://docs.astral.sh/uv/), from the repository root:

```sh
uv run scripts/local/fonts/build.py
```

The script downloads the sources into a new temporary directory, checks each against its
SHA-256, and rewrites everything listed above. It never deletes: remove the files of a face you
drop by hand. Its Python dependencies are pinned in its own inline metadata. To change what is
built (faces, axes, characters, features), edit the script, rebuild, copy the new metrics of the
built "fallback:" faces into the Linux fallback faces in `tokens.css`, then check `/_design` and
run `pnpm verify`; commit the script and its outputs together.
