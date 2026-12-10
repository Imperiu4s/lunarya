package hu.lunarya.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;

/**
 * A Központban beállított skinek és köpenyek. A Lunarya szerveren minden játékos a
 * Központban feltöltött skinjével és felvett köpenyével látszik (a fiókok nem Microsoft-fiókok,
 * ezért a Mojang skinrendszere itt nem működik).
 *
 * <p>A lekérdezés csoportosítva, háttérszálon megy; a képek a renderszálon kerülnek a
 * textúrakezelőbe. A {@link #patch} képkockánként sokszor hívódik, ezért csak egy
 * HashMap-keresés.</p>
 */
public final class CenterSkins {
    private static final long REFRESH_MS = 5 * 60_000;
    private static final long RETRY_MS = 60_000;

    private record Entry(ClientAsset.Texture skin, ClientAsset.Texture cape, PlayerModelType model, long at) {}

    /** Az utolsó felülírt skin játékosonként: ugyanarra a bemenetre ugyanazt adjuk vissza (nincs foglalás). */
    private record Patched(Entry entry, PlayerSkin original, PlayerSkin result) {}

    private static final Map<String, Entry> CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Patched> PATCHED = new ConcurrentHashMap<>();
    private static final Set<String> QUEUED = ConcurrentHashMap.newKeySet();
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "Lunarya-skinek");
        t.setDaemon(true);
        return t;
    });
    private static volatile boolean scheduled;
    private static int counter;

    private CenterSkins() {}

    /** A szerver (vagy a vanilla) skinjét felülírja a Központ skinjével/köpenyével, ha van. */
    public static PlayerSkin patch(String name, PlayerSkin original) {
        if (name == null || original == null || !Center.onLunaryaServer()) return original;
        String key = name.toLowerCase(Locale.ROOT);
        Entry e = CACHE.get(key);
        if (e == null || System.currentTimeMillis() - e.at() > REFRESH_MS) request(key);
        if (e == null || (e.skin() == null && e.cape() == null)) return original;
        Patched last = PATCHED.get(key);
        if (last != null && last.entry() == e && last.original() == original) return last.result();
        PlayerSkin result = new PlayerSkin(
                e.skin() != null ? e.skin() : original.body(),
                e.cape() != null ? e.cape() : original.cape(),
                e.cape() != null ? e.cape() : original.elytra(),
                e.skin() != null ? e.model() : original.model(),
                false);
        PATCHED.put(key, new Patched(e, original, result));
        return result;
    }

    /** Kilépéskor / újracsatlakozáskor a gyorsítótár frissül (pl. új skin feltöltése után). */
    public static void invalidate() {
        CACHE.replaceAll((k, v) -> new Entry(v.skin(), v.cape(), v.model(), 0));
    }

    private static void request(String key) {
        if (!QUEUED.add(key) || scheduled) return;
        scheduled = true;
        WORKER.execute(CenterSkins::fetch);
    }

    private static void fetch() {
        try {
            Thread.sleep(300); // a csatlakozáskor egyszerre érkező neveket egy kérésbe gyűjtjük
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        scheduled = false;
        List<String> names = new ArrayList<>(QUEUED);
        names.forEach(QUEUED::remove);
        for (int i = 0; i < names.size(); i += 100) {
            List<String> batch = names.subList(i, Math.min(names.size(), i + 100));
            Set<String> missing = new HashSet<>(batch);
            try {
                String q = URLEncoder.encode(String.join(",", batch), StandardCharsets.UTF_8);
                HttpResponse<String> res = Center.HTTP.send(
                        HttpRequest.newBuilder(URI.create(Center.URL + "/api/profiles?names=" + q))
                                .timeout(Duration.ofSeconds(8)).GET().build(),
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (res.statusCode() != 200) throw new IllegalStateException("HTTP " + res.statusCode());
                JsonElement list = JsonParser.parseString(res.body()).getAsJsonObject().get("profiles");
                if (list instanceof JsonArray arr) {
                    for (JsonElement el : arr) {
                        JsonObject p = el.getAsJsonObject();
                        String key = p.get("username").getAsString().toLowerCase(Locale.ROOT);
                        missing.remove(key);
                        load(key, p);
                    }
                }
                long now = System.currentTimeMillis();
                for (String m : missing) CACHE.put(m, new Entry(null, null, PlayerModelType.WIDE, now));
            } catch (Exception ex) {
                LunaryaClient.LOG.debug("Skinek lekérése sikertelen: {}", ex.toString());
                long retry = System.currentTimeMillis() - REFRESH_MS + RETRY_MS;
                for (String m : batch) CACHE.putIfAbsent(m, new Entry(null, null, PlayerModelType.WIDE, retry));
            }
        }
    }

    private static void load(String key, JsonObject p) {
        String skinUrl = url(p, "skin");
        String capeUrl = url(p, "cape");
        boolean slim = p.get("skin") instanceof JsonObject s && s.has("model") && "slim".equals(s.get("model").getAsString());
        byte[] skin = download(skinUrl);
        byte[] cape = download(capeUrl);
        Entry old = CACHE.get(key);
        Minecraft.getInstance().execute(() -> {
            ClientAsset.Texture s = texture(skin, "skin_" + key);
            ClientAsset.Texture c = texture(cape, "cape_" + key);
            // ha most nem sikerült letölteni, a korábbi kép marad
            if (s == null && skinUrl != null && old != null) s = old.skin();
            if (c == null && capeUrl != null && old != null) c = old.cape();
            CACHE.put(key, new Entry(s, c, slim ? PlayerModelType.SLIM : PlayerModelType.WIDE, System.currentTimeMillis()));
        });
    }

    private static String url(JsonObject p, String field) {
        JsonElement e = p.get(field);
        if (!(e instanceof JsonObject o) || !o.has("url")) return null;
        String u = o.get("url").getAsString();
        return u.startsWith("https://") || u.startsWith("http://") ? u : null;
    }

    private static byte[] download(String url) {
        if (url == null) return null;
        try {
            HttpResponse<byte[]> res = Center.HTTP.send(
                    HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10)).GET().build(),
                    HttpResponse.BodyHandlers.ofByteArray());
            return res.statusCode() == 200 && res.body().length < 2_000_000 ? res.body() : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** Renderszálon: a PNG-ből textúra lesz a textúrakezelőben. */
    private static ClientAsset.Texture texture(byte[] png, String label) {
        if (png == null) return null;
        try {
            NativeImage img = NativeImage.read(png);
            Identifier id = Identifier.fromNamespaceAndPath("lunarya", "dyn/center_" + (counter++));
            Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> "Lunarya " + label, img));
            return new ClientAsset.ResourceTexture(id, id);
        } catch (Exception e) {
            LunaryaClient.LOG.debug("Hibás skinkép ({}): {}", label, e.toString());
            return null;
        }
    }
}
