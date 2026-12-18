# Pack baked frames (npz, 2x, linear) into channel-packed opaque RGB data planes + JSON atlas, split into pages.
# Planes are opaque RGB on purpose: browsers premultiply alpha on decode, which would destroy data stored in RGB
# under a zero alpha. Every channel is an 8-bit grayscale datum:
#   body rects: P0 = (lum, base, shirt)  P1 = (stripe, trim, shorts)  P2 = (socks, boots, hands)
#   hair rects: P0 = (short.l, short.a, afro.l)  P1 = (afro.a, long.l, long.a)  P2 = (buzz.l, buzz.a, -)
# lum is display-referred (sRGB-encoded, calibrated so a fully lit white surface ~= 255).
# Pages: each page has its own body region and hair region, so the runtime builds tinted sheets per page lazily.
# usage: pack.py SRC DST PREFIX REF_FRAME HEIGHT_FRAME [CAL]
import numpy as np, json, os, sys
from PIL import Image
SRC, DST, PREFIX, REF, HREF = sys.argv[1:6]; CALARG = float(sys.argv[6]) if len(sys.argv) > 6 else None
os.makedirs(DST, exist_ok=True)
man = json.load(open(f'{SRC}/manifest.json')); keys = man['frames']; ANC = man['anchor']; ANCS = man.get('anchors', {})
COV = ['shirt', 'stripe', 'trim', 'shorts', 'socks', 'boots', 'hands']
HAIR = ['short', 'afro', 'long', 'buzz']
PAGES = {'core': ['run', 'idle', 'dribble', 'fall'],
         'act': ['pass', 'shot', 'header', 'tackle', 'slide', 'stumble', 'getup', 'def_beaten'],
         'skill': ['skill_stepover', 'skill_roulette', 'skill_elastico', 'skill_nutmeg', 'skill_heel', 'skill_rabona', 'skill_feint'],
         'gk': ['gkcatch', 'gkthrow', 'diveS', 'diveN', 'throwin', 'celeb', 'kneeslide', 'gk_ready', 'diveHS', 'diveHN', 'diveLS', 'diveLN', 'tipS', 'tipN', 'gk_punch', 'gk_claim', 'gk_smother', 'gk_roll'],
         'gkdm': [k + sd for k in ('gkdM', 'gkdC', 'gkup') for sd in 'LR'],          # keeper saves, split so a phone decodes only what a save needs
         'gkdl': [k + sd for k in ('gkdL',) for sd in 'LR'],
         'gkdh': [k + sd for k in ('gkdH', 'gktip') for sd in 'LR'],
         'gkdx': [k + sd for k in ('gkblk',) for sd in 'LR'] + ['gkspread', 'gkpar'],
         'fan': ['sit', 'stand', 'cheer', 'scarf', 'clap']}
def split(k):
    an, d, i = k.rsplit('_', 2); return an, d, int(i)
def page_of(anim):
    for p, l in PAGES.items():
        if anim in l: return p
    return 'core'
def srgb(x):
    x = np.clip(x, 0, 1); return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)

# T3 r5: the new keeper set replaces the old single-view dives; keeper save anims keep the r/d/u views (dr/ur fall back to r)
OLD_DIVES = {'diveS', 'diveN', 'diveHS', 'diveHN', 'diveLS', 'diveLN', 'tipS', 'tipN'}
keys = [k for k in keys if split(k)[0] not in OLD_DIVES]
F = {k: {n: v.astype(np.float32) for n, v in np.load(f'{SRC}/{k}.npz').items()} for k in keys}
if CALARG: CAL = CALARG
else:
    ref = F[REF]; m = ref['a'] > 0.95; CAL = float(np.percentile(ref['lum'][m] / ref['a'][m], 97)) * 1.02
print('calibration', CAL)
def down2(x): return x.reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2).mean(axis=(1, 3))
def frame_channels(d, scale):
    f = (lambda x: down2(x)) if scale == 1 else (lambda x: x)
    a = f(d['a']); out = {'lum': srgb(f(d['lum']) / np.maximum(a, 1e-4) / CAL), 'a': a}
    for n in COV: out[n] = np.minimum(f(d[n]), a)
    for h in HAIR:
        ha = f(d['ha_' + h]); out['hl_' + h] = srgb(f(d['hl_' + h]) / np.maximum(ha, 1e-4) / CAL); out['ha_' + h] = ha
    toon(out, 'lum', 'a', scale)
    for h in HAIR: toon(out, 'hl_' + h, 'ha_' + h, scale, hair=True)
    return {k: np.clip(np.round(v * 255), 0, 255).astype(np.uint8) for k, v in out.items()}
