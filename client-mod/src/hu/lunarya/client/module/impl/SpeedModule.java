package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.TextHudModule;
import java.util.Locale;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.item.Items;

/** Vízszintes sebesség (az utolsó fél másodperc átlaga). */
public final class SpeedModule extends TextHudModule {
    private final double[] samples = new double[10];
    private int next;

    public final Setting.Choice unit = add(new Setting.Choice("unit", "Mértékegység", 0, "m/s", "km/h"));

    public SpeedModule() {
        super("speed", "Sebesség", "Milyen gyorsan haladsz (blokk/mp).", Items.FEATHER, false, 1, 0, 0, 38);
    }

    @Override
    public void tick() {
        LocalPlayer p = mc().player;
        if (p == null) {
            return;
        }
        double dx = p.getX() - p.xo;
        double dz = p.getZ() - p.zo;
        samples[next] = Math.sqrt(dx * dx + dz * dz) * 20.0;
        next = (next + 1) % samples.length;
    }

    @Override
    protected String label() {
        return "Sebesség";
    }

    @Override
    protected String value(boolean editing) {
        double sum = 0;
        for (double s : samples) {
            sum += s;
        }
        double v = sum / samples.length;
        if (mc().player == null && editing) {
            v = 5.6;
        }
        return unit.index() == 1
                ? String.format(Locale.ROOT, "%.1f km/h", v * 3.6)
                : String.format(Locale.ROOT, "%.2f m/s", v);
    }

    @Override
    protected String template() {
        return unit.index() == 1 ? "00.0 km/h" : "0.00 m/s";
    }
}
