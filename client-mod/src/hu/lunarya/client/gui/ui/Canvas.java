package hu.lunarya.client.gui.ui;

import hu.lunarya.client.gui.ui.TextCache.Weight;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import org.joml.Matrix3x2fStack;

/**
 * Rajzolás a képernyő valódi képpontjaiban (a GUI-méretezés megkerülésével):
 * a formák, szövegek és ikonok a pontos méretükben készülnek, ezért semmi sem
 * nagyítódik fel és semmi sem pixeles. A koordináták végig egész képpontok.
 */
public final class Canvas {
    private GuiGraphicsExtractor g;
    private float scale = 1f;
    private float alpha = 1f;
    private int width;
    private int height;

    /** Natív képpontos rajzolás kezdete (a GUI-skálázást kiegyenlítő mátrixszal). */
    public void begin(GuiGraphicsExtractor graphics) {
        this.g = graphics;
        var window = Minecraft.getInstance().getWindow();
        scale = Math.max(1, window.getGuiScale());
        width = window.getWidth();
        height = window.getHeight();
        alpha = 1f;
        Matrix3x2fStack pose = g.pose();
        pose.pushMatrix();
        pose.scale(1f / scale, 1f / scale);
    }

    public void end() {
        g.pose().popMatrix();
        g = null;
        UiTex.sweep();
    }

    public GuiGraphicsExtractor graphics() {
        return g;
    }

    /** Ennyi natív képpont egy GUI-egység. */
    public float scale() {
        return scale;
    }

    public int width() {
        return width;
    }

    public int height() {
        return height;
    }

    /** Minden ezután rajzolt elem átlátszóságának szorzója (pl. megnyitási áttűnés). */
    public void setAlpha(float a) {
        alpha = Math.max(0f, Math.min(1f, a));
    }

    public float alpha() {
        return alpha;
    }

    private int col(int argb) {
        if (alpha >= 1f) {
            return argb;
        }
        int a = Math.round(((argb >>> 24) & 0xFF) * alpha);
        return (a << 24) | (argb & 0xFFFFFF);
    }

    // ── Alapformák ───────────────────────────────────────────────────

    public void fill(int x, int y, int w, int h, int argb) {
        if (w > 0 && h > 0 && (argb >>> 24) != 0) {
            g.fill(x, y, x + w, y + h, col(argb));
        }
    }

    public void gradient(int x, int y, int w, int h, int top, int bottom) {
        if (w > 0 && h > 0) {
            g.fillGradient(x, y, x + w, y + h, col(top), col(bottom));
        }
    }

