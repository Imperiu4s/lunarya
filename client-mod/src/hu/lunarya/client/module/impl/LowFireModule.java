package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.Setting;
import net.minecraft.world.item.Items;

/** Égéskor a tűz a képernyő alján marad, nem takarja el a látványt. */
public final class LowFireModule extends Module {
    private static LowFireModule instance;

    public final Setting.Num height = add(new Setting.Num("height", "Lejjebb tolás", 0.2, 0.05, 0.3, 0.05, "%"));

    public LowFireModule() {
        super("low_fire", "Alacsony tűz", "Égéskor a tűz lejjebb kerül, nem takarja a képet.", Category.VISUAL,
                Items.BLAZE_POWDER, true);
        instance = this;
    }

    /** A képernyő-effekt mixin hívja: ennyivel kerül lejjebb a tűz (0 = nincs változás). */
    public static float offset() {
        LowFireModule m = instance;
        return m != null && m.isEnabled() ? m.height.f() : 0f;
    }
}
