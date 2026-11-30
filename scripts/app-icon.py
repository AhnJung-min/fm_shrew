# 앱 아이콘(build/icon.ico)을 그린다: 화면 로고(src/renderer/src/components/shell/TopBar.tsx의 BrandMark)와 같은 도형을 같은 색으로.
# 로고나 색을 바꿨을 때만 다시 돌린다(Python과 Pillow가 필요하다. 앱을 만들거나 켜는 데는 필요 없다).
# 쓰는 법: python scripts/app-icon.py build   → build/icon.png(256), build/icon.ico(256, 128, 64, 48, 32, 24, 16)
import sys
from PIL import Image, ImageDraw

OUT = sys.argv[1]
K = 8                      # 크게 그린 뒤 줄인다(가장자리를 매끄럽게)
SIZE = 256 * K
ACCENT = (0x2b, 0x6a, 0xe6, 255)   # tokens.css --accent
INK = (255, 255, 255, 255)         # --accent-ink
GOLD = (0xff, 0xc2, 0x33, 255)     # --gold

img = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius=72 * K, fill=ACCENT)

def pt(x, y):
    """로고 안쪽 좌표(translate(37 34) scale(0.72)) → 그림 좌표"""
    return ((37 + 0.72 * x) * K, (34 + 0.72 * y) * K)

def w(width):
    return width * 0.72 * K

def dot(x, y, radius, fill):
    cx, cy = pt(x, y)
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=fill)

def line(a, b, width, fill, steps=400):
    """끝이 둥근 선: 점을 촘촘히 찍는다"""
    r = w(width) / 2
    for i in range(steps + 1):
        t = i / steps
        dot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r, fill)

# 선수(O): 반지름 30, 선 굵기 26
dot(58, 198, (30 + 13) * 0.72 * K, INK)
dot(58, 198, (30 - 13) * 0.72 * K, ACCENT)
# 공격수(X)
line((172, 32), (224, 84), 26, INK)
line((224, 32), (172, 84), 26, INK)
# 패스(2차 곡선 M97 160 Q138 154 144 132)
p0, p1, p2 = (97, 160), (138, 154), (144, 132)
r = w(22) / 2
for i in range(601):
    t = i / 600
    x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
    y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
    dot(x, y, r, GOLD)
# 화살촉(M154 102 L128 130 L160 140 Z, 선 5)
tri = [(154, 102), (128, 130), (160, 140)]
d.polygon([pt(*p) for p in tri], fill=GOLD)
for a, b in zip(tri, tri[1:] + tri[:1]):
    line(a, b, 5, GOLD, steps=200)

big = img.resize((256, 256), Image.LANCZOS)
big.save(f'{OUT}/icon.png')
big.save(f'{OUT}/icon.ico', sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)])
print('ok', OUT)
