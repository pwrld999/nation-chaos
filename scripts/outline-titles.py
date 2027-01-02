#!/usr/bin/env python3
"""Outline each hill and hill-list name in Fraunces (600 weight, display optical size) so thumbnails rendered through <img>
show the brand typeface without embedding a font. Run after adding hills:  python3 scripts/outline-titles.py
Needs: pip install fonttools brotli uharfbuzz  (all open source). Output: catalog/title-paths.json"""
import json, io, os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb

root = os.path.join(os.path.dirname(__file__), '..')
font = TTFont(os.path.join(root, 'site/assets/fonts/fraunces.woff2'))
inst = instancer.instantiateVariableFont(font, {'wght': 600, 'opsz': 144})
inst.flavor = None
buf = io.BytesIO(); inst.save(buf); data = buf.getvalue()
face = hb.Face(data); hbfont = hb.Font(face)
upem = face.upem; k = 1000 / upem
glyphs = inst.getGlyphSet(); order = inst.getGlyphOrder()
out = {}
titles = json.load(open(os.path.join(root, 'catalog/peaks.json')))
lists_dir = os.path.join(root, 'catalog/lists')  # tick-list posters are titled with the list's name
if os.path.isdir(lists_dir):
    for f in sorted(os.listdir(lists_dir)):
        l = json.load(open(os.path.join(lists_dir, f))); titles.append({'slug': l['slug'], 'name': l['name']})
for peak in titles:
    b = hb.Buffer(); b.add_str(peak['name']); b.guess_segment_properties()
    hb.shape(hbfont, b, {'kern': True, 'liga': True})
    x = 0; parts = []
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        pen = SVGPathPen(glyphs, ntos=lambda v: str(int(round(v))))
        glyphs[order[info.codepoint]].draw(TransformPen(pen, (k, 0, 0, -k, (x + pos.x_offset) * k, -pos.y_offset * k)))
        parts.append(pen.getCommands()); x += pos.x_advance
    out[peak['slug']] = {'d': ''.join(parts), 'w': round(x * k)}
json.dump(out, open(os.path.join(root, 'catalog/title-paths.json'), 'w'), separators=(',', ':'))
print('outlined', len(out), 'titles;', os.path.getsize(os.path.join(root, 'catalog/title-paths.json')) // 1024, 'KB')
