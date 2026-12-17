"""Generate extension icons (16/48/128 px).

Requires Pillow: pip install Pillow
Run from the repository root: python tools/generate_icons.py
"""

import os
from PIL import Image, ImageDraw


def generate_icon(size):
    # Supersampling factor of 4 for crisp anti-aliased rendering
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(s * 0.15)
    w = s - 2 * pad
    h = s - 2 * pad
    cy = s / 2

    # Two chevrons (>>) of width CW separated by gap GP; total = w
    cw = w * 0.38
    gp = w * 0.15

    x_a = pad
    x_b = x_a + cw
    x_c = x_b + gp
    x_d = x_c + cw

    y_top = pad + h * 0.05
    y_bottom = pad + h * 0.95

    chevron_1 = [(x_a, y_top), (x_b, cy), (x_a, y_bottom)]
    chevron_2 = [(x_c, y_top), (x_d, cy), (x_c, y_bottom)]

    line_width = int(max(2, s * 0.08))
    outline_width = line_width + int(max(2, s * 0.04))

    outline_color = (15, 23, 42, 220)  # #0f172a outline
    fill_color = (14, 165, 233, 255)   # #0ea5e9 fill

    # Outline first (with round caps), then inner fill
    for pts in (chevron_1, chevron_2):
        draw.line(pts, fill=outline_color, width=outline_width, joint="curve")
        r_out = outline_width // 2
        for pt in pts:
            draw.ellipse([pt[0] - r_out, pt[1] - r_out, pt[0] + r_out, pt[1] + r_out], fill=outline_color)

    for pts in (chevron_1, chevron_2):
        draw.line(pts, fill=fill_color, width=line_width, joint="curve")
        r_in = line_width // 2
        for pt in pts:
            draw.ellipse([pt[0] - r_in, pt[1] - r_in, pt[0] + r_in, pt[1] + r_in], fill=fill_color)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main():
    os.makedirs("icons", exist_ok=True)
    for size in (16, 48, 128):
        icon = generate_icon(size)
        path = f"icons/icon{size}.png"
        icon.save(path, "PNG")
        print(f"Generated {path}")


if __name__ == "__main__":
    main()
