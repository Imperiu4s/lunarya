package hu.lunarya.client.gui.ui;

import com.mojang.blaze3d.platform.NativeImage;
import hu.lunarya.client.LunaryaClient;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.font.FontRenderContext;
import java.awt.font.LineMetrics;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.File;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.Map;

/**
 * Sima, élsimított szöveg a Windows saját Segoe UI betűjével (mint a launcherben),
 * pontosan a megjelenítési képpontméretben raszterizálva. A betűket nem
 * csomagoljuk a modba: a rendszerből olvassuk, hiányuk esetén a Java
 * alapértelmezett talpatlan betűje jön.
 */
public final class TextCache {
    public enum Weight {
        REGULAR("segoeui.ttf", Font.PLAIN),
        SEMIBOLD("seguisb.ttf", Font.BOLD),
        BOLD("segoeuib.ttf", Font.BOLD),
        BLACK("seguibl.ttf", Font.BOLD);

        final String file;
        final int fallbackStyle;

        Weight(String file, int fallbackStyle) {
            this.file = file;
            this.fallbackStyle = fallbackStyle;
        }
    }

    static final int PAD = 2;
    private static final FontRenderContext FRC = new FontRenderContext(null, true, true);
    private static final Map<Weight, Font> BASE = new EnumMap<>(Weight.class);
    private static final Map<String, Float> WIDTHS = new HashMap<>();
    private static final Map<String, float[]> METRICS = new HashMap<>();

    static {
        // Csak képre rajzolunk, ablakot nem nyitunk: az AWT ne próbáljon grafikus környezetet indítani.
        if (System.getProperty("java.awt.headless") == null) {
            System.setProperty("java.awt.headless", "true");
        }
    }

    private TextCache() {}

    private static Font base(Weight w) {
        return BASE.computeIfAbsent(w, k -> {
            String dir = System.getenv("WINDIR");
            File f = new File(dir == null ? "C:\\Windows" : dir, "Fonts\\" + k.file);
            if (f.isFile()) {
                try {
                    return Font.createFont(Font.TRUETYPE_FONT, f);
                } catch (Throwable t) {
                    LunaryaClient.LOG.warn("A(z) {} betű nem tölthető be", f, t);
                }
            }
            return new Font(Font.SANS_SERIF, k.fallbackStyle, 12);
        });
    }

    private static Font font(float px, Weight w) {
        return base(w).deriveFont(px);
    }

    /** Fél képpontra kerekített méret (a gyorsítótár kulcsához). */
    static float snap(float px) {
        return Math.max(4f, Math.round(px * 2f) / 2f);
    }

    public static float width(String s, float px, Weight w) {
        float size = snap(px);
        String key = w.ordinal() + "|" + size + "|" + s;
        Float v = WIDTHS.get(key);
        if (v == null) {
            if (WIDTHS.size() > 4000) {
                WIDTHS.clear();
            }
            v = (float) font(size, w).getStringBounds(s, FRC).getWidth();
            WIDTHS.put(key, v);
        }
        return v;
    }

    /** [nagybetűmagasság, felső kiterjedés, alsó kiterjedés] a megadott méretben. */
    static float[] metrics(float px, Weight w) {
        float size = snap(px);
        return METRICS.computeIfAbsent(w.ordinal() + "|" + size, k -> {
            Font f = font(size, w);
            LineMetrics lm = f.getLineMetrics("ÁHgy", FRC);
            float cap = (float) f.createGlyphVector(FRC, "H").getVisualBounds().getHeight();
            return new float[] {cap, lm.getAscent(), lm.getDescent()};
        });
    }

    /** Egy raszterizált szöveg: fehér képpontok, az élsimítás az alfában. */
    static final class Raster {
        final int w;
        final int h;
        final int[] argb;
        /** Az alapvonal távolsága a kép tetejétől. */
        final float baseline;

        Raster(int w, int h, int[] argb, float baseline) {
            this.w = w;
            this.h = h;
            this.argb = argb;
            this.baseline = baseline;
        }
    }

    /** A szöveg raszterizálása `px` méretben (PAD képpont szegéllyel körben). */
    static Raster raster(String s, float px, Weight w) {
        float size = snap(px);
        Font f = font(size, w);
        Rectangle2D bounds = f.getStringBounds(s, FRC);
        LineMetrics lm = f.getLineMetrics(s, FRC);
        int ascent = (int) Math.ceil(lm.getAscent());
        int descent = (int) Math.ceil(lm.getDescent());
        int iw = Math.max(1, (int) Math.ceil(bounds.getWidth()) + PAD * 2);
        int ih = ascent + descent + PAD * 2;
        BufferedImage img = new BufferedImage(iw, ih, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_ON);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
            g.setFont(f);
            g.setColor(Color.WHITE);
            g.drawString(s, (float) PAD, (float) (PAD + ascent));
        } finally {
            g.dispose();
        }
        int[] out = new int[iw * ih];
        for (int y = 0; y < ih; y++) {
            for (int x = 0; x < iw; x++) {
                int a = img.getRGB(x, y) >>> 24;
                // Sötét háttéren a lineáris élsimítás vékonynak hat: enyhe gamma.
                int ga = a == 0 ? 0 : (int) Math.round(Math.pow(a / 255.0, 0.82) * 255.0);
                out[y * iw + x] = (ga << 24) | 0xFFFFFF;
            }
        }
        return new Raster(iw, ih, out, PAD + ascent);
    }

    static UiTex.Entry texture(String s, float px, Weight w) {
        float size = snap(px);
        return UiTex.get("text" + w.ordinal() + "|" + size + "|" + s, base -> {
            Raster r = raster(s, size, w);
            NativeImage out = new NativeImage(r.w, r.h, false);
            for (int y = 0; y < r.h; y++) {
                for (int x = 0; x < r.w; x++) {
                    out.setPixel(x, y, r.argb[y * r.w + x]);
                }
            }
            base[0] = r.baseline;
            return out;
        });
    }
}
