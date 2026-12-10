package hu.lunarya.client.module;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import hu.lunarya.client.Keybinds;
import hu.lunarya.client.LunaryaClient;
import hu.lunarya.client.gui.HudEditorScreen;
import hu.lunarya.client.gui.ModMenuScreen;
import hu.lunarya.client.gui.ToggleToast;
import hu.lunarya.client.DiscordPresence;
import hu.lunarya.client.module.impl.ArmorModule;
import hu.lunarya.client.module.impl.ClockModule;
import hu.lunarya.client.module.impl.CoordsModule;
import hu.lunarya.client.module.impl.CpsModule;
import hu.lunarya.client.module.impl.CrosshairModule;
import hu.lunarya.client.module.impl.EffectsModule;
import hu.lunarya.client.module.impl.FpsModule;
import hu.lunarya.client.module.impl.FullbrightModule;
import hu.lunarya.client.module.impl.KeystrokesModule;
import hu.lunarya.client.module.impl.MemoryModule;
import hu.lunarya.client.module.impl.NametagsModule;
import hu.lunarya.client.module.impl.NoHurtCamModule;
import hu.lunarya.client.module.impl.PingModule;
import hu.lunarya.client.module.impl.ServerModule;
import hu.lunarya.client.module.impl.SpeedModule;
import hu.lunarya.client.module.impl.ToggleSprintModule;
import hu.lunarya.client.module.impl.ZoomModule;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.gui.screens.Screen;

/** A modulok listája, beállításfájlja és a játékból érkező események szétosztása. */
public final class ModuleManager {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final int CONFIG_VERSION = 1;
    private static ModuleManager instance;
    private static boolean dirty;

    private final List<Module> modules = new ArrayList<>();
    private final List<HudModule> hud = new ArrayList<>();
    private final Set<Module> failed = new HashSet<>();
    private final Path file;
    private int saveTimer;

    private ModuleManager() {
        // A sorrend a modulmenüben is ez.
        add(new FpsModule());
        add(new CpsModule());
        add(new KeystrokesModule());
        add(new CoordsModule());
        add(new PingModule());
        add(new ArmorModule());
        add(new EffectsModule());
        add(new ClockModule());
        add(new ServerModule());
        add(new MemoryModule());
        add(new SpeedModule());
        add(new ToggleSprintModule());
        add(new ZoomModule());
        add(new FullbrightModule());
        add(new CrosshairModule());
        add(new NametagsModule());
        add(new NoHurtCamModule());
        file = FabricLoader.getInstance().getConfigDir().resolve("lunarya-modules.json");
        load();
        dirty = false;
    }

    public static ModuleManager get() {
        if (instance == null) {
            instance = new ModuleManager();
        }
        return instance;
    }

    /** Igaz, ha már betöltődött (a mixinek ne indítsák el túl korán). */
    public static boolean ready() {
        return instance != null;
    }

    public static void markDirty() {
        dirty = true;
    }

    private void add(Module m) {
        modules.add(m);
        if (m instanceof HudModule h) {
            hud.add(h);
        }
    }

    public List<Module> modules() {
        return modules;
    }

    public List<HudModule> hudModules() {
        return hud;
    }

    // ── Események ────────────────────────────────────────────────────

    public void tick() {
        Minecraft mc = Minecraft.getInstance();
        while (Keybinds.MENU.consumeClick()) {
            if (mc.gui.screen() == null) {
                mc.gui.setScreen(new ModMenuScreen(null));
            }
        }
        for (Module m : modules) {
            if (m.isEnabled() && !failed.contains(m)) {
                try {
                    m.tick();
                } catch (Throwable t) {
                    fail(m, t);
                }
            }
        }
        DiscordPresence.tick(mc, ClientSettings.get().discordServer.on());
        if (dirty && ++saveTimer >= 200) {
            save();
        }
    }

