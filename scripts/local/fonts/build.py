# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#   "fonttools[woff]==4.69.1",
#   "skia-pathops==0.9.2",
#   "uharfbuzz==0.57.0",
# ]
# ///
"""Builds the site's fonts and the Devanagari name plate from pinned sources.

Outputs, all committed:
  src/assets/fonts/<family>/*.woff2   static, subset webfonts served through the Astro Fonts API
  src/assets/fonts/<family>/OFL.txt   each family's licence
  src/assets/fonts/fonts.json         what was built: sources, unicode ranges, files and sizes
  src/og/fonts/*.ttf                  build-only TTF instances for Open Graph images (never served)
  src/assets/plate/name-devanagari.svg   the name plate, as outlines (no font download)

Local only, never CI. Run from the repository root:

  uv run scripts/local/fonts/build.py            # downloads the sources into a new temp directory
  uv run scripts/local/fonts/build.py --src DIR  # reuses sources laid out as DIR/<family>/<file>

Every source is fetched from google/fonts at a pinned commit and checked against its SHA-256.
None of the four families has a Reserved Font Name, so the subsets keep their names.

Archivo has no small caps and no ↗ ⇄ ○ ●: labels are set in uppercase mono, and those signs only
ever appear in JetBrains Mono, which has ↗.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import tempfile
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import uharfbuzz as harfbuzz
from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[3]
WEBFONTS = ROOT / "src/assets/fonts"
OG_FONTS = ROOT / "src/og/fonts"
PLATE = ROOT / "src/assets/plate/name-devanagari.svg"

GOOGLE_FONTS_RAW = "https://raw.githubusercontent.com/google/fonts"


@dataclass(frozen=True)
class Source:
    family: str  # directory under ofl/ in google/fonts
    file: str
    commit: str
    sha256: str

    @property
    def url(self) -> str:
        path = urllib.parse.quote(f"ofl/{self.family}/{self.file}")
        return f"{GOOGLE_FONTS_RAW}/{self.commit}/{path}"


SOURCES = {
    # Archivo 2.001: the binaries' last change in google/fonts.
    "archivo": Source(
        "archivo",
        "Archivo[wdth,wght].ttf",
        "6c70c829f09ea345d3590406693220ea35c6553f",
        "0e094a7d3c7c4c25cf1310c4b30014f1dae9332220b1c2c88f4fa996f0b05053",
    ),
    "archivo-italic": Source(
        "archivo",
        "Archivo-Italic[wdth,wght].ttf",
        "6c70c829f09ea345d3590406693220ea35c6553f",
        "305d13b4eb80e62f7d517f78d7c045250d977552a420f2dbed906f314e761305",
    ),
    "jetbrains-mono": Source(
        "jetbrainsmono",
        "JetBrainsMono[wght].ttf",
        "5b2a790a0441798066e4271b1052c4aa2237eeee",
        "48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda",
    ),
    "anek-latin": Source(
        "aneklatin",
        "AnekLatin[wdth,wght].ttf",
        "673cc20cec5ac8a46aa08e0f91c0dcd34db48f34",
        "ef7077abf2166add6ab6a64b4a4a4407859bf4f9e5b9058b51ac01ada136b295",
    ),
    # Noto Sans Devanagari 2.007, for the name plate only (drawn as outlines, never served).
    "noto-sans-devanagari": Source(
        "notosansdevanagari",
        "NotoSansDevanagari[wdth,wght].ttf",
        "2bc5d431b584d89e646214bf6cfa75494e76ceea",
        "14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e",
    ),
}

# Code points per subset, as inclusive ranges. "latin" is what every page needs; "latin-ext" covers
# transliteration (ā ī ū ś ṣ ṭ ḍ ṇ ṃ ḥ ṛ) and the rest of Latin Extended, loaded only when used.
RANGES: dict[str, list[tuple[int, int]]] = {
    "latin": [
        (0x0020, 0x007E),  # Basic Latin
        (0x00A0, 0x00FF),  # Latin-1: § ¶ © ° ± · × « » and Western European letters
        (0x0131, 0x0131),
        (0x0152, 0x0153),
        (0x02BB, 0x02BC),
        (0x02C6, 0x02C6),
        (0x02DA, 0x02DA),
        (0x02DC, 0x02DC),
        (0x2000, 0x206F),  # General Punctuation: dashes, quotes, thin spaces, …
        (0x20AC, 0x20AC),  # €
        (0x20B9, 0x20B9),  # ₹
        (0x2116, 0x2116),  # №
        (0x2122, 0x2122),  # ™
        (0x2190, 0x2193),  # ← ↑ → ↓
        (0x2197, 0x2197),  # ↗
        (0x21C4, 0x21C4),  # ⇄
        (0x2212, 0x2212),  # −
        (0x2215, 0x2215),
        (0x2248, 0x2248),  # ≈
        (0x2260, 0x2260),
        (0x2264, 0x2265),  # ≤ ≥
        (0x25CB, 0x25CB),  # ○
        (0x25CF, 0x25CF),  # ●
        (0xFEFF, 0xFEFF),
        (0xFFFD, 0xFFFD),
    ],
    "latin-ext": [
        (0x0100, 0x024F),  # Latin Extended-A and -B
        (0x0300, 0x036F),  # combining marks
        (0x1E00, 0x1EFF),  # Latin Extended Additional
    ],
}

# OpenType features kept per role. Everything else is dropped, with the glyphs only it reached.
TEXT_FEATURES = "kern liga calt ccmp mark onum lnum tnum pnum case frac".split()
# Tabular figures too: the large proof numbers line up.
DISPLAY_FEATURES = "kern liga calt ccmp mark lnum pnum tnum case".split()
# No calt: code shows exactly what readers type (no programming ligatures).
MONO_FEATURES = "ccmp locl mark".split()
ANEK_FEATURES = "kern liga ccmp mark mkmk case tnum".split()
EXT_EXTRA_FEATURES = "locl mkmk".split()
OG_FEATURES = "kern liga".split()


@dataclass(frozen=True)
class Face:
    name: str  # output file stem
    family: str  # output directory under src/assets/fonts
    source: str  # key in SOURCES
    axes: dict[str, float]
    weight: int
    style: str  # CSS font-style
    font_family: str  # name table: family
    font_style: str  # name table: style, e.g. "Regular", "SemiBold", "Italic"
    features: list[str]
    subsets: tuple[str, ...]


# Every axis is pinned, so each file is static (a face left variable would also draw at its
# default in the Open Graph renderer). Latin Extended only for the regular text face: the bold,
# italic and display faces fall back to it for the rare transliterated letter.
FACES = [
    Face("archivo-expanded-700", "archivo", "archivo", {"wdth": 125, "wght": 700}, 700, "normal",
         "Archivo Expanded", "Bold", DISPLAY_FEATURES, ("latin",)),
    Face("archivo-400", "archivo", "archivo", {"wdth": 100, "wght": 400}, 400, "normal",
         "Archivo", "Regular", TEXT_FEATURES, ("latin", "latin-ext")),
    Face("archivo-400-italic", "archivo", "archivo-italic", {"wdth": 100, "wght": 400}, 400,
         "italic", "Archivo", "Italic", TEXT_FEATURES, ("latin",)),
    Face("archivo-600", "archivo", "archivo", {"wdth": 100, "wght": 600}, 600, "normal",
         "Archivo", "SemiBold", TEXT_FEATURES, ("latin",)),
    Face("jetbrains-mono-400", "jetbrains-mono", "jetbrains-mono", {"wght": 400}, 400, "normal",
         "JetBrains Mono", "Regular", MONO_FEATURES, ("latin",)),
    Face("anek-latin-500", "anek-latin", "anek-latin", {"wght": 500, "wdth": 100}, 500, "normal",
         "Anek Latin", "Medium", ANEK_FEATURES, ("latin",)),
]

OG_FACES = ("archivo-expanded-700", "archivo-400", "jetbrains-mono-400")

PLATE_TEXT = "शिव थापा"
PLATE_LANGUAGE = "ne"
# Bold and at normal width, to sit beside Archivo Expanded.
PLATE_AXES = {"wght": 700, "wdth": 100}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fetch_sources(src: Path | None) -> Path:
    """Returns a directory holding every source, verified. Downloads into a new one if needed."""
    root = src or Path(tempfile.mkdtemp(prefix="shiva-fonts-src-"))
    for source in SOURCES.values():
        path = root / source.family / source.file
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            print(f"download {source.url}")
            with urllib.request.urlopen(source.url, timeout=120) as response:
                path.write_bytes(response.read())
        actual = sha256(path)
        if actual != source.sha256:
            sys.exit(f"checksum mismatch for {path}: {actual}")
        licence = root / source.family / "OFL.txt"
        if not licence.exists():
            url = f"{GOOGLE_FONTS_RAW}/{source.commit}/ofl/{source.family}/OFL.txt"
            with urllib.request.urlopen(url, timeout=60) as response:
                licence.write_bytes(response.read())
    return root


def code_points(subset_name: str) -> list[int]:
    return [cp for start, end in RANGES[subset_name] for cp in range(start, end + 1)]


def css_unicode_range(subset_name: str) -> list[str]:
    return [
        f"U+{start:04X}" if start == end else f"U+{start:04X}-{end:04X}"
        for start, end in RANGES[subset_name]
    ]


def instantiate(path: Path, face: Face) -> TTFont:
    """A static instance at the face's axis values, overlaps removed, named for the face."""
    font = instancer.instantiateVariableFont(
        TTFont(path, recalcTimestamp=False), face.axes, overlap=instancer.OverlapMode.REMOVE
    )
    font.recalcTimestamp = False  # keep the source's date, so rebuilds are byte-identical
    font["OS/2"].usWeightClass = face.weight
    set_names(font, face.font_family, face.font_style)
    return font


