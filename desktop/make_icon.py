"""Generate ListFlow high-res logo.png and multi-resolution Windows listflow.ico (Icon #3 design)."""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

DESKTOP_DIR = Path(__file__).resolve().parent
ROOT_DIR = DESKTOP_DIR.parent
ICO_OUT = DESKTOP_DIR / "listflow.ico"
PNG_OUT = ROOT_DIR / "logo.png"


def draw_arc_with_arrow(
    canvas: Image.Image,
    cx: float,
    cy: float,
    radius: float,
    start_deg: float,
    end_deg: float,
    width: float,
    color_rgb: tuple[int, int, int],
    glow_rgb: tuple[int, int, int],
    scale: int,
):
    """Draw a smooth rounded arc with soft neon glow and a crisp arrowhead at end_deg (clockwise)."""
    glow_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow_layer)
    main_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    mdraw = ImageDraw.Draw(main_layer)

    steps = 180
    r_out = radius + width / 2.0
    r_in = radius - width / 2.0
    outer_pts = []
    inner_pts = []
    center_pts = []
    for i in range(steps + 1):
        t = i / steps
        ang = math.radians(start_deg + (end_deg - start_deg) * t)
        ca, sa = math.cos(ang), math.sin(ang)
        outer_pts.append((cx + r_out * ca, cy + r_out * sa))
        inner_pts.append((cx + r_in * ca, cy + r_in * sa))
        center_pts.append((cx + radius * ca, cy + radius * sa))

    ring_poly = outer_pts + list(reversed(inner_pts))
    r_cap = width / 2.0

    # Draw silky-smooth filled ring sector + round start/end caps (zero polyline seam artifacts)
    for layer_draw, col in ((gdraw, (*glow_rgb, 155)), (mdraw, (*color_rgb, 255))):
        layer_draw.polygon(ring_poly, fill=col)
        for px, py in (center_pts[0], center_pts[-1]):
            layer_draw.ellipse([px - r_cap, py - r_cap, px + r_cap, py + r_cap], fill=col)

    # Crisp triangle arrowhead at end_deg pointing along clockwise tangent
    end_rad = math.radians(end_deg)
    tx = -math.sin(end_rad)
    ty = math.cos(end_rad)
    nx = math.cos(end_rad)
    ny = math.sin(end_rad)

    ex, ey = center_pts[-1]
    tip_len = width * 1.45
    back_len = width * 0.45
    wing = width * 1.25

    tip = (ex + tx * tip_len, ey + ty * tip_len)
    left = (ex - tx * back_len + nx * wing, ey - ty * back_len + ny * wing)
    right = (ex - tx * back_len - nx * wing, ey - ty * back_len - ny * wing)

    gdraw.polygon([tip, left, right], fill=(*glow_rgb, 165))
    mdraw.polygon([tip, left, right], fill=(*color_rgb, 255))

    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=3.5 * scale))
    canvas.alpha_composite(glow_layer)
    canvas.alpha_composite(main_layer)


def render_icon(final_size: int = 256) -> Image.Image:
    scale = 4
    S = final_size * scale
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(S * 0.035)
    radius = int(S * 0.22)

    # Dark obsidian squircle base with subtle metallic hairline border
    draw.rounded_rectangle(
        [pad, pad, S - pad, S - pad],
        radius=radius,
        fill=(22, 26, 37, 255),
        outline=(50, 58, 78, 255),
        width=max(2, int(S * 0.018)),
    )

    cx = S * 0.5
    cy = S * 0.5
    arc_r = S * 0.30
    arc_w = S * 0.058

    # Top crimson transfer arc (from 165 deg around top to 322 deg, clockwise in screen coords)
    draw_arc_with_arrow(
        img, cx, cy, arc_r, 166, 322, arc_w,
        color_rgb=(255, 52, 84), glow_rgb=(230, 0, 38), scale=scale,
    )

    # Bottom emerald transfer arc (from 346 deg around bottom to 502 deg = 142 deg)
    draw_arc_with_arrow(
        img, cx, cy, arc_r, 346, 502, arc_w,
        color_rgb=(54, 224, 146), glow_rgb=(49, 194, 124), scale=scale,
    )

    # Centered pure-white beamed double eighth note
    note = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    nd = ImageDraw.Draw(note)
    white = (246, 248, 252, 255)

    x1 = S * 0.445
    x2 = S * 0.602
    stem_w = S * 0.042
    beam_h = S * 0.062
    y1_top = S * 0.382
    y2_top = S * 0.342
    stem_len = S * 0.215

    # Slanted top beam
    nd.polygon(
        [
            (x1, y1_top),
            (x2 + stem_w, y2_top),
            (x2 + stem_w, y2_top + beam_h),
            (x1, y1_top + beam_h),
        ],
        fill=white,
    )
    # Stems
    nd.rounded_rectangle([x1, y1_top + beam_h * 0.4, x1 + stem_w, y1_top + stem_len], radius=stem_w * 0.4, fill=white)
    nd.rounded_rectangle([x2, y2_top + beam_h * 0.4, x2 + stem_w, y2_top + stem_len], radius=stem_w * 0.4, fill=white)

    # Tilted oval noteheads (drawn via rotated mini-canvas for smoothness)
    for hx, hy in ((x1 - S * 0.018, y1_top + stem_len), (x2 - S * 0.018, y2_top + stem_len)):
        rx = S * 0.060
        ry = S * 0.045
        box = int(max(rx, ry) * 3)
        head = Image.new("RGBA", (box, box), (0, 0, 0, 0))
        hd = ImageDraw.Draw(head)
        bc = box / 2
        hd.ellipse([bc - rx, bc - ry, bc + rx, bc + ry], fill=white)
        head = head.rotate(18, resample=Image.Resampling.BICUBIC)
        note.alpha_composite(head, (int(hx - bc), int(hy - bc)))

    img.alpha_composite(note)
    return img.resize((final_size, final_size), Image.Resampling.LANCZOS)


def main():
    img256 = render_icon(256)
    img256.save(PNG_OUT, format="PNG")
    sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    img256.save(ICO_OUT, format="ICO", sizes=sizes)
    print(f"Generated PNG: {PNG_OUT} ({PNG_OUT.stat().st_size} bytes)")
    print(f"Generated ICO: {ICO_OUT} ({ICO_OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