    /** Élsimított, lekerekített, kitöltött téglalap. */
    public void round(int x, int y, int w, int h, int r, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) {
            return;
        }
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
        if (r == 0) {
            fill(x, y, w, h, argb);
            return;
        }
        nineSlice(Shapes.fill(r), r, x, y, w, h, argb, true);
    }

    /** Élsimított, lekerekített keret t képpont vastagon. */
    public void ring(int x, int y, int w, int h, int r, int t, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) {
            return;
        }
        t = Math.max(1, t);
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
        int c = Math.max(r, t);
        if (2 * c > Math.min(w, h)) {
            round(x, y, w, h, r, argb);
            return;
        }
        nineSlice(Shapes.ring(r, t), c, x, y, w, h, argb, false);
    }

    /** Lágy árnyék a téglalap körül (blur képpont szélesen). */
    public void shadow(int x, int y, int w, int h, int r, int blur, int argb) {
        if (w <= 0 || h <= 0 || blur <= 0) {
            return;
        }
        r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
        nineSlice(Shapes.shadow(r, blur), r + blur, x - blur, y - blur, w + 2 * blur, h + 2 * blur, argb, false);
    }

    /** Kör (középpont + sugár). */
    public void circle(float cx, float cy, int radius, int argb) {
        int d = radius * 2;
        round(Math.round(cx - radius), Math.round(cy - radius), d, d, radius, argb);
    }

    private void nineSlice(UiTex.Entry e, int c, int x, int y, int w, int h, int argb, boolean center) {
        if (e == null) {
            return;
        }
        int n = e.w;
        int color = col(argb);
        int mw = w - 2 * c;
        int mh = h - 2 * c;
        // sarkok 1:1-ben
        blit(e, x, y, 0, 0, c, c, c, c, n, color);
        blit(e, x + w - c, y, c + 1, 0, c, c, c, c, n, color);
        blit(e, x, y + h - c, 0, c + 1, c, c, c, c, n, color);
        blit(e, x + w - c, y + h - c, c + 1, c + 1, c, c, c, c, n, color);
        // élek: a középső képpontsor/-oszlop nyújtva
        if (mw > 0) {
            blit(e, x + c, y, c, 0, mw, c, 1, c, n, color);
            blit(e, x + c, y + h - c, c, c + 1, mw, c, 1, c, n, color);
        }
        if (mh > 0) {
            blit(e, x, y + c, 0, c, c, mh, c, 1, n, color);
            blit(e, x + w - c, y + c, c + 1, c, c, mh, c, 1, n, color);
        }
        if (center && mw > 0 && mh > 0) {
            g.fill(x + c, y + c, x + c + mw, y + c + mh, color);
        }
    }

    private void blit(UiTex.Entry e, int x, int y, int u, int v, int w, int h, int uw, int vh, int n, int color) {
        g.blit(RenderPipelines.GUI_TEXTURED, e.id, x, y, u, v, w, h, uw, vh, n, n, color);
    }

    // ── Szöveg ───────────────────────────────────────────────────────

    public static float textWidth(String s, float px, Weight w) {
        return TextCache.width(s, px, w);
    }

    /** Szöveg az alapvonalára igazítva; visszaadja a szélességét. */
    public float text(String s, float x, float baseline, float px, Weight w, int argb) {
        if (s == null || s.isEmpty() || (argb >>> 24) == 0) {
            return 0f;
        }
        UiTex.Entry e = TextCache.texture(s, px, w);
        if (e == null) {
            return 0f;
        }
        int dx = Math.round(x) - 2;
        int dy = Math.round(baseline - e.baseline);
        g.blit(RenderPipelines.GUI_TEXTURED, e.id, dx, dy, 0f, 0f, e.w, e.h, e.w, e.h, e.w, e.h, col(argb));
        return TextCache.width(s, px, w);
    }

    /** Szöveg úgy, hogy a nagybetűk magasságának közepe cy-ra essen. */
    public float textMid(String s, float x, float cy, float px, Weight w, int argb) {
        return text(s, x, cy + capHeight(px, w) / 2f, px, w, argb);
    }

    /** Vízszintesen és függőlegesen középre igazított szöveg. */
    public void textCenter(String s, float cx, float cy, float px, Weight w, int argb) {
        textMid(s, cx - textWidth(s, px, w) / 2f, cy, px, w, argb);
    }

    /** Jobbra igazított szöveg (a jobb széle x). */
    public float textRight(String s, float right, float cy, float px, Weight w, int argb) {
        float tw = textWidth(s, px, w);
        textMid(s, right - tw, cy, px, w, argb);
        return tw;
    }

    public static float capHeight(float px, Weight w) {
        return TextCache.metrics(px, w)[0];
    }

    /** Levágja a szöveget, hogy elférjen (három ponttal). */
    public static String ellipsize(String s, float maxW, float px, Weight w) {
        if (textWidth(s, px, w) <= maxW) {
            return s;
        }
        String dots = "…";
        int end = s.length();
        while (end > 0 && textWidth(s.substring(0, end).stripTrailing() + dots, px, w) > maxW) {
            end--;
        }
        return s.substring(0, end).stripTrailing() + dots;
    }

    // ── Ikonok, képek ────────────────────────────────────────────────

    /** Vonalas ikon (textures/gui/icons/&lt;name&gt;.png) a megadott képpontméretben, színezve. */
    public void icon(String name, int x, int y, int size, int argb) {
        UiTex.Entry e = Icons.icon(name, size);
        if (e != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, e.id, x, y, 0f, 0f, size, size, size, size, size, size, col(argb));
        }
    }

    /** Ikon középre igazítva. */
    public void iconMid(String name, float cx, float cy, int size, int argb) {
        icon(name, Math.round(cx - size / 2f), Math.round(cy - size / 2f), size, argb);
    }

    /** Tetszőleges kép a mod erőforrásai közül (pl. /assets/lunarya/textures/gui/emblem.png). */
    public void image(String path, int x, int y, int w, int h, int argb) {
        UiTex.Entry e = Icons.image(path, w, h);
        if (e != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, e.id, x, y, 0f, 0f, w, h, w, h, w, h, col(argb));
        }
    }

    // ── Vágás ────────────────────────────────────────────────────────

    public void clip(int x, int y, int w, int h) {
        g.enableScissor(x, y, x + w, y + h);
    }

    public void unclip() {
        g.disableScissor();
    }

    // ── GUI-koordinátás segédek (HUD-elemekhez) ──────────────────────

    /**
     * Lekerekített téglalap az aktuális (GUI- vagy HUD-) koordinátákban, de
     * élsimítva, a valódi képpontméretben rajzolva.
     */
    public static void roundGui(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, int argb) {
        shapeGui(g, x, y, w, h, r, 0f, argb);
    }

    /** Vékony lekerekített keret az aktuális koordinátákban, élsimítva. */
    public static void ringGui(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, int argb) {
        shapeGui(g, x, y, w, h, r, -1f, argb);
    }

    private static void shapeGui(GuiGraphicsExtractor g, float x, float y, float w, float h, float r, float ring,
            int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) {
            return;
        }
        Matrix3x2fStack pose = g.pose();
        float k = (float) Math.hypot(pose.m00(), pose.m01()) * Minecraft.getInstance().getWindow().getGuiScale();
        if (k <= 0.01f) {
            return;
        }
        pose.pushMatrix();
        pose.translate(x, y);
        pose.scale(1f / k, 1f / k);
        int pw = Math.max(1, Math.round(w * k));
        int ph = Math.max(1, Math.round(h * k));
        int pr = Math.round(r * k);
        Canvas c = TEMP;
        GuiGraphicsExtractor prev = c.g;
        c.g = g;
        c.alpha = 1f;
        try {
            if (ring < 0) {
                c.ring(0, 0, pw, ph, pr, Math.max(1, Math.round(k * 0.6f)), argb);
            } else {
                c.round(0, 0, pw, ph, pr, argb);
            }
        } finally {
            c.g = prev;
            pose.popMatrix();
        }
    }

    private static final Canvas TEMP = new Canvas();

    /** A menü saját textúráinak felszabadítása (bezáráskor); ami még kell, újra elkészül. */
    public static void releaseCaches() {
        UiTex.releaseAll();
    }
}
