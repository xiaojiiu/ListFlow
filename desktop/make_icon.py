"""Generate a crisp multi-resolution Windows .ico icon for PlaylistPort."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent / "playlistport.ico"


def draw_icon(size: int = 256) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(size * 0.06)
    radius = int(size * 0.22)
    # Dark rounded tile background
    draw.rounded_rectangle(
        [pad, pad, size - pad, size - pad],
        radius=radius,
        fill=(20, 24, 34, 255),
        outline=(230, 0, 38, 255),
        width=max(2, size // 32),
    )

    # Inner glowing music-note circle accents
    cx, cy = size * 0.5, size * 0.52
    # Two-note beamed eighth note in vibrant white + red/green noteheads
    stem_w = max(3, int(size * 0.065))
    beam_h = max(4, int(size * 0.09))

    x1 = int(size * 0.36)
    x2 = int(size * 0.66)
    top_y = int(size * 0.24)
    bot_y1 = int(size * 0.67)
    bot_y2 = int(size * 0.61)

    # Slanted top beam polygon
    draw.polygon(
        [
            (x1, top_y + int(size * 0.06)),
            (x2 + stem_w, top_y),
            (x2 + stem_w, top_y + beam_h),
            (x1, top_y + int(size * 0.06) + beam_h),
        ],
        fill=(255, 255, 255, 255),
    )
    # Left & right stems
    draw.rectangle([x1, top_y + int(size * 0.06), x1 + stem_w, bot_y1], fill=(255, 255, 255, 255))
    draw.rectangle([x2, top_y, x2 + stem_w, bot_y2], fill=(255, 255, 255, 255))

    # Left notehead (NetEase crimson)
    rx = int(size * 0.115)
    ry = int(size * 0.088)
    draw.ellipse(
        [x1 - rx + stem_w // 2, bot_y1 - ry, x1 + rx + stem_w // 2, bot_y1 + ry],
        fill=(230, 0, 38, 255),
        outline=(255, 255, 255, 255),
        width=max(1, size // 64),
    )
    # Right notehead (Spotify/QQ green)
    draw.ellipse(
        [x2 - rx + stem_w // 2, bot_y2 - ry, x2 + rx + stem_w // 2, bot_y2 + ry],
        fill=(49, 194, 124, 255),
        outline=(255, 255, 255, 255),
        width=max(1, size // 64),
    )
    return img


def main():
    base = draw_icon(256)
    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    base.save(OUT, format="ICO", sizes=sizes)
    print(f"Generated icon: {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
