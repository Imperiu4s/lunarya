package hu.lunarya.paper;

import com.destroystokyo.paper.profile.PlayerProfile;
import hu.lunarya.common.Center;
import hu.lunarya.common.Messages;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.AsyncPlayerPreLoginEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Lunarya Paper-plugin.
 * <ul>
 *   <li>A Központban vásárolt termékek parancsait futtatja (rangok, csomagok, névváltás…).</li>
 *   <li>Kreditkezelés a játékban ({@code /kredit}), offline játékosoknak is, és PlaceholderAPI-helyőrző.</li>
 *   <li>Ha a szerver proxy (Velocity) nélkül fut, itt ellenőrzi, hogy a játékos a Lunarya
 *       klienssel és Központ-fiókkal csatlakozik-e. Proxy mögött ezt a Velocity-plugin végzi.</li>
 * </ul>
 */
public final class LunaryaPaper extends JavaPlugin implements Listener {
    private Center center;
    private String site = "kozpont.lunarya.hu";
    private boolean authEnabled;
    private boolean allowWhenDown;
    private BukkitTask pollTask;
    private final AtomicBoolean polling = new AtomicBoolean();
    private volatile long lastError;
    private Credits credits;
    private boolean placeholders;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        credits = new Credits(this);
        var kredit = getCommand("kredit");
        if (kredit != null) {
            kredit.setExecutor(credits);
            kredit.setTabCompleter(credits);
        }
        getServer().getPluginManager().registerEvents(this, this);
        getServer().getPluginManager().registerEvents(credits, this);
        if (getServer().getPluginManager().isPluginEnabled("PlaceholderAPI")) {
            try {
                placeholders = CreditPlaceholders.hook(this, credits);
            } catch (Throwable t) {
                getLogger().warning("A PlaceholderAPI-helyőrzők regisztrálása nem sikerült: " + t);
            }
        }
        reload();
        getLogger().info("Lunarya plugin elindult. Készítők: Imperiu4s és Noemi");
    }

    @Override
    public void onDisable() {
        if (pollTask != null) pollTask.cancel();
        if (credits != null) credits.stop();
    }

    /** Az aktuális Központ-kapcsolat (a /lunarya reload után az új beállításokkal). */
    Center center() {
        return center;
    }

    private void reload() {
        reloadConfig();
        String url = getConfig().getString("center-url", "https://kozpont.lunarya.hu");
        center = new Center(url, getConfig().getString("server-key", ""), getConfig().getString("server-name", "survival"));
        site = url.replaceFirst("^https?://", "").replaceAll("/+$", "");
        allowWhenDown = getConfig().getBoolean("auth.allow-when-center-down", false);

        String mode = getConfig().getString("auth.mode", "auto").toLowerCase(Locale.ROOT);
        boolean behindProxy = behindProxy();
        authEnabled = switch (mode) {
            case "on", "true" -> true;
            case "off", "false" -> false;
            default -> !behindProxy;
        };
        if (!center.configured()) {
            getLogger().severe("Nincs beállítva a server-key a config.yml-ben! A vásárlások kiosztása nem működik"
                    + (authEnabled ? ", és senki sem tud fellépni." : "."));
        }
        if (authEnabled && getServer().getOnlineMode()) {
            getLogger().warning("Az online-mode be van kapcsolva a server.properties-ben. A Lunarya-fiókok nem Microsoft-fiókok:"
                    + " állítsd online-mode=false értékre, különben senki sem tud fellépni.");
        }
        getLogger().info(authEnabled
                ? "Belépés-ellenőrzés: BEKAPCSOLVA (csak Lunarya klienssel lehet fellépni)."
                : "Belépés-ellenőrzés: kikapcsolva" + (behindProxy ? " (proxy mögött a Velocity-plugin végzi)." : "."));

        if (pollTask != null) pollTask.cancel();
        long every = Math.max(5, getConfig().getLong("deliveries.poll-seconds", 15)) * 20L;
        pollTask = getServer().getScheduler().runTaskTimer(this, this::poll, 100L, every);

        if (placeholders) {
            credits.startCaching(getConfig().getLong("credits.refresh-seconds", 30));
            getLogger().info("Kredit-helyőrzők: %lunarya_kredit%, %lunarya_kredit_raw% (PlaceholderAPI).");
        }
    }

    /** Velocity- vagy BungeeCord-továbbítás be van-e kapcsolva (ilyenkor a proxy ellenőriz). */
    private boolean behindProxy() {
        File root = getServer().getWorldContainer();
        File paperGlobal = new File(new File(root, "config"), "paper-global.yml");
        if (paperGlobal.exists() && YamlConfiguration.loadConfiguration(paperGlobal).getBoolean("proxies.velocity.enabled", false)) {
            return true;
        }
        File spigot = new File(root, "spigot.yml");
        return spigot.exists() && YamlConfiguration.loadConfiguration(spigot).getBoolean("settings.bungeecord", false);
    }

    // ── Belépés-ellenőrzés (proxy nélkül) ─────────────────────────────

    @EventHandler(priority = EventPriority.LOWEST)
    public void onPreLogin(AsyncPlayerPreLoginEvent event) {
        if (!authEnabled || event.getLoginResult() != AsyncPlayerPreLoginEvent.Result.ALLOWED) return;
        if (!center.configured()) {
            event.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Messages.centerDown(site));
            return;
        }
        String nonce = Center.extractNonce(event.getHostname());
        if (nonce == null) {
            event.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Messages.clientRequired(site));
            return;
        }
        Center.Join join;
        try {
            join = center.hasJoined(event.getName(), nonce).get(10, TimeUnit.SECONDS);
        } catch (Exception e) {
            getLogger().warning("A Központ nem érhető el (" + event.getName() + "): " + e.getMessage());
            if (!allowWhenDown) event.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Messages.centerDown(site));
            return;
        }
        if (!join.ok()) {
            event.disallow(join.banned() ? AsyncPlayerPreLoginEvent.Result.KICK_BANNED : AsyncPlayerPreLoginEvent.Result.KICK_OTHER,
                    join.banned() ? Messages.banned(join.error(), site) : Messages.notVerified(join.error(), site));
            return;
        }
        // A Központ UUID-ja névváltás után is ugyanaz marad, így a játékos adatai megmaradnak.
        PlayerProfile profile = Bukkit.createProfile(join.uuid(), join.username());
        event.setPlayerProfile(profile);
    }

    // ── Vásárlások kiosztása ─────────────────────────────────────────

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        // a csak online kiosztható tételek (pl. tárgyak) belépéskor gyorsan megérkeznek
        getServer().getScheduler().runTaskLater(this, this::poll, 60L);
    }

    private void poll() {
        if (!center.configured() || !polling.compareAndSet(false, true)) return;
        List<String> online = new ArrayList<>();
        for (Player p : getServer().getOnlinePlayers()) online.add(p.getName());
        getServer().getScheduler().runTaskAsynchronously(this, () -> {
            try {
                List<Center.Delivery> list = center.deliveries(online);
                if (list.isEmpty()) {
                    polling.set(false);
                    return;
                }
                getServer().getScheduler().runTask(this, () -> run(list));
            } catch (Exception e) {
                polling.set(false);
                long now = System.currentTimeMillis();
                if (now - lastError > 300_000) { // 5 percenként egyszer naplózzuk
                    lastError = now;
                    getLogger().warning("Nem sikerült lekérni a kiosztásokat a Központtól: " + e.getMessage());
                }
            }
        });
    }

    private void run(List<Center.Delivery> list) {
        List<Long> done = new ArrayList<>();
        List<Long> failed = new ArrayList<>();
        for (Center.Delivery d : list) {
            if (d.requireOnline() && getServer().getPlayerExact(d.username()) == null) {
                failed.add(d.id());
                continue;
            }
            try {
                String cmd = d.command().startsWith("/") ? d.command().substring(1) : d.command();
                getLogger().info("Kiosztás #" + d.id() + " (" + d.username() + "): " + cmd);
                if (getServer().dispatchCommand(getServer().getConsoleSender(), cmd)) done.add(d.id());
                else failed.add(d.id());
            } catch (Exception e) {
                getLogger().warning("A kiosztás #" + d.id() + " parancsa hibát dobott: " + e);
                failed.add(d.id());
            }
            Player p = getServer().getPlayerExact(d.username());
            if (p != null && getConfig().getBoolean("deliveries.notify", true) && done.contains(d.id())) {
                p.sendMessage(Component.text("✦ Megérkezett a Lunarya Központban vásárolt csomagod!", NamedTextColor.LIGHT_PURPLE));
            }
        }
        getServer().getScheduler().runTaskAsynchronously(this, () -> {
            try {
                center.ack(done, failed);
            } catch (Exception e) {
                getLogger().warning("Nem sikerült visszaigazolni a kiosztásokat: " + e.getMessage());
            } finally {
                polling.set(false);
            }
        });
    }

    // ── Parancs ──────────────────────────────────────────────────────

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (args.length > 0 && args[0].equalsIgnoreCase("reload")) {
            reload();
            sender.sendMessage(Component.text("Lunarya beállítások újratöltve.", NamedTextColor.GREEN));
            return true;
        }
        if (args.length > 0 && args[0].equalsIgnoreCase("sync")) {
            poll();
            sender.sendMessage(Component.text("Kiosztások lekérése elindítva.", NamedTextColor.GREEN));
            return true;
        }
        sender.sendMessage(Component.text("Lunarya " + getPluginMeta().getVersion() + " – Imperiu4s és Noemi", NamedTextColor.LIGHT_PURPLE));
        sender.sendMessage(Component.text("Központ: " + site + (center.configured() ? "" : " (nincs server-key!)"), NamedTextColor.GRAY));
        sender.sendMessage(Component.text("Belépés-ellenőrzés: " + (authEnabled ? "be" : "ki"), NamedTextColor.GRAY));
        sender.sendMessage(Component.text("Kredit-helyőrzők: " + (placeholders ? "be (%lunarya_kredit%)" : "ki (nincs PlaceholderAPI)"), NamedTextColor.GRAY));
        sender.sendMessage(Component.text("/lunarya reload | sync   ·   /kredit", NamedTextColor.GRAY));
        return true;
    }
}
