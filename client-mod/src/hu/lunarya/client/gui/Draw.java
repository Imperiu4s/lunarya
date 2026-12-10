package hu.lunarya.client.gui;

import hu.lunarya.client.gui.ui.Canvas;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.util.Util;

/** A Lunarya felület színei és rajzoló segédfüggvényei (élsimított, lekerekített elemek). */
public final class Draw {
    public static final int PANEL = 0xEE2A2166;
    public static final int PANEL_LINE = 0x80786CDC;
    public static final int CARD = 0xCC3A2E80;
    public static final int CARD_HOVER = 0xE64A3C9C;
    public static final int ACCENT = 0xFF8F87F1;
    public static final int ACCENT_HI = 0xFFC9C4FF;
    public static final int ACCENT_DEEP = 0xFF5C52C9;
    public static final int TEXT = 0xFFECEAFF;
    public static final int DIM = 0xFFA59FD4;
    public static final int FAINT = 0xFF746FA8;
    public static final int OFF = 0xFF4A4190;
    public static final int DARK_TEXT = 0xFF17123A;
    public static final int HUD_BG = 0x80261C60;
    public static final int OK = 0xFF6EE7B7;
    public static final int WARN = 0xFFFCD34D;
    public static final int ERR = 0xFFF87171;

    private Draw() {}

    /** Kitöltött, lekerekített téglalap (élsimítva, a valódi képpontméretben). */
    public static void round(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int argb) {
        Canvas.roundGui(g, x, y, w, h, r, argb);
    }

    /** Vékony, lekerekített keret (élsimítva). */
    public static void outline(GuiGraphicsExtractor g, int x, int y, int w, int h, int r, int argb) {
        Canvas.ringGui(g, x, y, w, h, r, argb);
    }

    /** A HUD-elemek alapértelmezett háttere. */
    public static void hudBox(GuiGraphicsExtractor g, int x, int y, int w, int h) {
        round(g, x, y, w, h, 3, HUD_BG);
    }

    /** Kör (pl. kapcsoló gombja). */
    public static void dot(GuiGraphicsExtractor g, int x, int y, int size, int argb) {
        Canvas.roundGui(g, x, y, size, size, size / 2f, argb);
    }

    public static void textCentered(GuiGraphicsExtractor g, Font font, String s, int cx, int y, int argb,
            boolean shadow) {
        g.text(font, s, cx - font.width(s) / 2, y, argb, shadow);
    }

    /** Levágja a szöveget, hogy elférjen (három ponttal a végén). */
    public static String trim(Font font, String s, int maxWidth) {
        if (font.width(s) <= maxWidth) {
            return s;
        }
        String dots = "...";
        int end = s.length();
        while (end > 0 && font.width(s.substring(0, end) + dots) > maxWidth) {
            end--;
        }
        return s.substring(0, end).stripTrailing() + dots;
    }

    public static int alpha(int argb, float a) {
        int al = Math.round(((argb >>> 24) & 0xFF) * Math.max(0f, Math.min(1f, a)));
        return (al << 24) | (argb & 0xFFFFFF);
    }

    public static int lerp(int c1, int c2, float t) {
        t = Math.max(0f, Math.min(1f, t));
        int a = Math.round(((c1 >>> 24) & 0xFF) + (((c2 >>> 24) & 0xFF) - ((c1 >>> 24) & 0xFF)) * t);
        int r = Math.round(((c1 >> 16) & 0xFF) + (((c2 >> 16) & 0xFF) - ((c1 >> 16) & 0xFF)) * t);
        int gr = Math.round(((c1 >> 8) & 0xFF) + (((c2 >> 8) & 0xFF) - ((c1 >> 8) & 0xFF)) * t);
        int b = Math.round((c1 & 0xFF) + ((c2 & 0xFF) - (c1 & 0xFF)) * t);
        return (a << 24) | (r << 16) | (gr << 8) | b;
    }

    /** Lassan körbeforduló szivárványszín (Lunar-stílusú „chroma”). */
    public static int chroma(float offset) {
        float h = ((Util.getMillis() % 4000L) / 4000f + offset) % 1f;
        return 0xFF000000 | hsv(h, 0.5f, 1f);
    }

    /** HSV → RGB (0xRRGGBB, átlátszóság nélkül); h, s, v 0..1 között. */
    public static int hsv(float h, float s, float v) {
        float r;
        float g;
        float b;
        int i = (int) Math.floor(h * 6);
        float f = h * 6 - i;
        float p = v * (1 - s);
        float q = v * (1 - f * s);
        float t = v * (1 - (1 - f) * s);
        switch (Math.floorMod(i, 6)) {
            case 0 -> { r = v; g = t; b = p; }
            case 1 -> { r = q; g = v; b = p; }
            case 2 -> { r = p; g = v; b = t; }
            case 3 -> { r = p; g = q; b = v; }
            case 4 -> { r = t; g = p; b = v; }
            default -> { r = v; g = p; b = q; }
        }
        return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
    }
}
