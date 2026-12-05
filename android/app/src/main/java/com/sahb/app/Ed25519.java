package com.sahb.app;

import java.math.BigInteger;
import java.security.MessageDigest;
import java.util.Arrays;

/**
 * Ed25519 signature verification (RFC 8032), used to check version.json before an update is trusted.
 * Plain BigInteger arithmetic: slow-ish, but it runs once per update check, and it has no dependency
 * on the Android version (java.security gained Ed25519 only in Android 13).
 */
final class Ed25519 {
    private static final BigInteger TWO = BigInteger.valueOf(2);
    private static final BigInteger P = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19));
    private static final BigInteger L = BigInteger.ONE.shiftLeft(252).add(new BigInteger("27742317777372353535851937790883648493"));
    private static final BigInteger D = BigInteger.valueOf(-121665).multiply(BigInteger.valueOf(121666).modInverse(P)).mod(P);
    private static final BigInteger SQRT_M1 = TWO.modPow(P.subtract(BigInteger.ONE).shiftRight(2), P);
    private static final BigInteger[] BASE;

    static {
        BigInteger y = BigInteger.valueOf(4).multiply(BigInteger.valueOf(5).modInverse(P)).mod(P);
        BASE = new BigInteger[]{recoverX(y, 0), y};
    }

    private Ed25519() {
    }

    private static BigInteger recoverX(BigInteger y, int sign) {
        BigInteger y2 = y.multiply(y).mod(P);
        BigInteger x2 = y2.subtract(BigInteger.ONE).multiply(D.multiply(y2).add(BigInteger.ONE).modInverse(P)).mod(P);
        BigInteger x = x2.modPow(P.add(BigInteger.valueOf(3)).shiftRight(3), P);
        if (!x.multiply(x).subtract(x2).mod(P).equals(BigInteger.ZERO)) x = x.multiply(SQRT_M1).mod(P);
        if (!x.multiply(x).subtract(x2).mod(P).equals(BigInteger.ZERO)) return null;
        if (x.equals(BigInteger.ZERO) && sign == 1) return null;
        if (x.testBit(0) != (sign == 1)) x = P.subtract(x);
        return x;
    }

    /** Affine twisted-Edwards addition (the formula is complete for Ed25519). */
    private static BigInteger[] add(BigInteger[] p, BigInteger[] q) {
        BigInteger t = D.multiply(p[0]).multiply(q[0]).mod(P).multiply(p[1]).mod(P).multiply(q[1]).mod(P);
        BigInteger x3 = p[0].multiply(q[1]).add(q[0].multiply(p[1])).mod(P).multiply(BigInteger.ONE.add(t).modInverse(P)).mod(P);
        BigInteger y3 = p[1].multiply(q[1]).add(p[0].multiply(q[0])).mod(P).multiply(BigInteger.ONE.subtract(t).mod(P).modInverse(P)).mod(P);
        return new BigInteger[]{x3, y3};
    }

    private static BigInteger[] mul(BigInteger[] p, BigInteger k) {
        BigInteger[] r = {BigInteger.ZERO, BigInteger.ONE};
        BigInteger[] a = p;
        for (int i = 0; i < k.bitLength(); i++) {
            if (k.testBit(i)) r = add(r, a);
            a = add(a, a);
        }
        return r;
    }

    private static BigInteger le(byte[] b, int off, int len) {
        byte[] r = new byte[len];
        for (int i = 0; i < len; i++) r[len - 1 - i] = b[off + i];
        return new BigInteger(1, r);
    }

    private static BigInteger[] decode(byte[] b, int off) {
        byte[] c = Arrays.copyOfRange(b, off, off + 32);
        int sign = (c[31] >> 7) & 1;
        c[31] &= 0x7F;
        BigInteger y = le(c, 0, 32);
        if (y.compareTo(P) >= 0) return null;
        BigInteger x = recoverX(y, sign);
        return x == null ? null : new BigInteger[]{x, y};
    }

    static boolean verify(byte[] publicKey, byte[] message, byte[] sig) {
        try {
            if (publicKey == null || publicKey.length != 32 || sig == null || sig.length != 64) return false;
            BigInteger[] a = decode(publicKey, 0), r = decode(sig, 0);
            if (a == null || r == null) return false;
            BigInteger s = le(sig, 32, 32);
            if (s.compareTo(L) >= 0) return false;
            MessageDigest md = MessageDigest.getInstance("SHA-512");
            md.update(sig, 0, 32);
            md.update(publicKey);
            md.update(message);
            BigInteger h = le(md.digest(), 0, 64).mod(L);
            BigInteger[] left = mul(BASE, s);
            BigInteger[] right = add(r, mul(a, h));
            return left[0].equals(right[0]) && left[1].equals(right[1]);
        } catch (Exception e) {
            return false;
        }
    }
}
