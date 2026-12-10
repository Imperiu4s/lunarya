package hu.lunarya.client;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;

/**
 * Kapcsolat a Lunarya Központtal (kozpont.lunarya.hu).
 *
 * <p>Csatlakozás-igazolás: a Lunarya szerverre csatlakozás előtt a kliens egy egyszer használatos
 * azonosítót (nonce) köt a launcherben belépett fiókhoz a Központban, és a kézfogás címmezőjébe
 * írja ({@code host\0LUNARYA\0nonce}). A szerver (Velocity/Paper plugin) ezt a Központnál
 * ellenőrzi, így más kliens vagy nem regisztrált fiók nem tud fellépni.</p>
 *
 * <p>A launcher adja át: {@code -Dlunarya.center}, {@code -Dlunarya.authHosts} és a
 * {@code LUNARYA_SESSION} környezeti változóban a launcher-tokent (nem a parancssorban).</p>
 */
public final class Center {
    public static final String MARKER = "\0LUNARYA\0";
    public static final String URL = trim(System.getProperty("lunarya.center", "https://kozpont.lunarya.hu"));
    private static final String TOKEN = System.getenv("LUNARYA_SESSION");
    private static final List<String> AUTH_HOSTS = Arrays.stream(System.getProperty("lunarya.authHosts", "").split(","))
            .map(s -> s.trim().toLowerCase(Locale.ROOT))
            .filter(s -> !s.isEmpty())
            .toList();
    private static final char[] ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".toCharArray();
    private static final SecureRandom RANDOM = new SecureRandom();

    public static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private Center() {}

    private static String trim(String s) {
        return s.trim().replaceAll("/+$", "");
    }

    public static boolean loggedIn() {
        return TOKEN != null && !TOKEN.isBlank();
    }

    /** Lunarya-szerver-e a cím (a lunarya.toml szervere vagy a Központ domainje alatti cím). */
    public static boolean isLunaryaHost(String host) {
        if (host == null) return false;
        String h = host.trim().toLowerCase(Locale.ROOT);
        int colon = h.lastIndexOf(':');
        if (colon > 0 && h.indexOf(':') == colon) h = h.substring(0, colon);
        if (h.endsWith(".")) h = h.substring(0, h.length() - 1);
        for (String a : AUTH_HOSTS) {
            if (h.equals(a) || h.endsWith("." + a)) return true;
        }
        return false;
    }

    private static ServerData lastServer;
    private static String lastIp;
    private static boolean lastResult;

    /** Éppen Lunarya-szerveren játszunk-e (a skinek csak ott jönnek a Központból). Gyorsítótárazott. */
    public static boolean onLunaryaServer() {
        Minecraft mc = Minecraft.getInstance();
        ServerData server = mc.getCurrentServer();
        if (server == null || mc.hasSingleplayerServer()) return false;
        if (server != lastServer || !server.ip.equals(lastIp)) {
            lastServer = server;
            lastIp = server.ip;
            lastResult = isLunaryaHost(server.ip);
        }
        return lastResult;
    }

    /**
     * A kézfogás címmezője: Lunarya-szervernél hozzáfűzi az igazolt azonosítót. A csatlakozó
     * szálon fut (nem a renderszálon), így a rövid HTTP-kérés nem akasztja meg a játékot.
     */
    public static String handshakeHost(String host) {
        if (!isLunaryaHost(host) || host.contains(MARKER)) return host;
        CenterSkins.invalidate(); // újracsatlakozáskor friss skinek
        String nonce = nonce();
        if (!loggedIn()) {
            LunaryaClient.LOG.warn("Nincs Központ-belépés (a játékot a Lunarya launcherből indítsd) – a szerver nem fog beengedni.");
        } else {
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(URL + "/api/game/join"))
                        .timeout(Duration.ofSeconds(6))
                        .header("Authorization", "Bearer " + TOKEN)
                        .header("Content-Type", "application/json")
                        .header("User-Agent", "LunaryaClient/" + LunaryaClient.VERSION)
                        .POST(HttpRequest.BodyPublishers.ofString("{\"nonce\":\"" + nonce + "\"}", StandardCharsets.UTF_8))
                        .build();
                HttpResponse<String> res = HTTP.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (res.statusCode() == 200) {
                    LunaryaClient.LOG.info("Csatlakozás igazolva a Lunarya Központban ({}).", Thread.currentThread().getName());
                } else {
                    LunaryaClient.LOG.warn("A Központ nem igazolta a csatlakozást (HTTP {}): {}", res.statusCode(), res.body());
                }
            } catch (Exception e) {
                LunaryaClient.LOG.warn("A Lunarya Központ nem érhető el: {}", e.toString());
            }
        }
        // Hiba esetén is küldjük: így a szerver érthető okot ír ki ("nem sikerült igazolni").
        return host + MARKER + nonce;
    }

    private static String nonce() {
        char[] c = new char[32];
        for (int i = 0; i < c.length; i++) c[i] = ALPHABET[RANDOM.nextInt(ALPHABET.length)];
        return new String(c);
    }
}
