#!/usr/bin/env python3
"""Rebuild the S18 lockups, social card and raster favicons.

Optional design tooling, not a docs-build dependency. Use a throwaway venv:

    python3 -m venv /tmp/zwp-brand
    /tmp/zwp-brand/bin/pip install fonttools brotli uharfbuzz pillow resvg-py
    /tmp/zwp-brand/bin/python apps/docs/brand/source/build-zwp-brand-assets.py [--preview-dir DIR]

Inputs:  public/img/brand/zwp-symbol.svg (written by build-zwp-svg.py),
         public/fonts/jost-600.woff2, brand-layout.json
Outputs: public/img/brand/zwp-lockup.svg, zwp-lockup-white.svg,
         source/social-card.svg, public/img/social-card.png,
         public/favicon.ico, favicon-16x16.png, favicon-32x32.png,
         public/apple-touch-icon.png

The master path is read verbatim and only placed with transforms. Lettering is
outlined (kerned with HarfBuzz) only in the lockups and the social card; live
site text stays text.
"""

from __future__ import annotations

import argparse
import io
import json
from pathlib import Path
import re

import resvg_py
import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

SOURCE = Path(__file__).resolve().parent
PUBLIC = SOURCE.parent.parent / "public"
BRAND = PUBLIC / "img/brand"
LAYOUT = json.loads((SOURCE / "brand-layout.json").read_text())
GEOMETRY = json.loads((SOURCE / "zwp-geometry.json").read_text())
SVG_NS = "http://www.w3.org/2000/svg"

master = (BRAND / "zwp-symbol.svg").read_text()
D = re.search(r' d="([^"]+)"', master).group(1)
if D != GEOMETRY["path"]:
    raise SystemExit("zwp-symbol.svg differs from zwp-geometry.json; run build-zwp-svg.py")
INK_X0, INK_Y0, INK_X1, INK_Y1 = GEOMETRY["inkBounds"]
INK_H = INK_Y1 - INK_Y0


def num(value: float) -> str:
    return f"{round(value, 3):g}"


def svg(view_box: str, body: str, width: float, height: float, title: str) -> str:
    return (
        f'<svg xmlns="{SVG_NS}" viewBox="{view_box}" width="{num(width)}" '
        f'height="{num(height)}" role="img"><title>{title}</title>{body}</svg>\n'
    )


def mark(fill: str) -> str:
    return f'<path fill="{fill}" d="{D}"/>'


def load_font() -> TTFont:
    font = TTFont((SOURCE / LAYOUT["font"]).resolve())
    if font["OS/2"].usWeightClass != 600:
        raise SystemExit("brand font must be Jost 600")
    return font


def wordmark(font: TTFont, text: str) -> tuple[str, tuple[float, float, float, float]]:
    """Outline text in font units (y up), shaped like live text."""
    glyphs = font.getGlyphSet()
    order = font.getGlyphOrder()
    sfnt = io.BytesIO()
    font.flavor = None  # HarfBuzz needs the decompressed sfnt
    font.save(sfnt)
    hb_font = hb.Font(hb.Face(sfnt.getvalue()))
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hb_font, buf, {"kern": True, "liga": True})
    pen = SVGPathPen(glyphs, ntos=lambda v: f"{round(v, 1):g}")
    bounds = BoundsPen(glyphs)
    cursor = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        transform = (1, 0, 0, 1, cursor + pos.x_offset, pos.y_offset)
        glyphs[name].draw(TransformPen(pen, transform))
        glyphs[name].draw(TransformPen(bounds, transform))
        cursor += pos.x_advance
    return pen.getCommands(), bounds.bounds


def lockup_body(font: TTFont, fill: str) -> tuple[str, float, float]:
    """Mark plus wordmark, cropped to ink. Returns (body, width, height) in symbol units
    with the origin at the mark's top-left ink corner."""
    config = LAYOUT["lockup"]
    text_d, (xmin, ymin, xmax, ymax) = wordmark(font, LAYOUT["productName"])
    scale = INK_H * config["wordmarkInkRatio"] / (ymax - ymin)
    text_x = (INK_X1 - INK_X0) + INK_H * config["gapRatio"]
    text_top = (INK_H - (ymax - ymin) * scale) / 2
    tx = text_x - xmin * scale
    ty = text_top + ymax * scale
    body = (
        f'<g transform="translate({num(-INK_X0)} {num(-INK_Y0)})">{mark(fill)}</g>'
        f'<path fill="{fill}" transform="translate({num(tx)} {num(ty)}) '
        f'scale({num(scale)} {num(-scale)})" d="{text_d}"/>'
    )
    width = text_x + (xmax - xmin) * scale
    return body, width, INK_H


