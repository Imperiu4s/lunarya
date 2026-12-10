package hu.lunarya.velocity;

import com.google.inject.Inject;
import com.velocitypowered.api.event.EventTask;
import com.velocitypowered.api.event.PostOrder;
import com.velocitypowered.api.event.ResultedEvent;
import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.connection.LoginEvent;
import com.velocitypowered.api.event.connection.PreLoginEvent;
import com.velocitypowered.api.event.player.GameProfileRequestEvent;
import com.velocitypowered.api.event.proxy.ProxyInitializeEvent;
import com.velocitypowered.api.plugin.annotation.DataDirectory;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.util.GameProfile;
import hu.lunarya.common.Center;
import hu.lunarya.common.Messages;
import org.slf4j.Logger;

import java.io.IOException;
import java.io.InputStream;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Lunarya Velocity-plugin: a proxyra csak a Lunarya klienssel, a Központban regisztrált
 * fiókkal lehet fellépni. A játékos UUID-ját a Központ adja (névváltáskor sem változik),
 * a háttérszerverek ezt kapják meg a modern továbbítással.
 */
public final class LunaryaVelocity {
    private static final long TTL = 60_000;

    private final ProxyServer proxy;
    private final Logger log;
    private final Path dir;
    private Center center;
    private String site = "kozpont.lunarya.hu";
    private boolean allowWhenDown;

    private record Verified(Center.Join join, long at) {}

    /** Igazolt, de még be nem lépett játékosok (kisbetűs név → eredmény). */
    private final Map<String, Verified> pending = new ConcurrentHashMap<>();
    /** Igazolt UUID-k a LoginEvent ellenőrzéséhez. */
    private final Map<UUID, Long> verifiedIds = new ConcurrentHashMap<>();

    @Inject
    public LunaryaVelocity(ProxyServer proxy, Logger log, @DataDirectory Path dir) {
        this.proxy = proxy;
        this.log = log;
        this.dir = dir;
    }

    @Subscribe
    public void onInit(ProxyInitializeEvent event) {
        Properties p = loadConfig();
        String url = p.getProperty("center-url", "https://kozpont.lunarya.hu").trim();
        center = new Center(url, p.getProperty("server-key", ""), p.getProperty("server-name", "proxy"));
        site = url.replaceFirst("^https?://", "").replaceAll("/+$", "");
        allowWhenDown = Boolean.parseBoolean(p.getProperty("allow-when-center-down", "false").trim());
        if (!center.configured()) {
            log.error("A Lunarya plugin nincs beállítva: írd be a server-key értékét ide: {}", dir.resolve("config.properties"));
            log.error("Amíg ez hiányzik, senki sem tud fellépni a proxyra.");
        } else {
            log.info("Lunarya: csatlakozás csak a Lunarya klienssel ({}). Készítők: Imperiu4s és Noemi", url);
        }
    }

    @Subscribe(order = PostOrder.FIRST)
    public EventTask onPreLogin(PreLoginEvent event) {
        if (!event.getResult().isAllowed()) return null;
        cleanup();
        if (center == null || !center.configured()) {
            event.setResult(PreLoginEvent.PreLoginComponentResult.denied(Messages.centerDown(site)));
            return null;
        }
        String nonce = Center.extractNonce(event.getConnection().getRawVirtualHost().orElse(null));
        String username = event.getUsername();
        if (nonce == null) {
            event.setResult(PreLoginEvent.PreLoginComponentResult.denied(Messages.clientRequired(site)));
            return null;
        }
        return EventTask.resumeWhenComplete(center.hasJoined(username, nonce).handle((join, err) -> {
            if (err != null) {
                log.warn("Lunarya: a Központ nem érhető el ({}): {}", username, err.getMessage());
                if (allowWhenDown) {
                    event.setResult(PreLoginEvent.PreLoginComponentResult.forceOfflineMode());
                } else {
                    event.setResult(PreLoginEvent.PreLoginComponentResult.denied(Messages.centerDown(site)));
                }
            } else if (join.ok()) {
                pending.put(username.toLowerCase(Locale.ROOT), new Verified(join, System.currentTimeMillis()));
                // A Lunarya-fiókok nem Microsoft-fiókok: ennél a játékosnál nincs Mojang-hitelesítés.
                event.setResult(PreLoginEvent.PreLoginComponentResult.forceOfflineMode());
            } else if (join.banned()) {
                event.setResult(PreLoginEvent.PreLoginComponentResult.denied(Messages.banned(join.error(), site)));
            } else {
                event.setResult(PreLoginEvent.PreLoginComponentResult.denied(Messages.notVerified(join.error(), site)));
            }
            return null;
        }));
    }

    @Subscribe(order = PostOrder.FIRST)
    public void onProfile(GameProfileRequestEvent event) {
        Verified v = pending.remove(event.getUsername().toLowerCase(Locale.ROOT));
        if (v == null) return;
        Center.Join j = v.join();
        String name = j.username() != null ? j.username() : event.getUsername();
        event.setGameProfile(new GameProfile(j.uuid(), name, List.of()));
        verifiedIds.put(j.uuid(), System.currentTimeMillis());
    }

    @Subscribe(order = PostOrder.FIRST)
    public void onLogin(LoginEvent event) {
        if (verifiedIds.remove(event.getPlayer().getUniqueId()) == null && !allowWhenDown) {
            event.setResult(ResultedEvent.ComponentResult.denied(Messages.clientRequired(site)));
        }
    }

    private void cleanup() {
        long limit = System.currentTimeMillis() - TTL;
        pending.values().removeIf(v -> v.at() < limit);
        verifiedIds.values().removeIf(t -> t < limit);
    }

    private Properties loadConfig() {
        Path file = dir.resolve("config.properties");
        try {
            if (!Files.exists(file)) {
                Files.createDirectories(dir);
                try (InputStream in = getClass().getResourceAsStream("/config.properties")) {
                    if (in != null) Files.copy(in, file);
                }
            }
            Properties p = new Properties();
            try (Reader r = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
                p.load(r);
            }
            return p;
        } catch (IOException e) {
            log.error("Lunarya: nem sikerült beolvasni a beállításokat ({})", file, e);
            return new Properties();
        }
    }
}
