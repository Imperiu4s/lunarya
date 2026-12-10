package hu.lunarya.client.gui.ui;

import com.mojang.blaze3d.platform.NativeImage;

/**
 * Élsimított lekerekített formák kilencszeletes textúrái, a tényleges
 * képpontméretben számolva (sarkok 1:1-ben rajzolódnak, ezért élesek).
 */
final class Shapes {
    private Shapes() {}

    /** Teli lekerekített téglalap; sarokméret = r. */
    static UiTex.Entry fill(int r) {
        return UiTex.get("fill" + r, b -> {
            int c = r;
            int n = 2 * c + 1;
            NativeImage img = new NativeImage(n, n, false);
            for (int y = 0; y < n; y++) {
                for (int x = 0; x < n; x++) {
                    float d = sdf(x + 0.5f, y + 0.5f, n, n, r, 0);
                    img.setPixel(x, y, white(cov(d)));
                }
            }
            return img;
        });
    }

    /** Keret t vastagsággal; sarokméret = max(r, t). */
    static UiTex.Entry ring(int r, int t) {
        return UiTex.get("ring" + r + "_" + t, b -> {
            int c = Math.max(r, t);
            int n = 2 * c + 1;
            NativeImage img = new NativeImage(n, n, false);
            for (int y = 0; y < n; y++) {
                for (int x = 0; x < n; x++) {
                    float outer = sdf(x + 0.5f, y + 0.5f, n, n, r, 0);
                    float inner = sdf(x + 0.5f, y + 0.5f, n, n, Math.max(0, r - t), t);
                    img.setPixel(x, y, white(cov(outer) * (1f - cov(inner))));
                }
            }
            return img;
        });
    }

    /** Lágy árnyék: r sugarú forma, blur szélességű elhalványulással; sarokméret = r + blur. */
    static UiTex.Entry shadow(int r, int blur) {
        return UiTex.get("shadow" + r + "_" + blur, b -> {
            int c = r + blur;
            int n = 2 * c + 1;
            NativeImage img = new NativeImage(n, n, false);
            for (int y = 0; y < n; y++) {
                for (int x = 0; x < n; x++) {
                    float d = sdf(x + 0.5f, y + 0.5f, n, n, r, blur);
                    float a;
                    if (d <= 0) {
                        a = 1f;
                    } else {
                        float t = Math.max(0f, 1f - d / blur);
                        a = t * t * (3 - 2 * t) * t;
                    }
                    img.setPixel(x, y, white(a));
                }
            }
            return img;
        });
    }

    /**
     * Előjeles távolság egy (inset-tel beljebb húzott) lekerekített téglalaptól
     * a [0,w]×[0,h] képen belül; negatív = belül.
     */
    private static float sdf(float px, float py, int w, int h, float r, float inset) {
        float cx = w / 2f;
        float cy = h / 2f;
        float hx = w / 2f - inset;
        float hy = h / 2f - inset;
        float qx = Math.abs(px - cx) - (hx - r);
        float qy = Math.abs(py - cy) - (hy - r);
        float ox = Math.max(qx, 0f);
        float oy = Math.max(qy, 0f);
        return (float) Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0f) - r;
    }

    private static float cov(float d) {
        return Math.max(0f, Math.min(1f, 0.5f - d));
    }

    private static int white(float a) {
        int al = Math.round(Math.max(0f, Math.min(1f, a)) * 255f);
        return (al << 24) | 0xFFFFFF;
    }
}
