package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.TextHudModule;
import java.util.Locale;
import net.minecraft.world.item.Items;

public final class MemoryModule extends TextHudModule {
    public final Setting.Bool detailed = add(new Setting.Bool("detailed", "Részletes (GB)", true));

    public MemoryModule() {
        super("memory", "Memória", "A játék memóriahasználata.", Items.COMPARATOR, false, 2, 4, 2, 42);
    }

    @Override
    protected String label() {
        return "RAM";
    }

    @Override
    protected String value(boolean editing) {
        Runtime rt = Runtime.getRuntime();
        long max = rt.maxMemory();
        long used = rt.totalMemory() - rt.freeMemory();
        int pct = (int) (used * 100 / Math.max(1, max));
        if (!detailed.on()) {
            return pct + "%";
        }
        double gb = 1024.0 * 1024.0 * 1024.0;
        return String.format(Locale.ROOT, "%d%% (%.1f / %.1f GB)", pct, used / gb, max / gb);
    }

    @Override
    protected String template() {
        return detailed.on() ? "00% (0.0 / 0.0 GB)" : "00%";
    }
}
