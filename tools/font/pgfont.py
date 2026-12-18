# PG Display / PG Text typeface — original geometric design, drawn from stroke skeletons.
# Every glyph below is defined here from scratch (centre-lines + 45° chamfers),
# then expanded into outlines with shapely and written out as font files.
import json, math, base64, sys
from shapely.geometry import LineString, LinearRing, Polygon, box
from shapely.ops import unary_union
from shapely.geometry.polygon import orient
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

CAP = 720          # cap height (units per em = 1000)
SC = 560           # small-cap height used for lowercase
ASC, DESC = 900, -220

# base widths (display width at scale 1). None = width follows the stroke (I, |)
BW = dict(A=760, B=760, C=720, D=760, E=700, F=680, G=760, H=760, I=None, J=680, K=760, L=620, M=880,
          N=760, O=780, P=740, Q=780, R=760, S=740, T=720, U=760, V=760, W=1000, X=760, Y=760, Z=720)
BW.update({'0': 720, '1': 440, '2': 720, '3': 720, '4': 740, '5': 720, '6': 720, '7': 680, '8': 720, '9': 720})


def ext(p, q, e):
    """extend segment p->q by e at both ends"""
    dx, dy = q[0] - p[0], q[1] - p[1]; l = math.hypot(dx, dy)
    ux, uy = dx / l, dy / l
    return (p[0] - ux * e, p[1] - uy * e), (q[0] + ux * e, q[1] + uy * e)


