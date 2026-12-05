#!/bin/sh
# Compiles the app's Ed25519 verifier on a plain JDK and checks it against the JDK's signer.
set -e
D=$(mktemp -d)
javac -nowarn -d "$D" android/app/src/main/java/com/sahb/app/Ed25519.java tests/Ed25519Test.java
java -cp "$D" Ed25519Test
