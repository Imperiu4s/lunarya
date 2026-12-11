package hu.lunarya.client;

import java.io.InputStream;
import java.lang.management.ManagementFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import net.fabricmc.api.ClientModInitializer;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.server.packs.resources.IoSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * A Lunarya Központ-mod belépési pontja.
 *
 * <p>A kliens felülete (főmenü, beállítások, Jobb Shift menü, betöltőképernyő)
 * a OneClient-alapú Lunarya modokból jön. Ez a mod csak azt adja hozzá, ami
 * a Lunaryához kötődik: a Központ-belépést a szerverre ({@link Center}), a
 * Központban beállított skineket ({@link CenterSkins}), a Discord-állapotot,
 * az ablakikont és a launchernek szóló „kész” jelzést.
 *
 * <p>A szerver adatait a launcher adja át JVM-tulajdonságként
 * ({@code -Dlunarya.server=...}), így a lunarya.toml marad az egyetlen forrás.
 */
public final class LunaryaClient implements ClientModInitializer {
    public static final Logger LOG = LoggerFactory.getLogger("Lunarya");

    public static final String SERVER_NAME = prop("lunarya.serverName", "Lunarya");
    public static final String SERVER_ADDRESS = prop("lunarya.server", "node.solaryn.hu");
    public static final String VERSION = prop("lunarya.version", "2.1.0");
    /** A kliens készítői. */
    public static final String[] AUTHORS = {"Imperiu4s", "Noemi"};

    private static boolean announcedReady;

    @Override
    public void onInitializeClient() {
        LOG.info("Lunarya Kliens {} betöltve – szerver: {}", VERSION, SERVER_ADDRESS);
        NetWarmup.start();
        DiscordPresence.setEnabled(!"false".equals(System.getProperty("lunarya.discord")));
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

    public static String gameVersion() {
        try {
            return SharedConstants.getCurrentVersion().name();
        } catch (Throwable t) {
            return "";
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