def set_names(font: TTFont, family: str, style: str) -> None:
    """Names a static instance the way a RIBBI-only reader expects: "Regular", "Italic", "Bold"
    and "Bold Italic" are styles of the family; any other weight becomes part of the family name."""
    ribbi = style in ("Regular", "Italic", "Bold", "Bold Italic")
    italic = style.endswith("Italic")
    legacy_family = family if ribbi else f"{family} {style.removesuffix(' Italic').strip()}"
    legacy_style = style if ribbi else ("Italic" if italic else "Regular")
    full_name = family if style == "Regular" else f"{family} {style}"
    postscript = f"{family}-{style}".replace(" ", "")
    table = font["name"]
    for name_id in (1, 2, 3, 4, 6, 16, 17, 25):
        table.removeNames(nameID=name_id)
    names = {1: legacy_family, 2: legacy_style, 3: postscript, 4: full_name, 6: postscript}
    if not ribbi:
        names |= {16: family, 17: style}
    for name_id, value in names.items():
        table.setName(value, name_id, 3, 1, 0x409)


def subset_font(font: TTFont, unicodes: list[int], features: list[str], flavor: str | None) -> None:
    options = subset.Options()
    options.layout_features = features
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]  # with copyright and licence
    options.name_languages = [0x0409]
    options.glyph_names = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=unicodes)
    subsetter.subset(font)
    font.flavor = flavor  # options.flavor only applies through subset.save_font


