package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.TextHudModule;
import net.minecraft.util.Util;
import net.minecraft.world.item.Items;

/** Mióta vagy a mostani világban vagy szerveren. */
public final class PlayTimeModule extends TextHudModule {
    private static long joinedAt;

    public final Setting.Bool seconds = add(new Setting.Bool("seconds", "Másodpercek", false));

    public PlayTimeModule() {
        super("playtime", "Játékidő", "Mennyi ideje vagy a mostani világban vagy szerveren.", Items.RECOVERY_COMPASS,
                false, 2, 4, 2, 61);
    }

    /** A modultól függetlenül követjük (a LunaryaClient tickje hívja). */
    public static void track(boolean inWorld) {
        if (!inWorld) {
            joinedAt = 0;
        } else if (joinedAt == 0) {
            joinedAt = Util.getMillis();
        }
    }

    @Override
    protected String label() {
        return "Játékidő";
    }

    @Override
    protected String value(boolean editing) {
        long ms = joinedAt == 0 ? (editing ? 4_980_000L : -1) : Util.getMillis() - joinedAt;
        if (ms < 0) {
            return null;
        }
        long s = ms / 1000;
        long h = s / 3600;
        long m = (s / 60) % 60;
        if (seconds.on()) {
            return h > 0 ? String.format("%d:%02d:%02d", h, m, s % 60) : String.format("%d:%02d", m, s % 60);
        }
        return h > 0 ? h + " ó " + m + " p" : m + " p";
    }

    @Override
    protected String template() {
        return seconds.on() ? "0:00:00" : "0 ó 00 p";
    }
}
