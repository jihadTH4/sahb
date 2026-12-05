import java.lang.reflect.Method;
import java.security.*;
import java.util.Arrays;

/** Checks the app's pure-Java Ed25519 verifier against the JDK's own signer (run by CI; see scripts/test-ed25519.sh). */
public class Ed25519Test {
    public static void main(String[] a) throws Exception {
        Class<?> c = Class.forName("com.sahb.app.Ed25519");
        Method verify = c.getDeclaredMethod("verify", byte[].class, byte[].class, byte[].class);
        verify.setAccessible(true);
        KeyPairGenerator g = KeyPairGenerator.getInstance("Ed25519");
        int n = 0;
        for (int i = 0; i < 25; i++) {
            KeyPair kp = g.generateKeyPair();
            byte[] enc = kp.getPublic().getEncoded();
            byte[] pub = Arrays.copyOfRange(enc, enc.length - 32, enc.length);
            byte[] msg = new byte[i * 13];
            new SecureRandom().nextBytes(msg);
            Signature s = Signature.getInstance("Ed25519");
            s.initSign(kp.getPrivate());
            s.update(msg);
            byte[] sig = s.sign();
            check((boolean) verify.invoke(null, pub, msg, sig), "valid signature rejected");
            if (msg.length > 0) {
                byte[] m2 = msg.clone(); m2[0] ^= 1;
                check(!(boolean) verify.invoke(null, pub, m2, sig), "tampered message accepted");
            }
            byte[] s2 = sig.clone(); s2[10] ^= 1;
            check(!(boolean) verify.invoke(null, pub, msg, s2), "tampered signature accepted");
            check(!(boolean) verify.invoke(null, new byte[32], msg, sig), "wrong key accepted");
            check(!(boolean) verify.invoke(null, pub, msg, Arrays.copyOf(sig, 63)), "short signature accepted");
            n++;
        }
        System.out.println("Ed25519: " + n + " random keys ok");
    }

    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }
}
