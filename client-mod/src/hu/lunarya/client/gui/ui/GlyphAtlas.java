package hu.lunarya.client.gui.ui;

import com.mojang.blaze3d.platform.NativeImage;
import hu.lunarya.client.LunaryaClient;
import hu.lunarya.client.gui.ui.TextCache.Weight;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

/**
 * A HUD betűi közös textúralapokon („atlasz”).
 *
 * <p>Ha minden betű külön textúra, a játék minden betűt külön rajzolási hívással küld a
 * videokártyának, ami a HUD-dal együtt harmadára vitte le az FPS-t. Így egy lapon van
 * az összes betű (minden méretben és vastagságban), és egy HUD-elem szövege egyetlen
 * hívással rajzolódik. A lapok a futás végéig megmaradnak; ha nagyon sok méret gyűlik
 * össze (pl. sok GUI-méret-váltás után), mindent eldobunk és újrakezdjük.
 */
final class GlyphAtlas {
    static final int SIZE = 512;
    private static final int MAX_PAGES = 6;
    private static final int GAP = 1;

    static final class Glyph {
        final Identifier tex;
        final int x;
        final int y;
        final int w;
        final int h;
        final float baseline;

        Glyph(Identifier tex, int x, int y, int w, int h, float baseline) {
            this.tex = tex;
            this.x = x;
            this.y = y;
            this.w = w;
            this.h = h;
            this.baseline = baseline;
        }
    }

    private static final class Page {
        final Identifier id;
        final DynamicTexture tex;
        final NativeImage img;
        int cx = GAP;
        int cy = GAP;
        int rowH;

        Page(int n) {
            img = new NativeImage(SIZE, SIZE, true);
            id = Identifier.fromNamespaceAndPath("lunarya", "dyn/hud_glyphs_" + n);
            tex = new DynamicTexture(() -> "Lunarya HUD-betűk", img);
            Minecraft.getInstance().getTextureManager().register(id, tex);
        }

        /** Hely egy w×h méretű betűnek; null, ha a lap megtelt. */
        int[] place(int w, int h) {
            if (cx + w + GAP > SIZE) {
                cx = GAP;
                cy += rowH + GAP;
                rowH = 0;
            }
            if (cy + h + GAP > SIZE) {
                return null;
            }
            int[] at = {cx, cy};
            cx += w + GAP;
            rowH = Math.max(rowH, h);
            return at;
        }
    }

    private static final List<Page> PAGES = new ArrayList<>();
    private static final Map<Long, Glyph> GLYPHS = new HashMap<>();
    /** Eldobott lapok: csak kicsit később szabadítjuk fel, mert az aktuális képkocka még használhatja őket. */
    private static final List<Page> RETIRED = new ArrayList<>();
    private static long retiredAt;
    private static int created;

    private GlyphAtlas() {}

    static Glyph get(int cp, float size, Weight weight) {
        if (!RETIRED.isEmpty() && System.currentTimeMillis() - retiredAt > 1000) {
            for (Page p : RETIRED) {
                Minecraft.getInstance().getTextureManager().release(p.id);
            }
            RETIRED.clear();
        }
        long key = ((long) cp << 22) | ((long) weight.ordinal() << 20) | (long) Math.round(size * 2f);
        Glyph g = GLYPHS.get(key);
        if (g == null) {
            g = make(cp, size, weight);
            if (g != null) {
                GLYPHS.put(key, g);
            }
        }
        return g;
    }

    private static Glyph make(int cp, float size, Weight weight) {
        TextCache.Raster r;
        try {
            r = TextCache.raster(new String(Character.toChars(cp)), size, weight);
        } catch (Throwable t) {
            LunaryaClient.LOG.warn("A(z) U+{} betű nem raszterizálható", Integer.toHexString(cp), t);
            return null;
        }
        if (r.w + 2 * GAP > SIZE || r.h + 2 * GAP > SIZE) {
            return null;
        }
        Page page = PAGES.isEmpty() ? null : PAGES.get(PAGES.size() - 1);
        int[] at = page == null ? null : page.place(r.w, r.h);
        if (at == null) {
            if (PAGES.size() >= MAX_PAGES) {
                reset();
            }
            page = new Page(created++);
            PAGES.add(page);
            at = page.place(r.w, r.h);
        }
        for (int y = 0; y < r.h; y++) {
            for (int x = 0; x < r.w; x++) {
                page.img.setPixel(at[0] + x, at[1] + y, r.argb[y * r.w + x]);
            }
        }
        page.tex.upload();
        return new Glyph(page.id, at[0], at[1], r.w, r.h, r.baseline);
    }

    /** Minden lap eldobása (újrakezdés). */
    static void reset() {
        RETIRED.addAll(PAGES);
        retiredAt = System.currentTimeMillis();
        PAGES.clear();
        GLYPHS.clear();
    }
}
