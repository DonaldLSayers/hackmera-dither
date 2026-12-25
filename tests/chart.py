from array import array
W, H = 1280,720
# Flat patches in sRGB, converted into simulated linear sensor samples below.
BARS = [(240,30,30),(20,230,30),(30,40,230),(235,215,35),(30,210,220),(190,30,220),
        (120,120,120),(230,230,230)]


def linear(x):
    y = x / 255
    return round(1023 * (y / 12.92 if y <= .04045 else ((y+.055)/1.055)**2.4))


def synthetic():
    # A full frame. Coloured bars, a constant patch and a high-frequency, unsaturated ramp.
    rows = []
    for parity in [0,1]:
        rgb = [[linear(c) for c in col] for col in BARS]
        rows.append([rgb[x//160][2-parity-(x&1)] for x in range(W)])
    samples = array('H')
    for y in range(H):
        if y < 320: samples.extend(rows[y%2])
        elif y < 560: samples.extend([linear(128)] * W)
        else: samples.extend((x*3+y*5) % 1024 for x in range(W))
    raw = bytearray()
    for i in range(0,len(samples),4):
        a,b,c,d=samples[i:i+4]
        raw.extend((a | b<<10 | c<<20 | d<<30).to_bytes(5,'little'))
    assert len(raw) == W*H*10//8
    return samples,bytes(raw)
