package hu.lunarya.client.gui.ui;

import hu.lunarya.client.gui.ui.TextCache.Weight;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import org.joml.Matrix3x2fStack;

/**
 * Sima (nem pixeles) betű a HUD-modulokhoz a Minecraft-betű helyett.
 *
 * A koordináták a szokásos GUI-egységek (mint a {@code g.text(font, ...)}-nél: a sor
 * teteje, 9 egység sormagasság), de a betűk a képernyő valódi képpontméretében
 * készülnek, a HUD-elem méretezését is figyelembe véve. A gyorsan változó számok
 * (FPS, koordináták) miatt betűnként gyorsítótárazunk, így nem kell minden új
 * értékhez új textúra.
 */
public final class HudFont {
    /** Sormagasság GUI-egységben (mint a Minecraft-betűnél). */
    public static final int LINE = 9;
    /** Betűméret GUI-egységben. */
    private static final float EM = 9.6f;
    /** Az alapvonal a sor tetejétől (GUI-egység). */
    private static final float BASELINE = 7.3f;
    private static final Weight DEFAULT = Weight.SEMIBOLD;
    /** Ebben a méretben mérjük a betűszélességeket (a mérés arányosan skálázódik). */
    private static final float REF = 64f;

    private static final Map<Long, Float> ADVANCE = new HashMap<>();

    /** A mostani rajzolások betűvastagsága (a HUD-modul a saját beállítására állítja). */
    private static Weight weight = DEFAULT;

    private HudFont() {}

    /** Igaz: a gyári (pixeles) Minecraft-betűvel írunk (a kliens beállításai között választható). */
    private static boolean vanilla;

    public static void useVanillaFont(boolean on) {
        vanilla = on;
    }

    private static Font mcFont() {
        return Minecraft.getInstance().font;
    }

    /** Beállítja a betűvastagságot; visszaadja az előzőt (a visszaállításhoz). */
    public static Weight use(Weight w) {
        Weight prev = weight;
        weight = w == null ? DEFAULT : w;
        return prev;
    }

    private static float advance(int cp) {
        long key = ((long) cp << 2) | weight.ordinal();
        Float a = ADVANCE.get(key);
        if (a == null) {
            a = TextCache.width(new String(Character.toChars(cp)), REF, weight) * EM / REF;
            ADVANCE.put(key, a);
        }
        return a;
    }

    /** A szöveg szélessége GUI-egységben. */
    public static float widthF(String s) {
        if (s == null || s.isEmpty()) {
            return 0f;
        }
        if (vanilla) {
            return mcFont().width(s);
        }
        float w = 0f;
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i);
            w += advance(cp);
            i += Character.charCount(cp);
        }
        return w;
    }

    /** A szöveg szélessége GUI-egységben, felfelé kerekítve. */
    public static int width(String s) {
        return (int) Math.ceil(widthF(s));
    }

    /** Szöveg vízszintesen középre igazítva (cx a közepe, y a sor teteje). */
    public static void drawCentered(GuiGraphicsExtractor g, String s, float cx, float y, int argb, boolean shadow) {
        draw(g, s, cx - widthF(s) / 2f, y, argb, shadow);
    }

    /** Szöveg rajzolása (x, y: a sor bal felső sarka GUI-egységben); visszaadja a szélességét. */
    public static float draw(GuiGraphicsExtractor g, String s, float x, float y, int argb, boolean shadow) {
        if (s == null || s.isEmpty() || (argb >>> 24) == 0) {
            return 0f;
        }
        if (vanilla) {
            Matrix3x2fStack pose = g.pose();
            pose.pushMatrix();
            pose.translate(x, y);
            g.text(mcFont(), s, 0, 0, argb, shadow);
            pose.popMatrix();
            return mcFont().width(s);
        }
        Matrix3x2fStack pose = g.pose();
        // ennyi valódi képpont egy (méretezett) GUI-egység
        float k = (float) Math.hypot(pose.m00(), pose.m01()) * Minecraft.getInstance().getWindow().getGuiScale();
        if (k <= 0.01f) {
            return 0f;
        }
        float px = EM * k;
        pose.pushMatrix();
        try {
            pose.translate(x, y);
            pose.scale(1f / k, 1f / k);
            float base = BASELINE * k;
            if (shadow) {
                int off = Math.max(1, Math.round(k * 0.55f));
                int a = Math.round(((argb >>> 24) & 0xFF) * 0.55f);
                glyphs(g, s, off, base + off, px, k, a << 24);
            }
            glyphs(g, s, 0f, base, px, k, argb);
        } finally {
            pose.popMatrix();
        }
        return widthF(s);
    }

    private static void glyphs(GuiGraphicsExtractor g, String s, float x0, float baseline, float px, float k,
            int argb) {
        float x = x0;
        float size = TextCache.snap(px);
        for (int i = 0; i < s.length(); ) {
            int cp = s.codePointAt(i);
            i += Character.charCount(cp);
            if (!Character.isWhitespace(cp)) {
                GlyphAtlas.Glyph e = GlyphAtlas.get(cp, size, weight);
                if (e != null) {
                    int dx = Math.round(x) - TextCache.PAD;
                    int dy = Math.round(baseline - e.baseline);
                    // minden betű ugyanarról a lapról: a játék egyetlen hívásban rajzolja őket
                    g.blit(RenderPipelines.GUI_TEXTURED, e.tex, dx, dy, (float) e.x, (float) e.y, e.w, e.h, e.w, e.h,
                            GlyphAtlas.SIZE, GlyphAtlas.SIZE, argb);
                }
            }
            x += advance(cp) * k;
        }
    }
}
