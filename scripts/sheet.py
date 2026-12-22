"""Зводить знімки в один аркуш: python3 scripts/sheet.py вихід.png висота файл…"""
import sys
from PIL import Image
out, hgt, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
ims = [Image.open(f).convert('RGB') for f in files]
ims = [i.resize((max(1, i.width * hgt // i.height), hgt)) for i in ims]
rows, row, w = [], [], 0
for i in ims:
    if w + i.width > 1900 and row:
        rows.append(row); row, w = [], 0
    row.append(i); w += i.width + 10
rows.append(row)
W = max(sum(i.width + 10 for i in r) for r in rows)
sheet = Image.new('RGB', (W, len(rows) * (hgt + 10)), 'magenta')
for y, r in enumerate(rows):
    x = 0
    for i in r:
        sheet.paste(i, (x, y * (hgt + 10))); x += i.width + 10
sheet.save(out)