def glyph(ch, H, sw, c, ws):
    """returns (width, strokes, fills, extras). strokes: (points, closed, cap, mitre)"""
    h = sw / 2
    up = ch.upper() if ch not in 'éÉ' else 'É'
    base = 'E' if up == 'É' else up
    if base in BW:
        W = (BW[base] * ws) if BW[base] else sw
        if H < CAP and BW[base]: W *= .92
    else:
        W = None
    S, F, X = [], [], []
    E = 260
    def s(*pts, closed=False, cap='square', ml=5.0): S.append((list(pts), closed, cap, ml))
    def rect(x0, y0, x1, y1, to=F): to.append(Polygon([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]))
    if W is not None:
        L, R, B, T, M = h, W - h, h, H - h, H * .5
        k = min(46, c * .5)
        E = 260
    g = base
    # ---------------- letters ----------------
    if g == 'A':
        s((L, B), (L, T - c), (L + c, T), (R - c, T), (R, T - c), (R, B)); s((L, H * .44), (R, H * .44))
    elif g == 'B':
        s((L, B), (L, T), (R - c, T), (R, T - c), (R, M + k), (R - k, M), (R, M - k), (R, B + c), (R - c, B), closed=True)
        s((L, M), (R - k, M))
    elif g == 'C':
        s((R, T), (L + c, T), (L, T - c), (L, B + c), (L + c, B), (R, B))
    elif g == 'D':
        s((L, B), (L, T), (R - c, T), (R, T - c), (R, B + c), (R - c, B), closed=True)
    elif g == 'E':
        s((R, T), (L, T), (L, B), (R, B)); s((L, M), (R - W * .1, M))
        if up == 'É':
            ax = W * .42; X.append(Polygon([(ax, H + 50), (ax + sw * .85, H + 50), (ax + sw * .85 + 120, H + 190), (ax + 120, H + 190)]))
    elif g == 'F':
        s((R, T), (L, T), (L, B)); s((L, M), (R - W * .1, M))
    elif g == 'G':
        s((R, T), (L + c, T), (L, T - c), (L, B + c), (L + c, B), (R, B), (R, M), (L + (R - L) * .48, M))
    elif g == 'H':
        s((L, B), (L, T)); s((R, B), (R, T)); s((L, M), (R, M))
    elif g == 'I':
        s((L, B), (L, T))
    elif g == 'J':
        s((R, T), (R, B + c), (R - c, B), (L, B), (L, H * .34))
    elif g == 'K':
        kx = R - c - 70 * (W / 760)
        s((L, B), (L, T)); s((L, M), (kx, M), (R + 60, T + 130), ml=10); s((kx, M), (R + 60, B - 130), ml=10)
    elif g == 'L':
        s((L, T), (L, B), (R, B))
    elif g == 'M':
        s((L, B), (L, T + E), (L, T), (W / 2, H * .36), (R, T), (R, T + E), ml=12); s((R, T), (R, B))
    elif g == 'N':
        s((L, B - E), (L, T), (R, B), (R, T + E), ml=12)
    elif g == 'O':
        s((L + c, B), (L, B + c), (L, T - c), (L + c, T), (R - c, T), (R, T - c), (R, B + c), (R - c, B), closed=True)
    elif g == 'P':
        s((L, B), (L, T), (R - c, T), (R, T - c), (R, M + c * .5), (R - c * .5, M), (L, M))
    elif g == 'Q':
        s((L + c, B), (L, B + c), (L, T - c), (L + c, T), (R - c, T), (R, T - c), (R, B + c), (R - c, B), closed=True)
        a, b = ext((W * .56, H * .34), (W, -20), E); s(a, b, cap='flat')
    elif g == 'R':
        s((L, B), (L, T), (R - c, T), (R, T - c), (R, M + c * .5), (R - c * .5, M), (L, M))
        a, b = ext((L + (R - L) * .42, M), (R, B), E); s((L + (R - L) * .42, M), b, cap='flat')
    elif g == 'S':
        s((R, T), (L + c, T), (L, T - c), (L, M + c * .5), (L + c * .5, M), (R - c * .5, M), (R, M - c * .5), (R, B + c), (R - c, B), (L, B))
    elif g == 'T':
        s((L, T), (R, T)); s((W / 2, T), (W / 2, B))
    elif g == 'U':
        s((L, T), (L, B + c), (L + c, B), (R - c, B), (R, B + c), (R, T))
    elif g == 'V':
        s((L, T + E), (L, H * .46), (W / 2, B - 60), (R, H * .46), (R, T + E), ml=12)
    elif g == 'W':
        s((L, T + E), (L, B), (W / 2, H * .5), (R, B), (R, T + E), ml=12)
    elif g == 'X':
        a, b = ext((L, B), (R, T), E); s(a, b, cap='flat'); a, b = ext((L, T), (R, B), E); s(a, b, cap='flat')
    elif g == 'Y':
        s((L, T + E), (L, H * .74), (W / 2, H * .4), (R, H * .74), (R, T + E), ml=12); s((W / 2, H * .42), (W / 2, B))
    elif g == 'Z':
        s((L, T), (R, T), (L, B), (R, B), ml=12)
    # ---------------- digits ----------------
    elif g == '0':
        s((L + c, B), (L, B + c), (L, T - c), (L + c, T), (R - c, T), (R, T - c), (R, B + c), (R - c, B), closed=True)
        s((W * .5 - sw * .05, H * .4), (W * .5 + sw * .05, H * .6), cap='square')
    elif g == '1':
        s((L, T - 150), (L + 150, T), (R, T), (R, B), ml=6)
    elif g == '2':
        s((L, T), (R - c, T), (R, T - c), (R, M + c * .5), (R - c * .5, M), (L + c * .5, M), (L, M - c * .5), (L, B), (R, B))
    elif g == '3':
        s((L, T), (R - c, T), (R, T - c), (R, B + c), (R - c, B), (L, B)); s((L + W * .28, M), (R, M))
    elif g == '4':
        sx = W * .7
        s((L, T), (L, M - 40), (R, M - 40)); s((sx, T), (sx, B))
    elif g == '5':
        s((R, T), (L, T), (L, M), (R - c * .5, M), (R, M - c * .5), (R, B + c), (R - c, B), (L, B))
    elif g == '6':
        s((R, T), (L + c, T), (L, T - c), (L, B + c), (L + c, B), (R - c, B), (R, B + c), (R, M - c * .5), (R - c * .5, M), (L, M))
    elif g == '7':
        s((L, T), (R - c, T), (R, T - c), (R, B))
    elif g == '8':
        s((L + c, B), (L, B + c), (L, M - k), (L + k, M), (L, M + k), (L, T - c), (L + c, T), (R - c, T), (R, T - c), (R, M + k), (R - k, M), (R, M - k), (R, B + c), (R - c, B), closed=True)
        s((L + k, M), (R - k, M))
    elif g == '9':
        s((R, M), (L + c * .5, M), (L, M + c * .5), (L, T - c), (L + c, T), (R - c, T), (R, T - c), (R, B + c), (R - c, B), (L, B))
    # ---------------- punctuation ----------------
    else:
        W = None
        if ch == ' ':
            W = H * .42 * ws
        elif ch == '.':
            W = sw; rect(0, 0, sw, sw)
        elif ch == ',':
            W = sw; rect(0, 0, sw, sw); F.append(Polygon([(sw * .35, 0), (sw, 0), (sw * .45, -sw * .95), (-sw * .2, -sw * .95)]))
        elif ch == ':':
            W = sw; rect(0, 0, sw, sw); rect(0, H * .5, sw, H * .5 + sw)
        elif ch == ';':
            W = sw; rect(0, 0, sw, sw); F.append(Polygon([(sw * .35, 0), (sw, 0), (sw * .45, -sw * .95), (-sw * .2, -sw * .95)])); rect(0, H * .5, sw, H * .5 + sw)
        elif ch == '!':
            W = sw; h2 = sw / 2; s((h2, H - h2), (h2, sw * 1.55 + 20 + h2)); rect(0, 0, sw, sw)
        elif ch == '?':
            W = 640 * ws; L, R, T, M = h, W - h, H - h, H * .5; q = W * .5
            s((L, T), (R - c, T), (R, T - c), (R, M + c * .5), (R - c * .5, M), (q, M), (q, sw * 1.55 + 20 + h)); rect(q - h, 0, q + h, sw)
        elif ch == "'":
            W = sw * .8; rect(0, H - H * .3, sw * .8, H)
        elif ch == '"':
            W = sw * 2.4; rect(0, H - H * .3, sw * .8, H); rect(sw * 1.6, H - H * .3, sw * 2.4, H)
        elif ch in '-–—':
            W = {'-': 420, '–': 560, '—': 900}[ch] * ws; y = H * .45; s((h, y), (W - h, y))
        elif ch == '·':
            W = sw; y0 = H * .45 - sw / 2; rect(0, y0, sw, y0 + sw)
        elif ch == '/':
            W = 520 * ws; a, b = ext((h, 0), (W - h, H), E); s(a, b, cap='flat')
        elif ch in '()':
            W = 300 * ws + sw; L, R, B, T = h, W - h, h, H - h; cc = c * .7
            pts = [(R, T + 40), (L + cc, T + 40), (L, T + 40 - cc), (L, B - 40 + cc), (L + cc, B - 40), (R, B - 40)]
            if ch == ')': pts = [(W - x, y) for x, y in pts]
            s(*pts); Hc = (-40, H + 40)
        elif ch in '[]':
            W = 240 * ws + sw; L, R, B, T = h, W - h, h, H - h
            pts = [(R, T + 40), (L, T + 40), (L, B - 40), (R, B - 40)]
            if ch == ']': pts = [(W - x, y) for x, y in pts]
            s(*pts)
        elif ch == '+':
            r = H * .3; W = 2 * r; y = H * .45; s((r, y - r + h), (r, y + r - h)); s((h, y), (W - h, y))
        elif ch == '×':
            r = H * .27; W = 2 * r; y = H * .45
            s((0, y - r), (W, y + r), cap='flat'); s((0, y + r), (W, y - r), cap='flat')
        elif ch == '◆':
            r = H * .34; W = 2 * r; y = H * .42; F.append(Polygon([(r, y - r), (W, y), (r, y + r), (0, y)]))
        elif ch == '|':
            W = sw; s((h, h - 120), (h, H - h + 120))
        elif ch == '<' or ch == '>':
            W = 440 * ws; L, R = h, W - h; y = H * .45; d = H * .32
            pts = [(R, y + d), (L, y), (R, y - d)]
            if ch == '>': pts = [(W - x, yy) for x, yy in pts]
            s(*pts, ml=12)
        else:
            return None
    return W, S, F, X


