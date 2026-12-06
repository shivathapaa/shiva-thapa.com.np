# Fonts

Static, subset WOFF2 files built once from the families' source fonts, plus the Devanagari name
plate. They are built from source rather than taken from Google's font CSS, because the files
Google serves drop the small caps, oldstyle figures and case forms the design uses.

| Family                | Faces built                                          | Used for                                               | Licence |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------------ | ------- |
| Literata              | Text 400, italic and 600 at optical size 16          | prose, small headings, interface                       | OFL 1.1 |
|                       | Display 500 at optical size 72                       | headings at step 3 and up                              |         |
| JetBrains Mono        | 400, without its programming ligatures (`calt`)      | facts, dates, versions, code                           | OFL 1.1 |
| Anek Latin            | 500 at width 100                                     | display face inside Nadira's room only                 | OFL 1.1 |
| Tiro Devanagari Hindi | none: shaped with HarfBuzz and drawn as SVG outlines | the name plate, `src/assets/plate/name-devanagari.svg` | OFL 1.1 |

None of the four has a Reserved Font Name, so the subsets keep their names. Each family's licence
sits beside its files (`OFL.txt`).

## What is in a file

- **Latin**: Basic Latin, Latin-1, general punctuation and `€ ₹ № ™ ← ↑ → ↓ ↗ ⇄ − ≈ ≠ ≤ ≥ ○ ●`
  where the face has them. Every page needs this file.
- **Latin Extended** (`-ext`): transliteration (ā ī ū ś ṣ ṭ ḍ ṇ ṃ ḥ ṛ) and the rest of Latin
  Extended. Registered as its own family with a `unicode-range`, listed first in the font stack,
  so it downloads only on a page that uses those characters.
- **OpenType features kept**: kerning, ligatures, small caps (`smcp`, `c2sc`), oldstyle, lining,
  tabular and proportional figures, case forms and fractions for the text faces; fewer for the
  display and mono faces. Hinting is dropped and overlaps are removed.

`fonts.json` records what was built: each source's URL (a pinned google/fonts commit) and
SHA-256, the unicode ranges, and every file with its glyph count and size. `astro.config.ts`
reads the ranges from it, so the CSS always matches the files.

## Serving

The Astro Fonts API (`local` provider, `astro.config.ts`) serves the files with metric-matched
fallbacks, so swapping fonts in moves nothing. `Base.astro` preloads three files: Literata Text
400, Literata Display 500 and JetBrains Mono 400, which together must stay within 70 KB
(`tests/e2e/design.spec.ts`). Italic, 600, the Latin Extended files and Anek Latin load on use.

`src/og/fonts/` holds TTF instances of Literata Display 500, Literata Text 400 and JetBrains Mono
400 for the Open Graph cards (`src/og/render.ts`). They are never served. The cards also read the
served Latin Extended files and Anek Latin (for Nadira's room) as WOFF2, which Satori now
accepts; a character none of these fonts has fails the build.

## Rebuilding

Locally only, with [uv](https://docs.astral.sh/uv/), from the repository root:

```sh
uv run scripts/local/fonts/build.py
```

The script downloads the sources into a new temporary directory, checks each against its
SHA-256, and rewrites everything listed above. Its Python dependencies are pinned in its own
inline metadata. To change what is built (faces, axes, characters, features), edit the script,
rebuild, then check `/_design` and run `pnpm verify`; commit the script and its outputs together.
