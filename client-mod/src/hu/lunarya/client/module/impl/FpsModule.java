package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.TextHudModule;
import net.minecraft.world.item.Items;

public final class FpsModule extends TextHudModule {
    public FpsModule() {
        super("fps", "FPS", "Képkocka per másodperc.", Items.REDSTONE, true, 0, 4, 0, 4);
    }

    @Override
    protected String label() {
        return "FPS";
    }

    @Override
    protected String value(boolean editing) {
        return String.valueOf(mc().getFps());
    }

    @Override
    protected String template() {
        return "000";
    }
}
