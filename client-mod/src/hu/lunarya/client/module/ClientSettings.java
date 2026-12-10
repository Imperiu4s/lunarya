package hu.lunarya.client.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import hu.lunarya.client.DiscordPresence;
import hu.lunarya.client.PerformanceMode;
import hu.lunarya.client.gui.Theme;
import hu.lunarya.client.gui.ui.HudFont;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * A kliens általános beállításai (a modulmenü fogaskerék-gombja mögött): megjelenés,
 * HUD, teljesítmény, Discord. A modulokkal együtt a lunarya-modules.json-ba mentődik.
 */
public final class ClientSettings {
    private static final ClientSettings INSTANCE = new ClientSettings();
    private static final int[] BG_FPS = {0, 5, 10, 15, 30, 60};

    /** Egy csoport a beállítások oldalon. */
    public record Section(String title, List<Setting<?>> items) {}

    private final List<Section> sections = new ArrayList<>();
    private final List<Setting<?>> all = new ArrayList<>();
    private List<Setting<?>> current;

    // Megjelenés
    public final Setting.Choice accent;
    public final Setting.Num hue;
    public final Setting.Bool blur;
    public final Setting.Num menuScale;
    public final Setting.Bool animations;
    public final Setting.Bool clickSound;
    // HUD
    public final Setting.Choice hudFont;
    public final Setting.Bool snapGuides;
    public final Setting.Bool editorGrid;
    public final Setting.Bool hideF3;
    public final Setting.Bool hideChat;
    public final Setting.Bool hideScreens;
    public final Setting.Bool toggleToast;
    // Teljesítmény
    public final Setting.Bool perfMode;
    public final Setting.Choice bgFps;
    // Discord
    public final Setting.Bool discord;
    public final Setting.Bool discordServer;
    // Modulok
    public final Setting.Choice sort;
    /** Lefutott-e már az első indítási varázsló (a menüben nem látszik). */
    public final Setting.Bool setupDone;

    private ClientSettings() {
        section("Megjelenés");
        accent = add(new Setting.Choice("accent", "Kliens színe", 0, Theme.NAMES));
        hue = add(new Setting.Num("hue", "Egyéni árnyalat", 260, 0, 360, 1, "°"));
        hue.showIf(() -> accent.index() == Theme.CUSTOM);
        blur = add(new Setting.Bool("blur", "Háttér elmosása a menükben", true));
        menuScale = add(new Setting.Num("menuscale", "Menü mérete", 1.0, 0.8, 1.2, 0.05, "%"));
        animations = add(new Setting.Bool("animations", "Animációk", true));
        clickSound = add(new Setting.Bool("clicksound", "Kattintási hang", true));

        section("HUD");
        hudFont = add(new Setting.Choice("hudfont", "HUD betűtípus", 0, "Modern", "Minecraft"));
        snapGuides = add(new Setting.Bool("snap", "Igazító vonalak a szerkesztőben", true));
        editorGrid = add(new Setting.Bool("grid", "Rács a szerkesztőben", false));
        toggleToast = add(new Setting.Bool("toast", "Modulváltás jelzése", true));
        hideF3 = add(new Setting.Bool("hidef3", "Elrejtés az F3 alatt", true));
        hideChat = add(new Setting.Bool("hidechat", "Elrejtés csevegés közben", false));
        hideScreens = add(new Setting.Bool("hidescreens", "Elrejtés nyitott menüben", false));
        add(new Setting.Action("resethud", "HUD-elemek alaphelyzetbe", "reset", "Alaphelyzet", true,
                () -> ModuleManager.get().resetHudPositions()));

        section("Teljesítmény");
        perfMode = add(new Setting.Bool("perfmode", "Teljesítmény mód", false));
        bgFps = add(new Setting.Choice("bgfps", "FPS-korlát a háttérben", 3, "Nincs", "5 FPS", "10 FPS", "15 FPS",
                "30 FPS", "60 FPS"));

        section("Discord");
        discord = add(new Setting.Bool("discord", "Discord-állapot", true));
        discordServer = add(new Setting.Bool("discordserver", "Szerver címének mutatása", true));
        discordServer.showIf(discord::on);

        section("Modulok");
        sort = add(new Setting.Choice("sort", "Modulok sorrendje", 0, "Ajánlott", "Betűrend"));
        add(new Setting.Action("setup", "Első indítási varázsló", "sliders", "Megnyitás", false,
                () -> hu.lunarya.client.gui.SetupScreen.open()));
        add(new Setting.Action("resetall", "Minden modul beállítása alapértékre", "reset", "Visszaállítás", true,
                () -> ModuleManager.get().resetAllModules()));

        setupDone = new Setting.Bool("setup_done", "Varázsló kész", false);
        all.add(setupDone);

        accent.whenChanged(this::applyTheme);
        hue.whenChanged(this::applyTheme);
        hudFont.whenChanged(() -> HudFont.useVanillaFont(hudFont.index() == 1));
        perfMode.whenChanged(() -> PerformanceMode.set(perfMode.on()));
        discord.whenChanged(() -> DiscordPresence.setEnabled(discord.on()));
    }

    public static ClientSettings get() {
        return INSTANCE;
    }

    private void section(String title) {
        current = new ArrayList<>();
        sections.add(new Section(title, Collections.unmodifiableList(current)));
    }

    private <S extends Setting<?>> S add(S s) {
        current.add(s);
        all.add(s);
        return s;
    }

    public List<Section> sections() {
        return sections;
    }

    /** A háttérben (nem fókuszált ablaknál) megengedett FPS; 0: nincs korlát. */
    public int backgroundFps() {
        return BG_FPS[Math.max(0, Math.min(BG_FPS.length - 1, bgFps.index()))];
    }

    private void applyTheme() {
        Theme.set(accent.index(), hue.f());
    }

    /** Betöltés után: a beállítások érvényesítése. */
    void apply() {
        applyTheme();
        HudFont.useVanillaFont(hudFont.index() == 1);
        DiscordPresence.setEnabled(discord.on());
    }

    JsonObject save() {
        JsonObject o = new JsonObject();
        for (Setting<?> s : all) {
            JsonElement v = s.save();
            if (v != null) {
                o.add(s.id, v);
            }
        }
        JsonObject backup = PerformanceMode.backup();
        if (backup != null) {
            o.add("perfbackup", backup);
        }
        return o;
    }

    void load(JsonObject o) {
        for (Setting<?> s : all) {
            JsonElement v = o.get(s.id);
            if (v != null) {
                s.load(v);
            }
        }
        JsonElement b = o.get("perfbackup");
        PerformanceMode.restoreBackup(b != null && b.isJsonObject() ? b.getAsJsonObject() : null);
    }
}