def render(svg_text: str, width: int, height: int, backing: str | None) -> Image.Image:
    png = bytes(resvg_py.svg_to_bytes(svg_string=svg_text, width=width, height=height))
    img = Image.open(io.BytesIO(png)).convert("RGBA")
    if backing is None:
        return img
    flat = Image.new("RGBA", img.size, backing)
    flat.alpha_composite(img)
    return flat.convert("RGB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--preview-dir", type=Path, help="also write lockup PNG previews here")
    args = parser.parse_args()
    font = load_font()
    name = LAYOUT["productName"]
    outputs = []

    disp_h = LAYOUT["lockup"]["displayHeight"]
    for fill, out in (("#000000", "zwp-lockup.svg"), ("#ffffff", "zwp-lockup-white.svg")):
        body, w, h = lockup_body(font, fill)
        width = round(w, 2)
        text = svg(f"0 0 {num(width)} {num(h)}", body, round(width * disp_h / h), disp_h, name)
        (BRAND / out).write_text(text)
        outputs.append(BRAND / out)
        if args.preview_dir:
            args.preview_dir.mkdir(parents=True, exist_ok=True)
            scale = 4
            img = render(text, round(width * disp_h / h) * scale, disp_h * scale, None)
            img.save(args.preview_dir / out.replace(".svg", ".png"))

    fav = LAYOUT["favicon"]
    view_box = " ".join(str(v) for v in GEOMETRY["viewBox"])
    square = svg(view_box, mark(fav["ink"]), 100, 100, name)
    frames = {s: render(square, s, s, fav["backing"]) for s in fav["rasterSizes"]}
    frames[16].save(PUBLIC / "favicon-16x16.png", optimize=True)
    frames[32].save(PUBLIC / "favicon-32x32.png", optimize=True)
    frames[48].save(
        PUBLIC / "favicon.ico",
        sizes=[(s, s) for s in fav["rasterSizes"]],
        append_images=[frames[s] for s in fav["rasterSizes"] if s != 48],
    )
    outputs += [PUBLIC / "favicon-16x16.png", PUBLIC / "favicon-32x32.png", PUBLIC / "favicon.ico"]

    apple = LAYOUT["appleTouchIcon"]
    pad = apple["padding"] * 100 / (apple["size"] - 2 * apple["padding"])
    padded = svg(f"{num(-pad)} {num(-pad)} {num(100 + 2 * pad)} {num(100 + 2 * pad)}",
                 mark(fav["ink"]), apple["size"], apple["size"], name)
    render(padded, apple["size"], apple["size"], fav["backing"]).save(
        PUBLIC / "apple-touch-icon.png", optimize=True)
    outputs.append(PUBLIC / "apple-touch-icon.png")

    social = LAYOUT["social"]
    body, w, h = lockup_body(font, social["ink"])
    card_w, card_h = social["width"], social["height"]
    scale = min((card_w - 2 * social["marginX"]) / w, social["maxLockupHeight"] / h)
    ox, oy = (card_w - w * scale) / 2, (card_h - h * scale) / 2
    card = svg(
        f"0 0 {card_w} {card_h}",
        f'<rect width="{card_w}" height="{card_h}" fill="{social["background"]}"/>'
        f'<g transform="translate({num(ox)} {num(oy)}) scale({num(scale)})">{body}</g>',
        card_w, card_h, name,
    )
    (SOURCE / "social-card.svg").write_text(card)
    render(card, card_w, card_h, social["background"]).save(
        PUBLIC / "img/social-card.png", optimize=True)
    outputs += [SOURCE / "social-card.svg", PUBLIC / "img/social-card.png"]

    for path in outputs:
        print(path.relative_to(SOURCE.parent.parent.parent.parent))


if __name__ == "__main__":
    main()