def smooth(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def erode(m, r):
    o = m.copy()
    for _ in range(r):
        p = np.pad(o, 1); o = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return o
def toon(out, lk, ak, scale, hair=False):
    # anime cel look: three flat tones (shade / mid / light) with a narrow soft step, a touch of the original shading,
    # and a dark inner contour along the silhouette (1 px at 1x, 2 px at 2x)
    l = out[lk]; a = out[ak]
    t = 0.50 + 0.30 * smooth(0.30, 0.36, l) + 0.20 * smooth(0.66, 0.72, l)
    if hair: t = 0.55 + 0.45 * smooth(0.38, 0.46, l)
    t = 0.85 * t + 0.15 * l
    inside = a > 0.5; edge = inside & ~erode(inside, 1)
    t = np.where(edge, 0.14, t)
    # outer contour: one extra ring of opaque dark pixels around the silhouette (the clean anime line)
    p = np.pad(inside, 1); ring = (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & ~inside
    if scale == 2: p = np.pad(ring | inside, 1); ring = ring | ((p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & ~inside)
    t = np.where(ring, 0.12, t); out[ak] = np.where(ring, np.maximum(a, 0.9), a)
    out[lk] = t
def bbox(mask, pad=1):
    ys, xs = np.nonzero(mask)
    if len(xs) == 0: return None
    return [int(max(0, xs.min() - pad)), int(max(0, ys.min() - pad)), int(min(mask.shape[1], xs.max() + 1 + pad)), int(min(mask.shape[0], ys.max() + 1 + pad))]
def shelf(rects, width):
    pos = {}; x = y = sh = 0
    for rid, w, h in sorted(rects, key=lambda r: -r[2]):
        if x + w > width: x = 0; y += sh; sh = 0
        pos[rid] = (x, y); x += w + 1; sh = max(sh, h + 1)
    return pos, y + sh
LAYOUT = {'b': [['lum', 'a', 'shirt'], ['stripe', 'trim', 'shorts'], ['socks', 'boots', 'hands']],
          'h': [['hl_short', 'ha_short', 'hl_afro'], ['ha_afro', 'hl_long', 'ha_long'], ['hl_buzz', 'ha_buzz', None]]}
atlas = {'version': 2, 'elev': man.get('elev', 35), 'cal': CAL, 'anims': {}, 'scales': {}, 'hair': HAIR}
for k in keys:
    an, d, i = split(k); A = atlas['anims'].setdefault(an, {'n': 0, 'dirs': [], 'page': page_of(an)})
    A['n'] = max(A['n'], i + 1)
    if d not in A['dirs']: A['dirs'].append(d)
total = 0
ALLKEYS = keys
for scale in (1, 2):
    keys = ALLKEYS if scale == 1 else [k for k in ALLKEYS if page_of(split(k)[0]) == 'core']   # the runtime only uses 2x core frames
    chans = {k: frame_channels(F[k], scale) for k in keys}; info = {}
    for k in keys:
        c = chans[k]; hm = np.zeros_like(c['a'], bool)
        for h in HAIR: hm |= c['ha_' + h] > 0
        info[k] = (bbox(c['a'] > 0), bbox(hm))
    area = sum((b[2] - b[0]) * (b[3] - b[1]) for bb in info.values() for b in bb if b)
    Wd = 1024 if scale == 1 else 2048
    while Wd > 128 and area / Wd < Wd * 0.3: Wd //= 2
    pos = {}; pages = {}; regions = {}; PY = {}
    for pg in PAGES:
        ks = [k for k in keys if page_of(split(k)[0]) == pg]
        if not ks: continue
        Y = 0
        for an in [a for a in PAGES[pg] if any(split(k)[0] == a for k in ks)]:
            ka = [k for k in ks if split(k)[0] == an]; e = {}
            for ti, tag in enumerate(('b', 'h')):
                rs = [(k, info[k][ti][2] - info[k][ti][0], info[k][ti][3] - info[k][ti][1]) for k in ka if info[k][ti]]
                p, H = shelf(rs, Wd)
                for k, (x, y) in p.items(): pos[k + '|' + tag] = (x, y + Y)
                e[tag] = [Y, H]; Y += H
            rw = max([pos[k + '|b'][0] + info[k][0][2] - info[k][0][0] for k in ka] + [pos[k + '|h'][0] + info[k][1][2] - info[k][1][0] for k in ka if info[k][1]])
            regions[an] = {'page': pg, 'w': int(rw), 'bodyY': e['b'][0], 'bodyH': e['b'][1], 'hairY': e['h'][0], 'hairH': e['h'][1]}
        pages[pg] = {'h': Y}
    planes = {pg: [np.zeros((pages[pg]['h'], Wd, 3), np.uint8) for _ in range(3)] for pg in pages}; fr = {}
    for k in keys:
        c = chans[k]; an = split(k)[0]; pg = page_of(an); e = {'a': an}
        for tag, b in (('b', info[k][0]), ('h', info[k][1])):
            if not b: continue
            x, y = pos[k + '|' + tag]; w, h = b[2] - b[0], b[3] - b[1]
            for pi, chs in enumerate(LAYOUT[tag]):
                for ci, n in enumerate(chs):
                    if n: planes[pg][pi][y:y + h, x:x + w, ci] = c[n][b[1]:b[3], b[0]:b[2]]
            an_ = ANCS.get(k, ANC); ax0, ay0 = an_[0] * scale / 2, an_[1] * scale / 2
            e[tag] = [int(x), int(y), int(w), int(h), round(ax0 - b[0], 2), round(ay0 - b[1], 2)]   # x,y within page; ox/oy anchor inside rect
        fr[k] = e
    refH = ANC[1] * scale / 2 - info[HREF][0][1] - 1
    for pg in pages:
        files = []
        for pi in range(3):
            fn = f'{PREFIX}_{scale}x_{pg}_{pi}.png'; Image.fromarray(planes[pg][pi], 'RGB').save(f'{DST}/{fn}', optimize=True); files.append(fn)
            total += os.path.getsize(f'{DST}/{fn}')
        pages[pg]['files'] = files
    atlas['scales'][str(scale)] = {'w': Wd, 'refH': round(float(refH), 1), 'pages': pages, 'regions': regions, 'frames': fr}
    print(f'{PREFIX} {scale}x w={Wd} refH={refH:.1f} pages={ {k: v["h"] for k, v in pages.items()} }')
json.dump(atlas, open(f'{DST}/{PREFIX}_atlas.json', 'w'), separators=(',', ':'))
print('bytes png', total, 'json', os.path.getsize(f'{DST}/{PREFIX}_atlas.json'))
