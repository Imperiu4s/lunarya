package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.Draw;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.Setting;
import net.minecraft.world.item.Items;

/** A nézett blokk körvonala: saját szín, áttetszőség és vastagság (vagy szivárvány). */
public final class BlockHighlightModule extends Module {
    private static final String[] NAMES = {"Lunarya lila", "Fehér", "Fekete", "Égkék", "Rózsa", "Menta", "Arany",
            "Piros", "Szivárvány", "Egyéni"};
    private static final int[] RGB = {0x8F87F1, 0xFFFFFF, 0x000000, 0x7DD3FC, 0xF9A8D4, 0x86EFAC, 0xFCD34D, 0xF87171};
    private static final int RAINBOW = 8;
    private static final int CUSTOM = 9;
    private static BlockHighlightModule instance;

    public final Setting.Choice color = add(new Setting.Choice("color", "Szín", 0, NAMES));
    public final Setting.Num hue = add(new Setting.Num("hue", "Árnyalat", 260, 0, 360, 5, "°"));
    public final Setting.Num opacity = add(new Setting.Num("opacity", "Átlátszatlanság", 0.8, 0.1, 1.0, 0.05, "%"));
    public final Setting.Num thickness = add(new Setting.Num("thickness", "Vastagság", 1.5, 0.5, 4.0, 0.25, "×"));

    public BlockHighlightModule() {
        super("block_highlight", "Blokk-kiemelés", "A nézett blokk körvonalának színe és vastagsága.",
                Category.VISUAL, Items.GLOWSTONE_DUST, false);
        hue.showIf(() -> color.index() == CUSTOM);
        instance = this;
    }

    private int argb() {
        int rgb;
        int i = color.index();
        if (i == RAINBOW) {
            rgb = Draw.chroma(0f) & 0xFFFFFF;
        } else if (i == CUSTOM) {
            rgb = Draw.hsv(hue.f() / 360f, 0.6f, 1f) & 0xFFFFFF;
        } else {
            rgb = RGB[Math.min(i, RGB.length - 1)];
        }
        int a = Math.round(Math.max(0f, Math.min(1f, opacity.f())) * 255f);
        return (a << 24) | rgb;
    }

    /** A LevelRenderer mixin hívja: a körvonal színe. */
    public static int color(int vanilla) {
        BlockHighlightModule m = instance;
        return m != null && m.isEnabled() ? m.argb() : vanilla;
    }

    /** A körvonal vastagsága. */
    public static float width(float vanilla) {
        BlockHighlightModule m = instance;
        return m != null && m.isEnabled() ? vanilla * m.thickness.f() : vanilla;
    }
}
