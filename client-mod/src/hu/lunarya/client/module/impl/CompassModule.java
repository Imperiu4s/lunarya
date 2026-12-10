package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.Draw;
import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Setting;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.item.Items;

/** Iránytű-sáv: a nézés iránya égtájakkal, mint egy repülőgép-műszeren. */
public final class CompassModule extends HudModule {
    private static final String[] MAIN = {"É", "ÉK", "K", "DK", "D", "DNy", "Ny", "ÉNy"};

    public final Setting.Num span = add(new Setting.Num("span", "Látott szög", 150, 90, 240, 10, "°"));
    public final Setting.Num length = add(new Setting.Num("length", "Szélesség", 180, 100, 320, 10, " px"));
    public final Setting.Bool degrees = add(new Setting.Bool("degrees", "Fokok kiírása", true));
    public final Setting.Bool ticks = add(new Setting.Bool("ticks", "Osztásvonalak", true));
    public final Setting.Bool redNorth = add(new Setting.Bool("red_north", "Észak pirossal", true));

    public CompassModule() {
        super("compass", "Iránytű", "Égtájak és fokok egy sávban a képernyő tetején.", Category.HUD, Items.COMPASS,
                false, true, 1, 0, 0, 4);
    }

    /** Irány fokban: 0 = észak, 90 = kelet (a Minecraft yaw-jából). */
    private static float heading(boolean editing) {
        LocalPlayer p = mc().player;
        if (p == null) {
            return editing ? 35f : 0f;
        }
        float h = (p.getYRot() + 180f) % 360f;
        return h < 0 ? h + 360f : h;
    }

    @Override
    public int width(boolean editing) {
        return mc().player == null && !editing ? 0 : length.i();
    }

    @Override
    public int height(boolean editing) {
        return degrees.on() ? 30 : 20;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        box(g, w, h);
        float head = heading(editing);
        float half = span.f() / 2f;
        float pxPerDeg = w / span.f();
        boolean shadow = shadow(!background.on());
        int main = textColor(0f);
        int dim = Draw.alpha(main, 0.55f);
        int barH = 20;
        int start = (int) Math.floor((head - half) / 15f) * 15;
        for (int deg = start; deg <= head + half; deg += 15) {
            float x = (deg - head + half) * pxPerDeg;
            if (x < 2 || x > w - 2) {
                continue;
            }
            int d = ((deg % 360) + 360) % 360;
            if (d % 45 == 0) {
                String label = MAIN[d / 45];
                HudFont.drawCentered(g, label, x, 5, d == 0 && redNorth.on() ? 0xFFF87171 : main, shadow);
            } else if (ticks.on()) {
                int xi = Math.round(x);
                g.fill(xi, barH - 7, xi + 1, barH - 3, dim);
            }
        }
        // A középső jelölő
        int cx = w / 2;
        g.fill(cx - 1, barH - 2, cx + 1, barH, main);
        g.fill(cx, 1, cx + 1, 3, main);
        if (degrees.on()) {
            HudFont.drawCentered(g, Math.round(head) % 360 + "°", cx, barH, Draw.alpha(main, 0.85f), shadow);
        }
    }
}
