#!/usr/bin/env python3
"""Signs version.json with Ed25519 and writes version.sig next to it.

The key is the same base64 seed file used for the developer's other apps (update-ed25519.key).
usage: sign_manifest.py KEYFILE version.json
Reads the key from KEYFILE only; never prints it.
"""
import base64, os, sys
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization

key_path, target = sys.argv[1], sys.argv[2]
seed = base64.b64decode(open(key_path, 'rb').read().strip())
if len(seed) != 32:
    sys.exit('not a key file')
priv = Ed25519PrivateKey.from_private_bytes(seed)
body = open(target, 'rb').read()
sig = priv.sign(body)
out = os.path.join(os.path.dirname(os.path.abspath(target)), 'version.sig')
open(out, 'w').write(base64.b64encode(sig).decode() + '\n')
pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
print('public key:', base64.b64encode(pub).decode())
print('wrote', out)