def outline(ch, H, sw, c, ws):
    r = glyph(ch, H, sw, c, ws)
    if r is None: return None
    W, S, F, X = r
    h = sw / 2
    parts = []
    for pts, closed, cap, ml in S:
        geom = LinearRing(pts) if closed else LineString(pts)
        parts.append(geom.buffer(h, cap_style=cap, join_style='mitre', mitre_limit=ml))
    lo, hi = (-60, H + 60) if ch in '()[]|' else (0, H)
    shape = unary_union(parts).intersection(box(0, lo, W, hi)) if parts else Polygon()
    shape = unary_union([shape] + F + X)
    return W, shape


def polys(shape):
    if shape.is_empty: return []
    gs = [shape] if shape.geom_type == 'Polygon' else [g for g in shape.geoms if g.geom_type == 'Polygon']
    out = []
    for p in gs:
        p = orient(p.simplify(.6), sign=-1.0)  # exterior clockwise (y-up), holes counter-clockwise
        rings = [[(round(x), round(y)) for x, y in p.exterior.coords[:-1]]]
        rings += [[(round(x), round(y)) for x, y in i.coords[:-1]] for i in p.interiors]
        out.append(rings)
    return out


CHARS = [chr(c) for c in range(ord('A'), ord('Z') + 1)] + [chr(c) for c in range(ord('a'), ord('z') + 1)] + list('0123456789') + list(" .,:;!?'\"-–—·/()[]+×◆|<>Éé")


def build_style(sw, c, ws, sb):
    G = {}
    for ch in CHARS:
        lower = ch.islower() and ch != 'é' or ch == 'é'
        H = SC if lower else CAP
        sww = sw * .94 if lower else sw
        cc = c * .85 if lower else c
        r = outline(ch, H, sww, cc, ws)
        if r is None: print('missing', ch); continue
        W, shape = r
        G[ch] = dict(adv=round(W + 2 * sb), off=sb, polys=polys(shape))
    return G


