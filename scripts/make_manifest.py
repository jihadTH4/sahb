#!/usr/bin/env python3
"""Writes version.json for the download site (see docs/RELEASING.md).

usage: make_manifest.py --version 1.2.0 --code 15 --apk Sahb.apk --url URL --notes "..." --out version.json
"""
import argparse, datetime, hashlib, json, os

ap = argparse.ArgumentParser()
ap.add_argument('--version', required=True)
ap.add_argument('--code', required=True, type=int)
ap.add_argument('--apk', required=True)
ap.add_argument('--url', required=True)
ap.add_argument('--notes', default='')
ap.add_argument('--out', required=True)
a = ap.parse_args()

data = open(a.apk, 'rb').read()
m = {
    'version': a.version,
    'date': datetime.date.today().isoformat(),
    'notes': a.notes.strip(),
    'android': {
        'url': a.url,
        'sha256': hashlib.sha256(data).hexdigest(),
        'size': len(data),
        'versionCode': a.code,
    },
}
# the signature covers these exact bytes: write them once, never re-serialize
with open(a.out, 'w', encoding='utf-8', newline='\n') as f:
    json.dump(m, f, ensure_ascii=False, indent=2)
    f.write('\n')
print(json.dumps(m, ensure_ascii=False, indent=2))