def build_faces(src: Path) -> list[dict]:
    built = []
    for face in FACES:
        source = SOURCES[face.source]
        instance_path = Path(tempfile.mkdtemp(prefix="shiva-fonts-instance-")) / f"{face.name}.ttf"
        instantiate(src / source.family / source.file, face).save(instance_path)
        for subset_name in face.subsets:
            features = face.features + (EXT_EXTRA_FEATURES if subset_name == "latin-ext" else [])
            font = TTFont(instance_path, recalcTimestamp=False)
            subset_font(font, code_points(subset_name), features, "woff2")
            suffix = "" if subset_name == "latin" else "-ext"
            out = WEBFONTS / face.family / f"{face.name}{suffix}.woff2"
            out.parent.mkdir(parents=True, exist_ok=True)
            font.save(out)
            built.append(
                {
                    "file": out.relative_to(WEBFONTS).as_posix(),
                    "face": face.name,
                    "weight": face.weight,
                    "style": face.style,
                    "subset": subset_name,
                    "glyphs": font["maxp"].numGlyphs,
                    "bytes": out.stat().st_size,
                }
            )
        if face.name in OG_FACES:
            font = TTFont(instance_path, recalcTimestamp=False)
            subset_font(font, code_points("latin"), OG_FEATURES, None)
            out = OG_FONTS / f"{face.name}.ttf"
            out.parent.mkdir(parents=True, exist_ok=True)
            font.save(out)
        shutil.copyfile(src / source.family / "OFL.txt", WEBFONTS / face.family / "OFL.txt")
    for key, licence in (("archivo", "OFL-Archivo.txt"), ("jetbrains-mono", "OFL-JetBrainsMono.txt")):
        shutil.copyfile(src / SOURCES[key].family / "OFL.txt", OG_FONTS / licence)
    return built


