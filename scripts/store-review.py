#!/usr/bin/env python3
"""Review sheets and a compliance check for the Chrome Web Store assets.

Run after scripts/store-assets.mjs:

    python3 scripts/store-review.py [--before=<dir with an older en/ set>] [--png=<dir>]

Writes to store-assets/review/ (WebP, never uploaded, kept apart from the upload files):
  <lang>-100.webp, <lang>-75.webp, <lang>-50.webp, <lang>-25.webp
      the five screenshots at 100, 75, 50 (the store's 640x400) and 25 percent
  thumbnails.webp   small tile at full and half size on the store's light gray, the marquee at
                    half and quarter size, screenshots at thumbnail size
  icon-sizes.webp   the toolbar and store icon at 16, 24, 32, 48, 64 and 128 px on light and dark,
                    each also enlarged 4x (nearest neighbour) for pixel inspection
  before-after-en.webp  when --before is given: old and new screenshots at half size
--png=<dir> also writes PNG copies of every sheet there (for viewers without WebP).
Prints a compliance table: real format (from the file bytes), size, mode, alpha and ICC profile.
"""

import glob
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ASSETS = os.path.join(ROOT, 'store-assets')
REVIEW = os.path.join(ASSETS, 'review')
ICONS = os.path.join(ROOT, 'public', 'icons')
GRAY = (241, 243, 244)  # the store's light gray page
SHEET_BG = (214, 219, 216)

args = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
os.makedirs(REVIEW, exist_ok=True)


def save(img, name):
    img.save(os.path.join(REVIEW, name + '.webp'), quality=92, method=6)
    if 'png' in args:
        os.makedirs(args['png'], exist_ok=True)
        img.save(os.path.join(args['png'], name + '.png'))
    print('sheet', name, img.size)


def shots(lang_dir):
    return sorted(glob.glob(os.path.join(lang_dir, '[0-9]-*.png')))


def grid(images, size, cols, gap=12, bg=SHEET_BG):
    w, h = size
    rows = (len(images) + cols - 1) // cols
    out = Image.new('RGB', (cols * w + (cols + 1) * gap, rows * h + (rows + 1) * gap), bg)
    for k, im in enumerate(images):
        im = im.convert('RGB')
        if im.size != (w, h):
            im = im.resize((w, h), Image.LANCZOS)
        out.paste(im, (gap + (k % cols) * (w + gap), gap + (k // cols) * (h + gap)))
    return out


def scale_sheets(lang):
    files = shots(os.path.join(ASSETS, lang))
    if not files:
        return
    ims = [Image.open(f) for f in files]
    for pct, cols in ((100, 1), (75, 2), (50, 2), (25, 5)):
        save(grid(ims, (1280 * pct // 100, 800 * pct // 100), cols), f'{lang}-{pct}')


def thumbnails():
    en = os.path.join(ASSETS, 'en')
    tile = Image.open(os.path.join(en, 'promo-small-440x280.png')).convert('RGB')
    marquee = Image.open(os.path.join(en, 'promo-marquee-1400x560.png')).convert('RGB')
    files = shots(en)
    W = 1400 + 48
    H = 24 + 280 + 24 + 280 + 24 + 140 + 24 + 200 + 24
    out = Image.new('RGB', (W, H), GRAY)
    y = 24
    out.paste(tile, (24, y))
    out.paste(tile.resize((220, 140), Image.LANCZOS), (24 + 440 + 24, y))
    out.paste(marquee.resize((700, 280), Image.LANCZOS), (24 + 440 + 24 + 220 + 24, y))
    y += 280 + 24
    out.paste(marquee.resize((350, 140), Image.LANCZOS), (24, y))
    y += 280 + 24 - 140
    for k, f in enumerate(files):
        out.paste(Image.open(f).convert('RGB').resize((256, 160), Image.LANCZOS), (24 + k * 276, y))
    save(out.crop((0, 0, W, y + 160 + 24)), 'thumbnails')


def icon_sizes():
    packaged = [16, 32, 48, 128]

    def icon(px):
        # Like Chrome: an exact packaged size, else the next larger one scaled down (so 24 comes
        # from the 32 px icon and 64 from the padded 128 px icon).
        src = next(p for p in packaged if p >= px)
        im = Image.open(os.path.join(ICONS, f'icon-{src}.png')).convert('RGBA')
        return im if src == px else im.resize((px, px), Image.LANCZOS)

    sizes = [16, 24, 32, 48, 64, 128]
    cell = 160
    zoom_h = 48 * 4
    band = 16 + 128 + 28 + zoom_h + 24
    out = Image.new('RGB', (len(sizes) * cell + 16, 2 * band), (255, 255, 255))
    d = ImageDraw.Draw(out)
    for row, bg in enumerate(((255, 255, 255), (32, 33, 36))):
        y0 = row * band
        d.rectangle((0, y0, out.width, y0 + band), fill=bg)
        for k, px in enumerate(sizes):  # actual size, centred in its cell
            im = icon(px)
            x = 16 + k * cell
            out.paste(im, (x + (128 - px) // 2, y0 + 16 + (128 - px) // 2), im)
            d.text((x, y0 + 16 + 130), f'{px}px', fill=(128, 128, 128))
        x = 16
        for px in (16, 24, 32, 48):  # 4x nearest-neighbour zooms, side by side
            z = icon(px).resize((px * 4, px * 4), Image.NEAREST)
            out.paste(z, (x, y0 + 16 + 128 + 28 + zoom_h - px * 4), z)
            x += px * 4 + 24
    save(out, 'icon-sizes')


def before_after():
    before = shots(os.path.join(args['before'], 'en'))
    after = shots(os.path.join(ASSETS, 'en'))
    pairs = []
    for b, a in zip(before, after):
        pairs += [Image.open(b), Image.open(a)]
    save(grid(pairs, (640, 400), 2), 'before-after-en')


def compliance():
    expected = {'promo-small-440x280.png': (440, 280), 'promo-marquee-1400x560.png': (1400, 560),
                'store-icon-128.png': (128, 128)}
    print(f"{'file':44s} {'format':6s} {'size':>9s} mode  alpha icc  ok")
    for f in sorted(glob.glob(os.path.join(ASSETS, '*', '*.png'))):
        name = os.path.basename(f)
        with open(f, 'rb') as fh:
            magic = fh.read(8)
        fmt = 'PNG' if magic == b'\x89PNG\r\n\x1a\n' else 'JPEG' if magic[:3] == b'\xff\xd8\xff' else '?'
        im = Image.open(f)
        want = expected.get(name, (1280, 800))
        alpha = im.mode in ('RGBA', 'LA') or 'transparency' in im.info
        icc = 'icc_profile' in im.info
        # Screenshots and tiles must be opaque; the icon must keep its transparent padding.
        ok = fmt == 'PNG' and im.size == want and (alpha if 'icon' in name else not alpha)
        print(f'{os.path.relpath(f, ASSETS):44s} {fmt:6s} {im.size[0]:>4d}x{im.size[1]:<4d} {im.mode:5s} '
              f'{"yes" if alpha else "no":5s} {"sRGB" if icc else "-":4s} {"OK" if ok else "FAIL"}')
        if not ok:
            raise SystemExit(f'compliance failure: {name}')


for lang in ('en', 'bn'):
    scale_sheets(lang)
thumbnails()
icon_sizes()
if 'before' in args:
    before_after()
compliance()
