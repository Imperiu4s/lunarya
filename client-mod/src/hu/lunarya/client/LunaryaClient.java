package hu.lunarya.client;

import com.mojang.blaze3d.platform.NativeImage;
import hu.lunarya.client.gui.SetupScreen;
import java.io.InputStream;
import java.lang.management.ManagementFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import net.fabricmc.api.ClientModInitializer;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.texture.MipmapStrategy;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.client.resources.metadata.texture.TextureMetadataSection;
import net.minecraft.server.packs.resources.IoSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * A Lunarya kliensmod belépési pontja és közös segédfüggvényei.
 *
 * <p>A szerver adatait a launcher adja át JVM-tulajdonságként
 * ({@code -Dlunarya.server=...}), így a lunarya.toml marad az egyetlen forrás.
 * Minden Minecraft-függő rész hibatűrő: ha egy jövőbeli verzióban valami
 * megváltozik, a kliens a gyári menüre vált vissza ahelyett, hogy összeomlana.
 * A modulok (FPS, CPS, billentyűk, zoom stb.) a {@code module} csomagban vannak,
 * a menüjük a Jobb Shift.
 */
public final class LunaryaClient implements ClientModInitializer {
    public static final Logger LOG = LoggerFactory.getLogger("Lunarya");

    public static final String SERVER_NAME = prop("lunarya.serverName", "Lunarya");
    public static final String SERVER_ADDRESS = prop("lunarya.server", "node.solaryn.hu");
    public static final String VERSION = prop("lunarya.version", "1.1.0");
    /** A kliens készítői (főmenü, modulmenü, mod-adatok). */
    public static final String[] AUTHORS = {"Imperiu4s", "Noemi"};

    /** A betöltőképernyő háttere (a launcher éjkék-lila színe). */
    public static final int LOADING_BACKGROUND = 0xFF140E30;

    /** A Lunarya főmenü mindig aktív; csak hiba esetén vált (erre a futásra) a gyárira. */
    private static volatile boolean customTitle = true;
    private static boolean announcedReady;

    @Override
    public void onInitializeClient() {
        LOG.info("Lunarya Kliens {} betöltve – szerver: {}", VERSION, SERVER_ADDRESS);
        // A szerver állapota már a betöltőképernyő alatt megérkezik, a főmenü azonnal mutatja.
        ServerStatus.refreshIfStale();
        NetWarmup.start();
    }

    /**
     * Indítás után egyszer, amikor eltűnt a betöltőképernyő: a naplóba írja, hogy kész a
     * játék. A launcher erre a sorra vár, és csak ekkor teszi le magát a tálcára.
     */
    public static void announceReady() {
        if (announcedReady) {
            return;
        }
        Minecraft mc = Minecraft.getInstance();
        if (mc.gui == null || mc.gui.overlay() != null || (mc.gui.screen() == null && mc.level == null)) {
            return;
        }
        announcedReady = true;
        double s = ManagementFactory.getRuntimeMXBean().getUptime() / 1000.0;
        LOG.info("LUNARYA_READY – a játék {} mp alatt betöltött", String.format(Locale.ROOT, "%.1f", s));
    }

    private static String prop(String key, String fallback) {
        String v = System.getProperty(key);
        return v == null || v.isBlank() ? fallback : v.trim();
    }

    /** A gyári főmenü helyére a Lunarya főmenüt teszi (a mixin hívja). */
    public static Screen replaceTitle(Screen screen) {
        if (screen == null || screen.getClass() != TitleScreen.class) {
            return screen;
        }
        Screen out = screen;
        if (customTitle) {
            try {
                out = new LunaryaTitleScreen();
            } catch (Throwable t) {
                disableCustomTitle(t);
            }
        }
        // első indításkor a beállító varázsló jön a főmenü elé
        try {
            return SetupScreen.wrapFirstRun(out);
        } catch (Throwable t) {
            LOG.error("Az első indítási varázsló nem nyitható meg", t);
            return out;
        }
    }

    /** Hiba esetén végleg (erre a futásra) visszaállunk a gyári főmenüre. */
    public static void disableCustomTitle(Throwable t) {
        if (!customTitle) {
            return;
        }
        customTitle = false;
        LOG.error("A Lunarya főmenü hibát jelzett, a gyári menüre váltok", t);
        try {
            Minecraft mc = Minecraft.getInstance();
            mc.execute(() -> mc.gui.setScreen(new TitleScreen()));
        } catch (Throwable ignored) {
            // nincs mit tenni
        }
    }

    public static String gameVersion() {
        try {
            return SharedConstants.getCurrentVersion().name();
        } catch (Throwable t) {
            return "";
        }
    }

    public static String windowTitle() {
        String v = gameVersion();
        return v.isEmpty() ? "Lunarya Kliens" : "Lunarya Kliens · Minecraft " + v;
    }

    /** A betöltőképernyő LUNARYA felirata a mod saját fájljából; null, ha nem sikerül. */
    public static TextureContents loadingLogo() {
        try (InputStream in = LunaryaClient.class.getResourceAsStream("/assets/lunarya/textures/gui/loading_logo.png")) {
            if (in == null) {
                return null;
            }
            return new TextureContents(NativeImage.read(in),
                    new TextureMetadataSection(true, true, MipmapStrategy.MEAN, 0f));
        } catch (Throwable t) {
            LOG.warn("A betöltőképernyő logója nem tölthető be", t);
            return null;
        }
    }

    /** Az ablak ikonjai a mod saját fájljaiból; null, ha valami hiányzik. */
    public static List<IoSupplier<InputStream>> icons() {
        List<IoSupplier<InputStream>> list = new ArrayList<>();
        for (int size : new int[] {256, 128, 48, 32, 16}) {
            String path = "/assets/lunarya/icons/icon_" + size + "x" + size + ".png";
            if (LunaryaClient.class.getResource(path) == null) {
                return null;
            }
            list.add(() -> LunaryaClient.class.getResourceAsStream(path));
        }
        return list;
    }
}