def build_plate(src: Path) -> dict:
    """Shapes the name with HarfBuzz and writes the glyph outlines as an SVG, one group per word."""
    source = SOURCES["noto-sans-devanagari"]
    # A static instance first: HarfBuzz and the outlines must both see the bold, not the default.
    path = Path(tempfile.mkdtemp(prefix="shiva-fonts-plate-")) / "plate.ttf"
    instancer.instantiateVariableFont(
        TTFont(src / source.family / source.file), PLATE_AXES, overlap=instancer.OverlapMode.REMOVE
    ).save(path)
    font = TTFont(path)
    glyph_set = font.getGlyphSet()
    glyph_order = font.getGlyphOrder()

    buffer = harfbuzz.Buffer()
    buffer.add_str(PLATE_TEXT)
    buffer.guess_segment_properties()
    buffer.language = PLATE_LANGUAGE
    harfbuzz.shape(harfbuzz.Font(harfbuzz.Face(harfbuzz.Blob.from_file_path(str(path)))), buffer)

    words: list[list[str]] = [[]]
    bounds = BoundsPen(glyph_set)
    pen_x = 0
    space_cluster = PLATE_TEXT.index(" ")
    shaped = []
    for info, position in zip(buffer.glyph_infos, buffer.glyph_positions):
        name = glyph_order[info.codepoint]
        shaped.append(name)
        if info.cluster == space_cluster:
            words.append([])
        else:
            # Font units, y flipped: SVG grows downward.
            offset = (1, 0, 0, -1, pen_x + position.x_offset, -position.y_offset)
            svg_pen = SVGPathPen(glyph_set, ntos=lambda value: f"{round(value)}")
            glyph_set[name].draw(TransformPen(svg_pen, offset))
            glyph_set[name].draw(TransformPen(bounds, offset))
            if svg_pen.getCommands():
                words[-1].append(svg_pen.getCommands())
        pen_x += position.x_advance

    x_min, y_min, x_max, y_max = (round(value) for value in bounds.bounds)
    width, height = x_max - x_min, y_max - y_min
    groups = "".join(
        f'<g class="plate-word">{"".join(f"<path d=\"{d}\"/>" for d in word)}</g>' for word in words
    )
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x_min} {y_min} {width} {height}" '
        f'role="img" fill="currentColor">'
        f'<title lang="{PLATE_LANGUAGE}">{PLATE_TEXT}</title>{groups}</svg>\n'
    )
    PLATE.parent.mkdir(parents=True, exist_ok=True)
    PLATE.write_text(svg, encoding="utf-8")
    return {"glyphs": shaped, "bytes": PLATE.stat().st_size, "viewBox": [x_min, y_min, width, height]}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--src", type=Path, help="directory with the sources as <family>/<file>")
    args = parser.parse_args()

    src = fetch_sources(args.src)
    built = build_faces(src)
    plate = build_plate(src)

    manifest = {
        "generatedBy": "scripts/local/fonts/build.py",
        "sources": {
            key: {"url": source.url, "sha256": source.sha256} for key, source in SOURCES.items()
        },
        "unicodeRanges": {name: css_unicode_range(name) for name in RANGES},
        "files": built,
    }
    (WEBFONTS / "fonts.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    print(f"\n{'file':44} {'glyphs':>6} {'bytes':>8}")
    for entry in built:
        print(f"{entry['file']:44} {entry['glyphs']:>6} {entry['bytes']:>8}")
    for path in sorted(OG_FONTS.glob("*.ttf")):
        print(f"{path.relative_to(ROOT).as_posix():44} {'':>6} {path.stat().st_size:>8}")
    print(f"plate: {' '.join(plate['glyphs'])} ({plate['bytes']} bytes, viewBox {plate['viewBox']})")


if __name__ == "__main__":
    main()
