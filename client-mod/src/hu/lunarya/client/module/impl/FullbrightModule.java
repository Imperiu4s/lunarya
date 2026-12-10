package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import net.minecraft.world.item.Items;

/** Teljes fényerő: sötétben is minden látszik (mint az éjjellátás, csak a kliensen). */
public final class FullbrightModule extends Module {
    private static FullbrightModule instance;

    public FullbrightModule() {
        super("fullbright", "Teljes fényerő", "Barlangban és éjszaka is minden jól látszik.", Category.VISUAL,
                Items.TORCH, false);
        instance = this;
    }

    public static boolean active() {
        return instance != null && instance.isEnabled();
    }
}
