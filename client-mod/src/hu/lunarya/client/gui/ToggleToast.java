package hu.lunarya.client.gui;

import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.ModuleManager;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.util.Util;

/** Rövid jelzés a képernyő tetején, ha egy modult gyorsbillentyűvel kapcsoltak ki vagy be. */
public final class ToggleToast {
    private static final long SHOW_MS = 1600;
    private static String name;
    private static boolean on;
    private static long at;

    private ToggleToast() {}

    public static void show(Module m) {
        name = m.name;
        on = m.isEnabled();
        at = Util.getMillis();
    }

    public static void render(GuiGraphicsExtractor g, int sw) {
        if (name == null) {
            return;
        }
        long t = Util.getMillis() - at;
        if (t > SHOW_MS) {
            name = null;
            return;
        }
        float a = t < 140 ? t / 140f : t > SHOW_MS - 350 ? (SHOW_MS - t) / 350f : 1f;
        a = Math.max(0f, Math.min(1f, a));
        String state = on ? "bekapcsolva" : "kikapcsolva";
        float nw = HudFont.widthF(name);
        float stw = HudFont.widthF(state);
        int w = Math.round(9 + 6 + 5 + nw + 4 + stw + 9);
        int h = 17;
        int x = (sw - w) / 2;
        // a képernyő tetején, de a fent középen álló HUD-elemek (pl. sebesség) alatt
        int top = 8;
        for (HudModule hm : ModuleManager.get().hudModules()) {
            if (hm.isEnabled() && hm.lastW > 0 && hm.lastY < 48 && hm.lastX < x + w && hm.lastX + hm.lastW > x) {
                top = Math.max(top, hm.lastY + hm.lastH + 5);
            }
        }
        int y = top - Math.round((1f - a) * 5f);
        Draw.round(g, x, y, w, h, 6, Draw.alpha(Theme.t(0xEB2A2166), a));
        Draw.outline(g, x, y, w, h, 6, Draw.alpha(Theme.t(0x668F87F1), a));
        Draw.dot(g, x + 9, y + 6, 5, Draw.alpha(on ? Draw.OK : Draw.ERR, a));
        float tx = x + 9 + 6 + 5;
        HudFont.draw(g, name, tx, y + 4.5f, Draw.alpha(0xFFF3F1FF, a), false);
        HudFont.draw(g, state, tx + nw + 4, y + 4.5f, Draw.alpha(on ? Theme.t(0xFFC9C4FF) : 0xFFB8B2E6, a), false);
    }
}
