package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.Setting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.item.Items;

/** Saját célkereszt: forma, méret, rés, vastagság, szín, körvonal. */
public final class CrosshairModule extends Module {
    private static CrosshairModule instance;
    private static final int[] COLORS = {0xFFFFFFFF, 0xFFC9C4FF, 0xFF86EFAC, 0xFFF87171, 0xFF7DD3FC, 0xFFFCD34D};

    public final Setting.Choice style = add(new Setting.Choice("style", "Forma", 0, "Kereszt", "Pont", "Kereszt + pont"));
    public final Setting.Num size = add(new Setting.Num("size", "Hossz", 4, 1, 10, 1, ""));
    public final Setting.Num gap = add(new Setting.Num("gap", "Rés", 2, 0, 6, 1, ""));
    public final Setting.Num thickness = add(new Setting.Num("thickness", "Vastagság", 1, 1, 3, 1, ""));
    public final Setting.Choice color = add(new Setting.Choice("color", "Szín", 0, "Fehér", "Levendula", "Zöld",
            "Piros", "Égkék", "Sárga"));
    public final Setting.Bool outline = add(new Setting.Bool("outline", "Fekete körvonal", true));

    public CrosshairModule() {
        super("crosshair", "Célkereszt", "Saját célkereszt a gyári helyett.", Category.VISUAL, Items.TARGET, false);
        instance = this;
    }

    /** A HudMixin hívja a gyári célkereszt helyett; igaz, ha rajzoltunk. */
    public static boolean draw(GuiGraphicsExtractor g) {
        CrosshairModule c = instance;
        if (c == null || !c.isEnabled()) {
            return false;
        }
        Minecraft mc = Minecraft.getInstance();
        if (mc.player == null || mc.player.isSpectator() || !mc.options.getCameraType().isFirstPerson()) {
            return false;
        }
        c.paint(g, g.guiWidth(), g.guiHeight());
        return true;
    }

    private void paint(GuiGraphicsExtractor g, int sw, int sh) {
        int cx = (sw - 15) / 2 + 7;
        int cy = (sh - 15) / 2 + 7;
        int t = thickness.i();
        int len = size.i();
        int gp = gap.i();
        int col = COLORS[Math.min(color.index(), COLORS.length - 1)];
        int x0 = cx - (t - 1) / 2;
        int y0 = cy - (t - 1) / 2;
        boolean cross = style.index() != 1;
        boolean dot = style.index() != 0;
        for (int pass = 0; pass < 2; pass++) {
            boolean border = pass == 0;
            if (border && !outline.on()) {
                continue;
            }
            int o = border ? 1 : 0;
            int c = border ? 0xC0000000 : col;
            if (cross) {
                rect(g, x0 - gp - len, y0, x0 - gp, y0 + t, o, c);
                rect(g, x0 + t + gp, y0, x0 + t + gp + len, y0 + t, o, c);
                rect(g, x0, y0 - gp - len, x0 + t, y0 - gp, o, c);
                rect(g, x0, y0 + t + gp, x0 + t, y0 + t + gp + len, o, c);
            }
            if (dot) {
                rect(g, x0, y0, x0 + t, y0 + t, o, c);
            }
        }
    }

    private static void rect(GuiGraphicsExtractor g, int x1, int y1, int x2, int y2, int grow, int color) {
        g.fill(x1 - grow, y1 - grow, x2 + grow, y2 + grow, color);
    }
}
