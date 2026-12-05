#!/usr/bin/env python3
"""Fills the placeholders of site/index.html from version.json -> OUT/index.html (see docs/RELEASING.md)."""
import json, sys, datetime

manifest, template, out = sys.argv[1], sys.argv[2], sys.argv[3]
m = json.load(open(manifest, encoding='utf-8'))
a = m['android']
AR_MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول']
d = datetime.date.fromisoformat(m['date'])
vals = {
    '__VERSION__': m['version'],
    '__DATE__': f'{d.day} {AR_MONTHS[d.month - 1]} {d.year}',
    '__APK_URL__': a['url'],
    '__SIZE_MB__': f"{a['size'] / 1048576:.1f}",
    '__SHA256__': a['sha256'],
    '__NOTES__': m.get('notes', '').replace('&', '&amp;').replace('<', '&lt;'),
}
t = open(template, encoding='utf-8').read()
for k, v in vals.items():
    t = t.replace(k, v)
open(out, 'w', encoding='utf-8').write(t)
