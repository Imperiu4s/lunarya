package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.TextHudModule;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import net.minecraft.world.item.Items;

public final class ClockModule extends TextHudModule {
    private static final DateTimeFormatter HM = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter HMS = DateTimeFormatter.ofPattern("HH:mm:ss");

    public final Setting.Bool seconds = add(new Setting.Bool("seconds", "Másodpercek", false));

    public ClockModule() {
        super("clock", "Óra", "A pontos idő a gépeden.", Items.CLOCK, false, 2, 4, 2, 4);
    }

    @Override
    protected String label() {
        return "Idő";
    }

    @Override
    protected String value(boolean editing) {
        return LocalTime.now().format(seconds.on() ? HMS : HM);
    }

    @Override
    protected String template() {
        return seconds.on() ? "00:00:00" : "00:00";
    }
}
