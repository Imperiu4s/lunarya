package hu.lunarya.client.gui;

import java.awt.Color;
import java.util.HashMap;
import java.util.Map;

/**
 * A kliens színe: a Lunarya lila téma színeit a választott árnyalatra forgatja.
 * Az alapérték a saját lila témánk (ilyenkor semmi sem változik).
 */
public final class Theme {
    public static final String[] NAMES = {"Lunarya lila", "Égkék", "Türkiz", "Menta", "Arany", "Rózsa", "Piros",
            "Egyéni"};
    public static final int CUSTOM = NAMES.length - 1;
    private static final float[] HUES = {244.5f, 208f, 182f, 152f, 42f, 322f, 356f, 0f};
    /** A Lunarya kiemelőszín (0xFF8F87F1) árnyalata fokban. */
    private static final float BASE = 244.5f;

    private static float shift;
    private static final Map<Integer, Integer> CACHE = new HashMap<>();

    private Theme() {}

    /** A téma beállítása (előre megadott szín vagy egyéni árnyalat fokban). */
    public static void set(int preset, float customHue) {
        float hue = preset == CUSTOM ? customHue : HUES[Math.max(0, Math.min(HUES.length - 1, preset))];
        float s = preset == 0 ? 0f : hue - BASE;
        if (s != shift) {
            shift = s;
            CACHE.clear();
        }
    }

    /** A lila témához tervezett szín a választott árnyalatban (az átlátszóság marad). */
    public static int t(int argb) {
        if (shift == 0f) {
            return argb;
        }
        Integer v = CACHE.get(argb);
        if (v == null) {
            v = rotate(argb);
            CACHE.put(argb, v);
        }
        return v;
    }

    private static int rotate(int argb) {
        int r = (argb >> 16) & 0xFF;
        int g = (argb >> 8) & 0xFF;
        int b = argb & 0xFF;
        float[] hsb = Color.RGBtoHSB(r, g, b, null);
        if (hsb[1] < 0.04f) {
            return argb;
        }
        float h = hsb[0] + shift / 360f;
        h -= (float) Math.floor(h);
        int rgb = Color.HSBtoRGB(h, hsb[1], hsb[2]) & 0xFFFFFF;
        return (argb & 0xFF000000) | rgb;
    }

    /** A választható színek mintája (a kiemelőszín az adott árnyalatban), a varázslóhoz. */
    public static int preview(int preset, float customHue) {
        float hue = preset == CUSTOM ? customHue : HUES[Math.max(0, Math.min(HUES.length - 1, preset))];
        if (preset == 0) {
            return 0xFF8F87F1;
        }
        float[] hsb = Color.RGBtoHSB(0x8F, 0x87, 0xF1, null);
        return 0xFF000000 | (Color.HSBtoRGB(hue / 360f, hsb[1], hsb[2]) & 0xFFFFFF);
    }
}