    /** Billentyű lenyomása játék közben: a hozzá rendelt modulok ki-be kapcsolása. */
    public void onKey(int key) {
        Minecraft mc = Minecraft.getInstance();
        if (mc.gui.screen() != null || mc.player == null || key < 0) {
            return;
        }
        for (Module m : modules) {
            if (m.keybind.code() == key) {
                m.toggle();
                if (ClientSettings.get().toggleToast.on()) {
                    ToggleToast.show(m);
                }
            }
        }
    }

    /** Minden HUD-elem vissza az alapértelmezett helyére. */
    public void resetHudPositions() {
        for (HudModule h : hud) {
            h.resetPosition();
        }
    }

    /** Minden modul minden beállítása (és a HUD-elemek helye) alapértékre; a be/ki állapot marad. */
    public void resetAllModules() {
        for (Module m : modules) {
            m.resetSettings();
        }
    }

    /** A HUD-elemek kirajzolása (a gyári HUD része, F1-re eltűnik). */
    public void renderHud(GuiGraphicsExtractor g) {
        Minecraft mc = Minecraft.getInstance();
        Screen screen = mc.gui.screen();
        if (screen instanceof HudEditorScreen) {
            return;
        }
        int sw = g.guiWidth();
        int sh = g.guiHeight();
        ToggleToast.render(g, sw);
        ClientSettings cs = ClientSettings.get();
        if (screen instanceof ChatScreen ? cs.hideChat.on() : screen != null && cs.hideScreens.on()) {
            return;
        }
        if (cs.hideF3.on()) {
            try {
                if (mc.getDebugOverlay().showDebugScreen()) {
                    return;
                }
            } catch (Throwable ignored) {
                // nincs F3-lekérdezés ebben a verzióban
            }
        }
        for (HudModule h : hud) {
            if (h.isEnabled() && !failed.contains(h)) {
                try {
                    h.render(g, sw, sh, false);
                } catch (Throwable t) {
                    fail(h, t);
                }
            }
        }
    }

    /** Egy hibás modul nem dönti be a játékot: erre a futásra kikapcsol. */
    private void fail(Module m, Throwable t) {
        failed.add(m);
        LunaryaClient.LOG.error("A(z) {} modul hibát jelzett, erre a futásra kikapcsolom", m.name, t);
    }

    // ── Mentés / betöltés ────────────────────────────────────────────

    private void load() {
        if (Files.isRegularFile(file)) {
            try {
                JsonElement root = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
                JsonObject client = root.getAsJsonObject().getAsJsonObject("client");
                if (client != null) {
                    ClientSettings.get().load(client);
                }
                JsonObject mods = root.getAsJsonObject().getAsJsonObject("modules");
                if (mods != null) {
                    for (Module m : modules) {
                        JsonElement e = mods.get(m.id);
                        if (e != null && e.isJsonObject()) {
                            m.load(e.getAsJsonObject());
                        }
                    }
                }
            } catch (Exception e) {
                LunaryaClient.LOG.warn("A modulbeállítások nem olvashatók, alapértékeket használok", e);
            }
        }
        try {
            ClientSettings.get().apply();
        } catch (Throwable t) {
            LunaryaClient.LOG.warn("A kliens beállításai nem alkalmazhatók", t);
        }
        for (Module m : modules) {
            try {
                m.afterLoad();
            } catch (Throwable t) {
                fail(m, t);
            }
        }
    }

    public void save() {
        saveTimer = 0;
        dirty = false;
        JsonObject root = new JsonObject();
        root.addProperty("version", CONFIG_VERSION);
        JsonObject mods = new JsonObject();
        for (Module m : modules) {
            mods.add(m.id, m.save());
        }
        root.add("modules", mods);
        root.add("client", ClientSettings.get().save());
        try {
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.writeString(tmp, GSON.toJson(root), StandardCharsets.UTF_8);
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            LunaryaClient.LOG.warn("A modulbeállítások mentése nem sikerült", e);
        }
    }

    public void saveIfDirty() {
        if (dirty) {
            save();
        }
    }
}
