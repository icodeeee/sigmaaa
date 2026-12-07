#!/usr/bin/env python3
"""Generate SIGMA's PWA icons, splash images and social card.

Requires Pillow. Run from the project root:
    python3 scripts/generate-icons.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
ICONS = PUBLIC / "icons"
SPLASH = PUBLIC / "splash"

INK = "#111110"
INK_HEX = (17, 17, 16)
BONE = (246, 246, 243)
LIME = (211, 255, 65)
MUTED = (120, 120, 112)
WHITE = (245, 245, 241)

FONT_BOLD = "/System/Library/Fonts/HelveticaNeue.ttc"
FONT_REG = "/System/Library/Fonts/HelveticaNeue.ttc"


def font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    try:
        index = 1 if bold else 0
        return ImageFont.truetype(FONT_BOLD, size, index=index)
    except OSError:
        path = (
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
            if bold
            else "/System/Library/Fonts/Supplemental/Arial.ttf"
        )
        return ImageFont.truetype(path, size)


def sigma_mark(size: int, bg: tuple | None = INK_HEX, fg: tuple = LIME) -> Image.Image:
    img = Image.new("RGBA", (size, size), bg if bg else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    glyph = font(int(size * 0.66), bold=True)
    bbox = draw.textbbox((0, 0), "Σ", font=glyph)
    w = bbox[2] - bbox[0]
    h = bbox[3] - bbox[1]
    # Optical centring — capital sigma has more visual weight below the middle.
    x = (size - w) / 2 - bbox[0]
    y = (size - h) / 2 - bbox[1] - size * 0.015
    draw.text((x, y), "Σ", font=glyph, fill=fg)
    return img


def letterspaced_text(draw, xy, text, fnt, fill, tracking):
    x, y = xy
    for char in text:
        draw.text((x, y), char, font=fnt, fill=fill)
        width = draw.textlength(char, font=fnt)
        x += width + tracking


def centered_letterspaced(draw, center_x, y, text, fnt, fill, tracking):
    total = sum(draw.textlength(c, font=fnt) for c in text) + tracking * (len(text) - 1)
    letterspaced_text(draw, (center_x - total / 2, y), text, fnt, fill, tracking)


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    SPLASH.mkdir(parents=True, exist_ok=True)

    base = sigma_mark(1024)
    base.resize((512, 512), Image.LANCZOS).save(ICONS / "icon-512.png")
    base.resize((192, 192), Image.LANCZOS).save(ICONS / "icon-192.png")
    base.resize((180, 180), Image.LANCZOS).save(ICONS / "apple-touch-icon.png")
    base.resize((32, 32), Image.LANCZOS).save(ICONS / "favicon-32.png")
    base.resize((1024, 1024), Image.LANCZOS).save(ICONS / "icon-1024.png")

    # Maskable: keep the mark inside the safe zone (80% circle).
    maskable = sigma_mark(1024)
    glyph_layer = sigma_mark(1024, bg=None)
    glyph_layer = glyph_layer.resize((700, 700), Image.LANCZOS)
    maskable = Image.new("RGBA", (1024, 1024), INK_HEX)
    maskable.alpha_composite(glyph_layer, (162, 162))
    maskable.resize((512, 512), Image.LANCZOS).save(ICONS / "icon-maskable-512.png")

    # Notification badge: monochrome silhouette on transparent.
    badge = Image.new("RGBA", (96, 96), (0, 0, 0, 0))
    d = ImageDraw.Draw(badge)
    glyph = font(64, bold=True)
    bbox = d.textbbox((0, 0), "Σ", font=glyph)
    d.text(
        ((96 - (bbox[2] - bbox[0])) / 2 - bbox[0], (96 - (bbox[3] - bbox[1])) / 2 - bbox[1]),
        "Σ",
        font=glyph,
        fill=(255, 255, 255, 255),
    )
    badge.save(ICONS / "badge-96.png")

    base.resize((96, 96), Image.LANCZOS).save(ICONS / "shortcut-add-96.png")

    # Social card.
    og = Image.new("RGB", (1200, 630), INK_HEX)
    draw = ImageDraw.Draw(og)
    draw.rectangle((0, 0, 1200, 630), outline=(42, 42, 44), width=2)
    mark = sigma_mark(96)
    og.paste(mark, (88, 74), mark)

    label_font = font(24, bold=True)
    letterspaced_text(draw, (206, 100), "SIGMA", label_font, LIME, 7)
    draw.text((210, 138), "PERSONAL ACCOUNTABILITY", font=font(15, bold=True), fill=MUTED)

    heading_font = font(92, bold=True)
    draw.text((88, 248), "Remember less.", font=heading_font, fill=WHITE)
    draw.text((88, 348), "Do more.", font=heading_font, fill=WHITE)

    draw.rectangle((88, 484, 208, 490), fill=LIME)
    draw.text(
        (88, 520),
        "A quiet task reminder & motivation app.",
        font=font(28),
        fill=(170, 170, 162),
    )
    og.save(PUBLIC / "og.png", quality=92)

    # Apple splash screens (native pixel sizes for common iPhones).
    splashes = [
        (1170, 2532, 390, 844),
        (1125, 2436, 375, 812),
        (1179, 2556, 393, 852),
        (1284, 2778, 428, 926),
        (1290, 2796, 430, 932),
        (1320, 2868, 440, 956),
    ]
    for width, height, _, _ in splashes:
        img = Image.new("RGB", (width, height), BONE)
        d = ImageDraw.Draw(img)
        mark_size = int(width * 0.19)
        mark = sigma_mark(mark_size, bg=(17, 17, 16))
        img.paste(mark, ((width - mark_size) // 2, int(height * 0.4) - mark_size // 2), mark)
        word_font = font(int(width * 0.052), bold=True)
        centered_letterspaced(d, width / 2, int(height * 0.4) + mark_size // 2 + 54, "SIGMA", word_font, INK_HEX, 12)
        tag_font = font(int(width * 0.032))
        centered_letterspaced(
            d,
            width / 2,
            int(height * 0.4) + mark_size // 2 + 54 + int(width * 0.052) + 32,
            "REMEMBER LESS. DO MORE.",
            tag_font,
            MUTED,
            4,
        )
        img.save(SPLASH / f"splash-{width}x{height}.png", optimize=True)

    print("Generated icons, splash images and og.png.")


if __name__ == "__main__":
    main()
