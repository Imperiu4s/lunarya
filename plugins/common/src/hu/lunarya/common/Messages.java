package hu.lunarya.common;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;

/** A kirúgási üzenetek (közös a két pluginban). */
public final class Messages {
    private Messages() {}

    private static Component frame(String title, String body, String site) {
        return Component.text()
                .append(Component.text("LUNARYA", NamedTextColor.LIGHT_PURPLE, TextDecoration.BOLD))
                .append(Component.newline()).append(Component.newline())
                .append(Component.text(title, NamedTextColor.RED))
                .append(Component.newline())
                .append(Component.text(body, NamedTextColor.GRAY))
                .append(Component.newline()).append(Component.newline())
                .append(Component.text(site, NamedTextColor.AQUA))
                .build();
    }

    public static Component clientRequired(String site) {
        return frame("Csak a Lunarya klienssel lehet csatlakozni.",
                "Regisztrálj a Központban, töltsd le a Lunarya launchert,\nés lépj be a fiókoddal.", site);
    }

    public static Component notVerified(String error, String site) {
        return frame("Nem sikerült igazolni a belépésedet.",
                (error == null || error.isBlank() ? "" : error + "\n") + "Indítsd újra a játékot a Lunarya launcherből, és próbáld újra.", site);
    }

    public static Component banned(String reason, String site) {
        return frame("Ki vagy tiltva a szerverről.",
                (reason == null || reason.isBlank() ? "" : "Indok: " + reason + "\n") + "Ha szerinted tévedés, nyiss ticketet a Központban.", site);
    }

    public static Component centerDown(String site) {
        return frame("A Lunarya Központ most nem érhető el.", "Próbáld újra pár perc múlva.", site);
    }
}
