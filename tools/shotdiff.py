#!/usr/bin/env python3
"""Pixel difference of two directories of screenshots: python3 tools/shotdiff.py before/ after/ [--save dir]
Prints, per picture: largest channel difference (0-255), mean, share of pixels off by more than 2 and by more than 8."""
import sys
from pathlib import Path
from PIL import Image, ImageChops
a, b = Path(sys.argv[1]), Path(sys.argv[2])
save = Path(sys.argv[sys.argv.index('--save') + 1]) if '--save' in sys.argv else None
print(f"{'picture':<28}{'max':>5}{'mean':>9}{'>2':>9}{'>8':>9}")
worst = 0
for f in sorted(a.rglob('*.png')):
    name = f.relative_to(a); g = b / name
    if not g.exists(): print(f'{str(name):<28} missing'); worst = 255; continue
    d = ImageChops.difference(Image.open(f).convert('RGB'), Image.open(g).convert('RGB'))
    top = ImageChops.lighter(ImageChops.lighter(*d.split()[:2]), d.split()[2])      # the worst channel of each pixel
    h = top.histogram(); n = sum(h); hi = max(i for i, c in enumerate(h) if c); hist = d.histogram()
    mean = sum((i % 256) * c for i, c in enumerate(hist)) / (3 * n)
    print(f'{str(name):<28}{hi:>5}{mean:>9.4f}{sum(h[3:]) / n:>9.3%}{sum(h[9:]) / n:>9.3%}'); worst = max(worst, hi)
    if save and hi: (save / name).parent.mkdir(parents=True, exist_ok=True); top.point(lambda v: min(255, v * 16)).save(save / name)
print('largest difference:', worst)
