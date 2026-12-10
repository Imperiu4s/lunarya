package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.TextHudModule;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.item.Items;

/** Hányadik nap van a világban. */
public final class DayCounterModule extends TextHudModule {
    public DayCounterModule() {
        super("day_counter", "Napszámláló", "Hányadik nap van a világban.", Items.SUNFLOWER, false, 2, 4, 2, 80);
    }

    @Override
    protected String label() {
        return "Nap";
    }

    @Override
    protected String value(boolean editing) {
        ClientLevel level = mc().level;
        if (level == null) {
            return editing ? "12" : null;
        }
        return Long.toString(level.getDefaultClockTime() / 24000L + 1);
    }

    @Override
    protected String template() {
        return "000";
    }
}
