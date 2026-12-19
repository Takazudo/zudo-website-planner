"""Write the S18 symbol SVGs and favicon.svg from zwp-geometry.json.

Python standard library only. Run from any directory:

    python3 apps/docs/brand/source/build-zwp-svg.py

Outputs go to apps/docs/public/ (see apps/docs/brand/README.md). The master
path is copied verbatim: this script never transforms or rounds it.
"""

from pathlib import Path
import json

SOURCE = Path(__file__).resolve().parent
PUBLIC = SOURCE.parent.parent / "public"
G = json.loads((SOURCE / "zwp-geometry.json").read_text())
VIEW_BOX = " ".join(str(v) for v in G["viewBox"])
D = G["path"]


def symbol(fill):
    # The approved master, byte for byte, with only the fill value swapped.
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VIEW_BOX}" fill="{fill}">'
        f'<path d="{D}"/></svg>\n'
    )


def favicon():
    colors = G["colors"]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VIEW_BOX}">'
        f'<style>path{{fill:{colors["faviconLight"]}}}'
        f'@media (prefers-color-scheme: dark){{path{{fill:{colors["faviconDark"]}}}}}</style>'
        f'<path d="{D}"/></svg>\n'
    )


def main():
    brand = PUBLIC / "img/brand"
    brand.mkdir(parents=True, exist_ok=True)
    master = symbol("currentColor")
    outputs = {
        brand / "zwp-symbol.svg": master,
        # The home hero mask reads the same master through settings.logo.
        PUBLIC / "img/logo.svg": master,
        brand / "zwp-symbol-black.svg": symbol(G["colors"]["black"]),
        brand / "zwp-symbol-white.svg": symbol(G["colors"]["white"]),
        PUBLIC / "favicon.svg": favicon(),
    }
    for path, text in outputs.items():
        path.write_text(text)
    print(f"Generated {len(outputs)} SVGs from zwp-geometry.json")


if __name__ == "__main__":
    main()
