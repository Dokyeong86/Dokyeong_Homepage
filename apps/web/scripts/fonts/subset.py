"""First-screen font subsets (HP-035 P1, docs/design/system/FONT-LOADING.md §2).

Run through build-subsets.sh (pinned fonttools/brotli venv); not part of the site build.

    subset.py <work> <public/fonts> <src/fonts/site>

<work> holds the source fonts and the two glyph lists written by build-subsets.sh:
  pretendard.woff2, barlow-700.woff2, barlow-600.woff2, jetbrains-mono.woff2,
  sans.chars.txt (F1: site characters + ASCII), latin.chars.txt (F2-F4: ASCII + site punctuation)

Writes content-hashed woff2 files to public/fonts and faces.css + manifest.json to src/fonts/site.
Deterministic: same inputs and tool versions give byte-identical files.
"""

import hashlib
import json
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# OFL Reserved Font Name "Pretendard" (LICENSE.txt line 2): the modified font must not use it.
F1_FAMILY = "DK Sans Site"
F1_PS = "DKSansSite"
# Name IDs that carry the font's name (not copyright 0 / license 13-14, which must stay verbatim).
NAME_IDS = {1, 3, 4, 6, 16, 17, 18, 21, 22, 25}
F1_FEATURES = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum"]


def read_chars(path: Path) -> list[int]:
    cps = []
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^U\+([0-9A-F]{4,6})\b", line.strip())
        if m:
            cps.append(int(m.group(1), 16))
    return sorted(set(cps))


def rename(font: TTFont, old: str, family: str, ps: str) -> None:
    """Replace the reserved name in the font's naming records.

    Copyright (0), trademark (7), manufacturer/designer/description/URLs (8-12) and license
    (13-14) stay verbatim: they are notices, not the name the font presents itself under.
    """
    old_ps = old.replace(" ", "")
    ps_ids = {6, 25}
    if "fvar" in font:
        ps_ids |= {i.postscriptNameID for i in font["fvar"].instances if i.postscriptNameID != 0xFFFF}
    name = font["name"]
    for rec in name.names:
        if rec.nameID not in NAME_IDS and rec.nameID < 256:
            continue
        text = rec.toUnicode()
        if rec.nameID in ps_ids:  # PostScript names: no spaces
            new = re.sub(rf"{old_ps}(?:Variable)?", ps, text)
        else:
            new = re.sub(rf"{old_ps}Variable|{old}(?: Variable)?", family, text)
        if new != text:
            rec.string = new
    leftover = [
        (r.nameID, r.toUnicode())
        for r in name.names
        if old_ps in r.toUnicode().replace(" ", "") and (r.nameID in NAME_IDS or r.nameID >= 256)
    ]
    if leftover:
        raise SystemExit(f"reserved name left in name table: {leftover}")


def do_subset(font: TTFont, unicodes: list[int], features: list[str] | None) -> None:
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.hinting = False
    opts.desubroutinize = True
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.layout_features = features if features is not None else ["*"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)


def save(font: TTFont, outdir: Path, stem: str) -> dict:
    font.flavor = "woff2"
    # Keep head.modified from the source font: a save-time timestamp would make every run differ.
    font.recalcTimestamp = False
    tmp = outdir / f".{stem}.tmp"
    font.save(tmp, reorderTables=True)
    data = tmp.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    final = outdir / f"{stem}.{digest[:10]}.woff2"
    for old in outdir.glob(f"{stem}.*.woff2"):
        if old != final:
            old.unlink()
    tmp.replace(final)
    return {"file": final.name, "bytes": len(data), "sha256": digest}


def metrics(font: TTFont) -> dict:
    """Vertical metrics as fractions of the em (for the metric-adjusted fallback face)."""
    upm = font["head"].unitsPerEm
    os2 = font["OS/2"]
    use_typo = bool(os2.fsSelection & (1 << 7))
    if use_typo:
        asc, desc, gap = os2.sTypoAscender, -os2.sTypoDescender, os2.sTypoLineGap
    else:
        hhea = font["hhea"]
        asc, desc, gap = hhea.ascent, -hhea.descent, hhea.lineGap
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]

    def avg(cps):
        widths = [hmtx[cmap[c]][0] for c in cps if c in cmap]
        return sum(widths) / len(widths) / upm if widths else None

    return {
        "ascent": asc / upm,
        "descent": desc / upm,
        "lineGap": gap / upm,
        # Average advance of Hangul syllables and of lowercase Latin (reference for size-adjust).
        "avgHangul": avg([c for c in cmap if 0xAC00 <= c <= 0xD7A3]),
        "avgLatin": avg(list(range(0x61, 0x7B))),
    }


def main() -> None:
    work, pub, site = (Path(a) for a in sys.argv[1:4])
    pub.mkdir(parents=True, exist_ok=True)
    site.mkdir(parents=True, exist_ok=True)
    sans = read_chars(work / "sans.chars.txt")
    latin = read_chars(work / "latin.chars.txt")
    out: dict = {"generator": "apps/web/scripts/fonts/build-subsets.sh", "files": {}}

    # F1: Pretendard Variable -> wght 400-700, site glyphs, renamed (RFN).
    f1 = TTFont(work / "pretendard.woff2")
    f1_metrics = metrics(f1)
    # Subset first, then limit the axis (instancing first leaves gvar out of sync with the glyph
    # set for some fonts, e.g. JetBrains Mono: KeyError '.notdef' in the subsetter).
    do_subset(f1, sans, F1_FEATURES)
    f1 = instancer.instantiateVariableFont(f1, {"wght": (400, 700)})
    rename(f1, "Pretendard", F1_FAMILY, F1_PS)
    out["files"]["F1"] = save(f1, pub, "dk-sans-site") | {
        "family": F1_FAMILY,
        "glyphs": len(sans),
        "metrics": f1_metrics,
    }

    # F2/F3: Barlow Condensed 700/600 static (no RFN; file renamed for consistency).
    for key, src, stem in (("F2", "barlow-700", "dk-display-700"), ("F3", "barlow-600", "dk-display-600")):
        f = TTFont(work / f"{src}.woff2")
        do_subset(f, latin, None)
        out["files"][key] = save(f, pub, stem) | {"glyphs": len(latin)}

    # F4: JetBrains Mono Variable -> wght 400-500 (data 400, tick 500).
    f4 = TTFont(work / "jetbrains-mono.woff2")
    do_subset(f4, latin, None)
    f4 = instancer.instantiateVariableFont(f4, {"wght": (400, 500)})
    out["files"]["F4"] = save(f4, pub, "dk-mono") | {"glyphs": len(latin)}

    out["totalBytes"] = sum(v["bytes"] for v in out["files"].values())
    (site / "manifest.json").write_text(json.dumps(out, indent=2, sort_keys=True) + "\n")
    print(json.dumps({k: (v["file"], v["bytes"]) for k, v in out["files"].items()}))
    print(f"total {out['totalBytes']} bytes")


if __name__ == "__main__":
    main()
