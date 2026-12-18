# Renders a specimen sheet of the PG Display / PG Text typeface (run pgfont.py first)
import json, os, cairocffi as cairo
HERE = os.path.dirname(os.path.abspath(__file__))
G = json.load(open(os.path.join(HERE, 'out', 'glyphs.json')))
Wd, Ht = 2020, 1500
S = cairo.ImageSurface(cairo.FORMAT_ARGB32, Wd, Ht); g = cairo.Context(S)
g.set_source_rgb(.04, .06, .12); g.paint()
def text(style, s, x, y, size, col=(.93, .95, 1)):
    sc = size / 1000; G2 = G[style]
    for ch in s:
        d = G2.get(ch)
        if d is None: g.set_source_rgb(1, 0, 0); g.rectangle(x, y - 700 * sc, 300 * sc, 700 * sc); g.fill(); x += 300 * sc; continue
        for rings in d['polys']:
            for ring in rings:
                g.move_to(x + (ring[0][0] + d['off']) * sc, y - ring[0][1] * sc)
                for px, py in ring[1:]: g.line_to(x + (px + d['off']) * sc, y - py * sc)
                g.close_path()
        g.set_fill_rule(cairo.FILL_RULE_WINDING); g.set_source_rgb(*col); g.fill()
        x += d['adv'] * sc
    return x
y = 90
for st in ['display-900', 'display-700', 'display-500']:
    text(st, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 40, y, 62); y += 78
    text(st, 'abcdefghijklmnopqrstuvwxyz  0123456789', 40, y, 62); y += 78
    text(st, ".,:;!?'\"-–—·/()[]+×◆|<>Éé", 40, y, 62); y += 96
for st in ['text-700', 'text-500']:
    text(st, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ  abcdefghijklmnopqrstuvwxyz  0123456789', 40, y, 46); y += 60
    text(st, ".,:;!?'\"-–—·/()[]+×◆|<>Éé  PORTFOLIO GAME V1 · WORLD  tap to travel", 40, y, 46); y += 80
text('display-900', 'PORTFOLIO GAME V1', 40, y + 40, 120, (.3, .79, 1)); y += 150
text('display-700', 'THE ROAD IS JUST A SUGGESTION', 40, y, 54); y += 70
text('display-700', 'You can break bounds   But with a bit of creativity....', 40, y, 44); y += 60
text('display-700', 'The sky it JUST the Beginning   CAFÉ   YOU 2 – 1 RIVAL   1:23.45', 40, y, 44); y += 60
text('text-700', 'on the water · waterfront route    TAP A ◆ TO FAST TRAVEL  ·  2× TAP  RESPAWN', 40, y, 34)
S.write_to_png(os.path.join(HERE, '..', '..', 'media', 'font-specimen.png')); print('media/font-specimen.png')
