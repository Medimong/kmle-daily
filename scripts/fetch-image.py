# 사용법: python3 -I scripts/fetch-image.py <이미지 URL> <문항 id> <번호> [--crop x0,y0,x1,y1]
# 원본을 받아 (필요하면 잘라서) 가로 최대 1400px JPEG로 img/<문항 id>-<번호>.jpg 에 저장한다.
# 파일 이름에 진단명이 드러나지 않게 이름을 문항 id로 바꾼다.
import io
import pathlib
import sys
import urllib.request

from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
url, qid, n = sys.argv[1], sys.argv[2], sys.argv[3]
crop = None
if '--crop' in sys.argv:
    crop = tuple(int(v) for v in sys.argv[sys.argv.index('--crop') + 1].split(','))

req = urllib.request.Request(url, headers={'User-Agent': 'KMLE-Daily/1.0 (personal non-commercial study site)'})
img = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=60).read()))
img = img.convert('RGB')
print(f'원본 크기 {img.size}')
if crop:
    img = img.crop(crop)
if img.width > 1400:
    img = img.resize((1400, round(img.height * 1400 / img.width)), Image.LANCZOS)
out = root / 'img' / f'{qid}-{n}.jpg'
out.parent.mkdir(exist_ok=True)
img.save(out, 'JPEG', quality=85, optimize=True)
print(f'저장 {out.relative_to(root)} {img.size} {out.stat().st_size // 1024} KB')
