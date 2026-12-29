#!/usr/bin/env python3
"""Cut the real 128 x 112 Game Boy picture (8:7) out of Charmera "8:7" photos.

  python3 gb_extract.py PICT0123.jpg [more.jpg ...] [--scale 8] [--out gb]

Writes a lossless PNG per photo with exactly 4 colours. --scale enlarges each dot (default 8).
Your JPEGs are only read.
"""
import argparse,re
from pathlib import Path
import numpy as np
from PIL import Image
ap=argparse.ArgumentParser();ap.add_argument('photos',nargs='+',type=Path);ap.add_argument('--scale',type=int,default=8);ap.add_argument('--out',type=Path,default=Path('gb'))
a=ap.parse_args()
text=(Path(__file__).resolve().parent.parent/'firmware/core/retro_data.h').read_text().split('dc_rgb')[0]
palettes={n:np.array([int(v) for v in v.split(',')]).reshape(4,3) for v,n in re.findall(r'\{([\d,]+)\}, /\* (\w+) \*/',text)}
a.out.mkdir(exist_ok=True)
for f in a.photos:
    im=Image.open(f).convert('RGB')
    if im.size!=(1440,1080):print(f,'skipped: not a 1440 x 1080 camera photo');continue
    px=np.asarray(im).astype(int)[36:1044,144:1296].reshape(112,9,128,9,3)[:,3:6,:,3:6].mean((1,3))
    d={n:((px[:,:,None]-p)**2).sum(-1) for n,p in palettes.items()}
    name=min(d,key=lambda n:d[n].min(-1).mean())
    if d[name].min(-1).mean()>400:print(f,'skipped: does not look like an 8:7 Game Boy photo');continue
    out=Image.fromarray(palettes[name][d[name].argmin(-1)].astype(np.uint8)).resize((128*a.scale,112*a.scale),Image.NEAREST)
    to=a.out/(f.stem+'_gb.png');out.save(to);print(to,name)
