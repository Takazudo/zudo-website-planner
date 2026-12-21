# zudo-website-planner brand: S18

The mark is a small site tree: one solid parent node on a stem, a bar, and two
child nodes whose bottoms are open. The open bottoms are intentional and part
of the approved design. Every opening and gap is transparent negative space, so
each symbol SVG works as a CSS mask and as a fixed-color image, with the same
geometry in light and dark themes.

The product name is `zudo-website-planner`, always lowercase. Brand text is Jost
SemiBold 600.

This identity belongs to the official docs site (`apps/docs`) and this
repository's README only. Do not add it to `packages/` (the planner package,
`create-zudo-website-planner`, its template) or to generated planner projects.

## Canonical master

S18 is final. The master is this exact SVG, stored in
[`source/zwp-geometry.json`](source/zwp-geometry.json) and written verbatim to
`img/brand/zwp-symbol.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="currentColor"><path d="M30 4H70V34H55V44H84V62H98V96H87V73H71V96H60V62H74V54H26V62H40V96H29V73H13V96H2V62H16V44H45V34H30Z"/></svg>
```

Do not redesign it: no rounded corners, decoration, background tile, outline or
alternative versions. Other files only change the fill or place the path with a
transform.

## Regular only: no compact variant

The master was rendered at 16, 20, 24 and 32 px on white and on near-black. At
16 px each child opening is about 2.6 × 3.7 px and both stay visibly open; from
20 px up the parent node, stem, bar and both openings are crisp. That did not
justify an optically adjusted small variant, so `zwp-symbol-small.svg` does not
exist and the header icon and favicons use the master geometry.

## Files

All paths are under `apps/docs/public/`.

| File                                     | Contents                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| `img/brand/zwp-symbol.svg`               | `currentColor` master, transparent; header mask via `headerBrand.icon`                  |
| `img/logo.svg`                           | Same bytes as the master; home hero mask via `logo`                                     |
| `img/brand/zwp-symbol-black.svg`         | Fixed `#000000`                                                                         |
| `img/brand/zwp-symbol-white.svg`         | Fixed `#ffffff`                                                                         |
| `img/brand/zwp-lockup.svg`               | Black mark + outlined `zudo-website-planner`, transparent; README light mode (451 × 64) |
| `img/brand/zwp-lockup-white.svg`         | White version; README dark mode                                                         |
| `img/social-card.png`                    | 1200 × 630 opaque 04-09 “Ivory & champagne” artwork (`og:image`, `twitter:image`)       |
| `favicon.svg`                            | `#111111`, or `#ffffff` under `prefers-color-scheme: dark`                              |
| `favicon.ico`                            | Black mark on white backing, frames 16/32/48                                            |
| `favicon-16x16.png`, `favicon-32x32.png` | Black mark on white backing, exact sizes                                                |
| `apple-touch-icon.png`                   | 180 × 180, black mark on white with 16 px padding                                       |
| `fonts/jost-600.woff2`, `fonts/OFL.txt`  | Brand font and its license                                                              |

The core mark and lockups are monochrome `#000000` / `#ffffff`; the SVG favicon uses `#111111` on
light backgrounds. The white backing belongs to the raster favicons only; never
add a background to a mask SVG.

The lockups use HarfBuzz-shaped outlines. Live site text (header product name,
home hero title) stays text, styled in `apps/docs/src/styles/global.css`.

## Social card

[`source/social-card.svg`](source/social-card.svg) owns the approved 04-09
“Ivory & champagne” composition. It contains editable vector paths, including
the centered, lowercase Jost SemiBold wordmark and the original white S18
symbol. It is self-contained and renders without fonts or external assets.

The background is charcoal `#191b1d`. The decorative branches use pale ivory
`#d4d2c9`, champagne `#e6ca9c` and muted gray `#66696a` connectors. The mix
of outlined and solid square nodes and the clipping at the outer edges are
intentional. This palette is specific to the social card. Both site locales
share the same PNG.

## Regenerating

Normal docs builds use the committed files and need none of these tools.

`source/build-zwp-svg.py` (Python standard library) writes the four symbol SVGs
and `favicon.svg` from `zwp-geometry.json`:

```sh
python3 apps/docs/brand/source/build-zwp-svg.py
```

`source/build-zwp-brand-assets.py` writes the lockups, the raster favicons,
`favicon.ico` and `apple-touch-icon.png`. It reads spacing from
`source/brand-layout.json`. Use a throwaway virtualenv outside the repo:

```sh
python3 -m venv /tmp/zwp-brand
/tmp/zwp-brand/bin/pip install fonttools brotli uharfbuzz pillow resvg-py
/tmp/zwp-brand/bin/python apps/docs/brand/source/build-zwp-brand-assets.py
/tmp/zwp-brand/bin/python apps/docs/brand/source/build-zwp-brand-assets.py --preview-dir /tmp/zwp-preview  # plus lockup PNGs
```

Run `build-zwp-svg.py` first; the second script refuses to run if the master
SVG and `zwp-geometry.json` disagree. Both are deterministic for a given set of
tool versions (tested with Python 3.13, fontTools 4.69.1, brotli 1.2.1,
uharfbuzz 0.57.0, Pillow 13.0.0, resvg-py 0.5.0).

### Social-card PNG

Use the repository’s Node version from `mise.toml`. From the repository root,
install the optional rendering tools into a temporary directory:

```sh
zwp_social_tools="$(mktemp -d)"
npm install --prefix "$zwp_social_tools" --no-save --package-lock=false \
  @resvg/resvg-js@2.6.2 sharp@0.35.6
NODE_PATH="$zwp_social_tools/node_modules" node apps/docs/brand/source/render-social-card.cjs
git diff --exit-code -- apps/docs/public/img/social-card.png
```

The renderer reads the SVG, rasterizes it at 3600 px wide with resvg, then
uses sharp to remove the alpha channel, resize to 1200 px wide and encode
the opaque PNG at compression level 9. Rendering writes only
`apps/docs/public/img/social-card.png`. Regenerating the approved SVG should
match the committed PNG byte for byte.

## Font provenance and license

`jost-600.woff2` is the Jost SemiBold file (version 3.710, 524 mapped code points) used by
zudolab/zudo-doc (`public/fonts/` at `6f72ad36e7e8caf39050aa8d8e57e9f013620605`),
Takazudo/zudo-front-builder (`docs/public/fonts/`) and
Takazudo/zudo-design-token-panel (`doc/public/fonts/`). Bytes are identical to
those copies.

| File             | Bytes  | SHA-256                                                            |
| ---------------- | ------ | ------------------------------------------------------------------ |
| `jost-600.woff2` | 19,900 | `fa418d4c46615b4e07e2011eed91a3e399f88bf67bd8bc39e3fee14a04e442b5` |
| `OFL.txt`        | 4,385  | `b9c2ddb5e698b4287241ab26190c8e4c5e3a395d486ac80e96e8f979b44ed625` |

Jost is Copyright 2020 The Jost Project Authors, licensed under the SIL Open
Font License 1.1. Keep `OFL.txt` next to the font, unmodified.

The site loads the font through `src/styles/global.css` as `"ZWP Brand Jost"`.
Its `url("../fonts/jost-600.woff2")` is relative to the emitted
`assets/styles*.css`, so it works at `/` and under a subpath `base`.
