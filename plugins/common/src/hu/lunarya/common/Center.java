package hu.lunarya.common;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A Lunarya Központ szerveroldali API-ja (közös a Velocity- és a Paper-pluginban).
 *
 * <p>Csatlakozás-igazolás: a Lunarya kliens csatlakozás előtt kér egy egyszer használatos
 * azonosítót (nonce) a Központtól a launcherben belépett fiókjával, és a kézfogás (handshake)
 * címmezőjébe írja: {@code host\0LUNARYA\0<nonce>}. A szerver ezt a Központnál ellenőrzi.
 * Más kliens vagy nem regisztrált fiók így nem tud fellépni.</p>
 */
public final class Center {
    public static final String MARKER = "\0LUNARYA\0";
    private static final Pattern NONCE = Pattern.compile("[A-Za-z0-9_-]{16,64}");
    private static final Pattern USERNAME = Pattern.compile("[A-Za-z0-9_]{3,16}");

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private final String base;
    private final String key;
    private final String serverName;

    public Center(String url, String key, String serverName) {
        this.base = url.replaceAll("/+$", "");
        this.key = key == null ? "" : key.trim();
        this.serverName = serverName == null || serverName.isBlank() ? "minecraft" : serverName.trim();
    }

    public boolean configured() {
        return !key.isEmpty() && base.startsWith("http");
    }

    /** A kézfogás címmezőjéből kiveszi a kliens által küldött azonosítót, ha van. */
    public static String extractNonce(String rawHost) {
        if (rawHost == null) return null;
        int i = rawHost.indexOf(MARKER);
        if (i < 0) return null;
        Matcher m = NONCE.matcher(rawHost.substring(i + MARKER.length()));
        return m.lookingAt() ? m.group() : null;
    }

    /** A csatlakozás ellenőrzésének eredménye. */
    public record Join(boolean ok, boolean banned, String error, UUID uuid, String username, String rank, String role) {}

    public CompletableFuture<Join> hasJoined(String username, String nonce) {
        if (!USERNAME.matcher(username).matches()) {
            return CompletableFuture.completedFuture(new Join(false, false, "Érvénytelen játékosnév.", null, null, null, null));
        }
        String q = "/api/server/has-joined?username=" + enc(username) + "&nonce=" + enc(nonce);
        return http.sendAsync(request(q).GET().build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
                .thenApply(res -> {
                    JsonObject o = parse(res.body());
                    if (res.statusCode() == 200 && bool(o, "ok")) {
                        return new Join(true, false, null, UUID.fromString(str(o, "uuid")), str(o, "username"), str(o, "rank"), str(o, "role"));
                    }
                    if (res.statusCode() == 401) {
                        throw new IllegalStateException("A Központ elutasította a szerverkulcsot (server-key).");
                    }
                    if (res.statusCode() >= 500) {
                        throw new IllegalStateException("A Központ hibát adott: HTTP " + res.statusCode());
                    }
                    return new Join(false, bool(o, "banned"), str(o, "error"), null, null, null, null);
                });
    }

    /** Egy kiosztandó parancs (vásárlás). */
    public record Delivery(long id, String username, String command, boolean requireOnline) {}

    public List<Delivery> deliveries(Collection<String> online) throws Exception {
        String names = String.join(",", online.stream().map(s -> s.toLowerCase(Locale.ROOT)).toList());
        HttpResponse<String> res = http.send(request("/api/server/deliveries?online=" + enc(names)).GET().build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (res.statusCode() != 200) throw new IllegalStateException("HTTP " + res.statusCode() + ": " + res.body());
        List<Delivery> out = new ArrayList<>();
        JsonElement list = parse(res.body()).get("deliveries");
        if (list instanceof JsonArray arr) {
            for (JsonElement e : arr) {
                JsonObject d = e.getAsJsonObject();
                out.add(new Delivery(d.get("id").getAsLong(), str(d, "username"), str(d, "command"), bool(d, "requireOnline")));
            }
        }
        return out;
    }

    public void ack(Collection<Long> done, Collection<Long> failed) throws Exception {
        JsonObject body = new JsonObject();
        JsonArray d = new JsonArray();
        done.forEach(d::add);
        JsonArray f = new JsonArray();
        failed.forEach(f::add);
        body.add("done", d);
        body.add("failed", f);
        HttpResponse<String> res = http.send(request("/api/server/deliveries/ack")
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8)).build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (res.statusCode() != 200) throw new IllegalStateException("HTTP " + res.statusCode() + ": " + res.body());
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create(base + path))
                .timeout(Duration.ofSeconds(8))
                .header("X-Server-Key", key)
                .header("X-Server-Name", serverName)
                .header("User-Agent", "LunaryaPlugin/1.0");
    }

    private static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    private static JsonObject parse(String body) {
        try {
            JsonElement e = JsonParser.parseString(body);
            return e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
        } catch (RuntimeException ex) {
            return new JsonObject();
        }
    }

    private static String str(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() ? null : e.getAsString();
    }

    private static boolean bool(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e != null && e.isJsonPrimitive() && e.getAsBoolean();
    }
}