def write_font(G, family, style, weight, path):
    names = {ch: ('space' if ch == ' ' else 'uni%04X' % ord(ch)) for ch in G}
    order = ['.notdef'] + [names[ch] for ch in G]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap({ord(ch): names[ch] for ch in G})
    glyphs, metrics = {}, {}
    pen = TTGlyphPen(None); pen.moveTo((50, 0)); pen.lineTo((50, 700)); pen.lineTo((450, 700)); pen.lineTo((450, 0)); pen.closePath()
    glyphs['.notdef'] = pen.glyph(); metrics['.notdef'] = (500, 50)
    for ch, d in G.items():
        pen = TTGlyphPen(None); xmin = None
        for rings in d['polys']:
            for ring in rings:
                pts = [(x + d['off'], y) for x, y in ring]
                pen.moveTo(pts[0])
                for p in pts[1:]: pen.lineTo(p)
                pen.closePath()
                mx = min(p[0] for p in pts); xmin = mx if xmin is None else min(xmin, mx)
        glyphs[names[ch]] = pen.glyph(); metrics[names[ch]] = (d['adv'], xmin if xmin is not None else 0)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ASC, descent=DESC)
    fb.setupNameTable({'familyName': family, 'styleName': style, 'uniqueFontIdentifier': f'{family}-{style}', 'fullName': f'{family} {style}', 'psName': f'{family}-{style}'.replace(' ', ''), 'version': 'Version 1.000'})
    fb.setupOS2(sTypoAscender=ASC, sTypoDescender=DESC, sTypoLineGap=0, usWinAscent=ASC, usWinDescent=-DESC, usWeightClass=weight, sCapHeight=CAP, sxHeight=SC, fsType=0)
    fb.setupPost()
    fb.font.flavor = 'woff2'
    fb.save(path)


def typeface_json(G, chars):
    out = {'glyphs': {}, 'familyName': 'PG Display', 'ascender': ASC, 'descender': DESC, 'underlinePosition': -100, 'underlineThickness': 50,
           'boundingBox': {'yMin': DESC, 'xMin': 0, 'yMax': ASC, 'xMax': 1000}, 'resolution': 1000, 'original_font_information': {'format': 0, 'fontFamily': 'PG Display (original)'}}
    for ch in chars:
        d = G[ch]; o = []; xs = [0]
        for rings in d['polys']:
            for ring in rings:
                o.append('m %d %d ' % (ring[0][0] + d['off'], ring[0][1]) + ' '.join('l %d %d' % (x + d['off'], y) for x, y in ring[1:]))
                xs += [x + d['off'] for x, _ in ring]
        out['glyphs'][ch] = {'ha': d['adv'], 'x_min': min(xs), 'x_max': max(xs), 'o': ' '.join(o)}
    return out


if __name__ == '__main__':
    # Run from anywhere:  python3 tools/font/pgfont.py
    # Writes the web fonts to fonts/ and the 3D letter outlines to src/font3d.json (then run: npm run build)
    import os
    here = os.path.dirname(os.path.abspath(__file__)); root = os.path.normpath(os.path.join(here, '..', '..'))
    work = os.path.join(here, 'out'); os.makedirs(work, exist_ok=True)
    STY = {  # family, style, weight, stroke, chamfer, width-scale, side-bearing
        'display-500': ('PG Display', 'Medium', 500, 86, 80, 1.0, 50),
        'display-700': ('PG Display', 'Bold', 700, 116, 88, 1.0, 52),
        'display-900': ('PG Display', 'Black', 900, 150, 95, 1.0, 55),
        'text-500': ('PG Text', 'Medium', 500, 74, 62, .74, 40),
        'text-700': ('PG Text', 'Bold', 700, 100, 66, .74, 42),
    }
    all_g = {}
    for key, (fam, sty, wt, sw, c, ws, sb) in STY.items():
        G = build_style(sw, c, ws, sb); all_g[key] = G
        out = os.path.join(root, 'fonts', f'pg-{key}.woff2')
        write_font(G, fam, sty, wt, out)
        print(key, len(G), 'glyphs,', os.path.getsize(out), 'bytes')
    json.dump(typeface_json(all_g['display-900'], [chr(c) for c in range(65, 91)] + list('0123456789 ')), open(os.path.join(root, 'src', 'font3d.json'), 'w'), separators=(',', ':'))
    json.dump({k: {ch: d for ch, d in v.items()} for k, v in all_g.items()}, open(os.path.join(work, 'glyphs.json'), 'w'))
    print('3D letters -> src/font3d.json')
