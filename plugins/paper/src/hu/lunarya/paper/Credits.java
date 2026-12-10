package hu.lunarya.paper;

import hu.lunarya.common.Center;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.command.RemoteConsoleCommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.scheduler.BukkitTask;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Kreditkezelés a játékban: a {@code /kredit} parancs és a helyőrző gyorsítótára.
 *
 * <p>A kredit a Lunarya Központban van (ugyanaz, amit a játékos a weboldalon lát és a boltban
 * elkölt). A parancs név alapján a Központtól kérdez, ezért offline játékosnak is lehet adni,
 * elvenni vagy beállítani. Minden változás bekerül a játékos kredittörténetébe a szerver nevével együtt.</p>
 *
 * <p>Kreditet adni, elvenni és beállítani <b>csak a szerverkonzolból</b> (és RCON-ból) lehet, játékban
 * senki sem tudja – OP-ként, parancsblokkból vagy {@code /execute}-tal sem. A másik út a Központ
 * adminfelülete. Játékban csak a saját egyenleg, a toplista és (joggal) más egyenlege nézhető meg.</p>
 */
final class Credits implements TabExecutor, Listener {
    static final String PERM_SELF = "lunarya.credits";
    static final String PERM_OTHERS = "lunarya.credits.others";
    static final String PERM_TOP = "lunarya.credits.top";

    private static final long MAX = 10_000_000L;
    private static final long PLAYER_COOLDOWN_MS = 2_000L;

    /** Alparancsok (magyarul és angolul) → a Központ művelete. */
    private static final Map<String, String> ACTIONS = Map.ofEntries(
            Map.entry("ad", "give"), Map.entry("jovair", "give"), Map.entry("jóváír", "give"),
            Map.entry("give", "give"), Map.entry("add", "give"),
            Map.entry("elvesz", "take"), Map.entry("levon", "take"), Map.entry("take", "take"), Map.entry("remove", "take"),
            Map.entry("beallit", "set"), Map.entry("beállít", "set"), Map.entry("set", "set"));
    private static final List<String> ADMIN_WORDS = List.of("ad", "elvesz", "beallit");

    private final LunaryaPaper plugin;
    /** Az online játékosok egyenlege a helyőrzőhöz (kisbetűs név → kredit). */
    private final Map<String, Long> cache = new ConcurrentHashMap<>();
    private final Map<String, Long> lastUse = new ConcurrentHashMap<>();
    private BukkitTask refreshTask;
    private volatile boolean caching;

    Credits(LunaryaPaper plugin) {
        this.plugin = plugin;
    }

    // ── Gyorsítótár a helyőrzőhöz ────────────────────────────────────

    /** Az online játékos utoljára ismert egyenlege, vagy {@code null}, ha még nem érkezett meg. */
    Long cached(String name) {
        return name == null ? null : cache.get(name.toLowerCase(Locale.ROOT));
    }

    /** Csak akkor kérdezzük folyamatosan a Központot, ha van, aki használja (PlaceholderAPI). */
    void startCaching(long seconds) {
        stop();
        caching = true;
        long every = Math.max(10, seconds) * 20L;
        refreshTask = plugin.getServer().getScheduler().runTaskTimer(plugin, this::refreshOnline, 40L, every);
    }

    void stop() {
        if (refreshTask != null) refreshTask.cancel();
        refreshTask = null;
    }

    private void refreshOnline() {
        List<String> names = new ArrayList<>();
        for (Player p : plugin.getServer().getOnlinePlayers()) names.add(p.getName());
        cache.keySet().retainAll(names.stream().map(n -> n.toLowerCase(Locale.ROOT)).toList());
        refresh(names);
    }

    private void refresh(Collection<String> names) {
        Center center = plugin.center();
        if (names.isEmpty() || !center.configured()) return;
        center.credits(names).whenComplete((map, err) -> {
            if (err != null) return; // a következő körben újra próbálja
            map.forEach((lower, b) -> cache.put(lower, b.credits()));
        });
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        if (caching) refresh(List.of(event.getPlayer().getName()));
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        String lower = event.getPlayer().getName().toLowerCase(Locale.ROOT);
        cache.remove(lower);
        lastUse.remove(lower);
    }

    // ── /kredit ──────────────────────────────────────────────────────

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission(PERM_SELF)) {
            error(sender, "Ehhez nincs jogod.");
            return true;
        }
        if (!plugin.center().configured()) {
            error(sender, "A Lunarya plugin nincs beállítva (hiányzik a server-key).");
            return true;
        }
        if (args.length == 0) {
            if (sender instanceof Player p) showBalance(sender, p.getName(), true);
            else usage(sender, label);
            return true;
        }
        String sub = args[0].toLowerCase(Locale.ROOT);
        if (sub.equals("sugo") || sub.equals("súgó") || sub.equals("help")) {
            usage(sender, label);
            return true;
        }
        if (sub.equals("top")) {
            if (!sender.hasPermission(PERM_TOP)) error(sender, "Ehhez nincs jogod.");
            else showTop(sender);
            return true;
        }
        String action = ACTIONS.get(sub);
        if (action != null) {
            if (!isConsole(sender)) {
                error(sender, "Kreditet adni és elvenni csak a szerverkonzolból vagy a Lunarya Központból lehet.");
                return true;
            }
            change(sender, label, sub, action, args);
            return true;
        }
        if (args.length == 1) {
            boolean self = sender instanceof Player p && p.getName().equalsIgnoreCase(args[0]);
            if (!self && !sender.hasPermission(PERM_OTHERS)) error(sender, "Más egyenlegét nem nézheted meg.");
            else showBalance(sender, args[0], self);
            return true;
        }
        usage(sender, label);
        return true;
    }

    private void showBalance(CommandSender sender, String name, boolean self) {
        if (!cooldown(sender)) return;
        plugin.center().credits(List.of(name)).whenComplete((map, err) -> sync(() -> {
            if (err != null) {
                failure(sender, err);
                return;
            }
            Center.Balance b = map.get(name.toLowerCase(Locale.ROOT));
            if (b == null) {
                error(sender, self ? "A fiókod nem található a Lunarya Központban." : "Nincs ilyen Lunarya-fiók: " + name);
                return;
            }
            if (self) cache.computeIfPresent(name.toLowerCase(Locale.ROOT), (k, v) -> b.credits());
            send(sender, Component.text(self ? "Egyenleged: " : b.username() + " egyenlege: ", NamedTextColor.GRAY)
                    .append(amount(b.credits())));
        }));
    }

    private void showTop(CommandSender sender) {
        if (!cooldown(sender)) return;
        plugin.center().topCredits(10).whenComplete((list, err) -> sync(() -> {
            if (err != null) {
                failure(sender, err);
                return;
            }
            if (list.isEmpty()) {
                send(sender, Component.text("Még senkinek nincs kreditje.", NamedTextColor.GRAY));
                return;
            }
            send(sender, Component.text("A legtöbb kredit", NamedTextColor.WHITE));
            int i = 1;
            for (Center.Balance b : list) {
                sender.sendMessage(Component.text("  " + i++ + ". ", NamedTextColor.DARK_GRAY)
                        .append(Component.text(b.username() + "  ", NamedTextColor.GRAY))
                        .append(amount(b.credits())));
            }
        }));
    }

    private void change(CommandSender sender, String label, String sub, String action, String[] args) {
        if (args.length < 3) {
            error(sender, "Használat: /" + label + " " + sub + " <játékos> <összeg> [indok]");
            return;
        }
        String target = args[1];
        Long value = parseAmount(args[2]);
        long min = action.equals("set") ? 0 : 1;
        if (value == null || value < min || value > MAX) {
            error(sender, "Az összeg " + min + " és " + fmt(MAX) + " közötti egész szám legyen.");
            return;
        }
        String reason = args.length > 3 ? String.join(" ", Arrays.copyOfRange(args, 3, args.length)) : null;
        if (reason != null && reason.length() > 100) {
            error(sender, "Az indok legfeljebb 100 karakter lehet.");
            return;
        }
        String actor = sender instanceof RemoteConsoleCommandSender ? "rcon" : "konzol";

        plugin.center().changeCredits(target, action, value, reason, actor).whenComplete((res, err) -> sync(() -> {
            if (err != null) {
                failure(sender, err);
                return;
            }
            String lower = res.username().toLowerCase(Locale.ROOT);
            cache.computeIfPresent(lower, (k, v) -> res.credits());
            plugin.getLogger().info("Kredit: " + actor + " → " + res.username() + ": " + action + " " + value
                    + " (változás: " + res.change() + ", új egyenleg: " + res.credits() + ")" + (reason != null ? " – " + reason : ""));

            Component msg = switch (action) {
                case "give" -> Component.text("Jóváírva ", NamedTextColor.GRAY).append(amount(value))
                        .append(Component.text(" " + res.username() + " részére. Új egyenleg: ", NamedTextColor.GRAY));
                case "take" -> Component.text("Levonva ", NamedTextColor.GRAY).append(amount(value))
                        .append(Component.text(" " + res.username() + " egyenlegéből. Új egyenleg: ", NamedTextColor.GRAY));
                default -> res.change() == 0
                        ? Component.text(res.username() + " egyenlege már most is ", NamedTextColor.GRAY)
                        : Component.text(res.username() + " egyenlege beállítva (" + signed(res.change()) + "): ", NamedTextColor.GRAY);
            };
            send(sender, msg.append(amount(res.credits())));
            notifyTarget(sender, res, action, value, reason);
        }));
    }

    /** Ha a játékos ezen a szerveren fent van, szólunk neki is. */
    private void notifyTarget(CommandSender sender, Center.CreditChange res, String action, long value, String reason) {
        if (res.change() == 0 || !plugin.getConfig().getBoolean("credits.notify", true)) return;
        Player p = plugin.getServer().getPlayerExact(res.username());
        if (p == null) return;
        Component msg = switch (action) {
            case "give" -> Component.text("Kaptál ", NamedTextColor.GRAY).append(Component.text(fmt(value) + " kreditet", NamedTextColor.GOLD))
                    .append(Component.text(". Új egyenleged: ", NamedTextColor.GRAY));
            case "take" -> Component.text("Levontak tőled ", NamedTextColor.GRAY).append(Component.text(fmt(value) + " kreditet", NamedTextColor.GOLD))
                    .append(Component.text(". Új egyenleged: ", NamedTextColor.GRAY));
            default -> Component.text("A kreditegyenleged mostantól: ", NamedTextColor.GRAY);
        };
        msg = msg.append(amount(res.credits()));
        if (reason != null) msg = msg.append(Component.text(" (" + reason + ")", NamedTextColor.DARK_GRAY));
        send(p, msg);
    }

    private void usage(CommandSender sender, String label) {
        boolean console = isConsole(sender);
        String cmd = console ? label : "/" + label;
        send(sender, Component.text("Kreditek – a Lunarya Központ egyenlege", NamedTextColor.WHITE));
        if (!console) line(sender, cmd, "a saját egyenleged");
        if (sender.hasPermission(PERM_OTHERS)) line(sender, cmd + " <játékos>", "más egyenlege (offline is)");
        if (sender.hasPermission(PERM_TOP)) line(sender, cmd + " top", "a legtöbb kredit");
        if (console) {
            line(sender, label + " ad <játékos> <összeg> [indok]", "jóváírás");
            line(sender, label + " elvesz <játékos> <összeg> [indok]", "levonás");
            line(sender, label + " beallit <játékos> <összeg> [indok]", "egyenleg beállítása");
        } else if (sender.hasPermission(PERM_OTHERS)) {
            sender.sendMessage(Component.text("  Kreditet adni és elvenni a szerverkonzolból vagy a Központból lehet.", NamedTextColor.DARK_GRAY));
        }
    }

    private static void line(CommandSender sender, String cmd, String what) {
        sender.sendMessage(Component.text("  " + cmd, NamedTextColor.LIGHT_PURPLE).append(Component.text(" – " + what, NamedTextColor.GRAY)));
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        List<String> out = new ArrayList<>();
        if (args.length == 1) {
            if (sender.hasPermission(PERM_TOP)) out.add("top");
            if (isConsole(sender)) out.addAll(ADMIN_WORDS);
            if (sender.hasPermission(PERM_OTHERS)) onlineNames(out);
        } else if (args.length == 2 && ACTIONS.containsKey(args[0].toLowerCase(Locale.ROOT)) && isConsole(sender)) {
            onlineNames(out);
        } else {
            return List.of();
        }
        String prefix = args[args.length - 1].toLowerCase(Locale.ROOT);
        return out.stream().filter(s -> s.toLowerCase(Locale.ROOT).startsWith(prefix)).toList();
    }

    private void onlineNames(List<String> out) {
        for (Player p : plugin.getServer().getOnlinePlayers()) out.add(p.getName());
    }

    // ── Segédek ──────────────────────────────────────────────────────

    /** A kreditek módosítása csak innen engedélyezett: a szerver saját konzolja és az RCON. */
    static boolean isConsole(CommandSender sender) {
        return sender instanceof ConsoleCommandSender || sender instanceof RemoteConsoleCommandSender;
    }

    /** Játékosoknak 2 másodperces szünet a lekérdezések között (a Központ kímélése). */
    private boolean cooldown(CommandSender sender) {
        if (!(sender instanceof Player p) || p.hasPermission(PERM_OTHERS)) return true;
        long now = System.currentTimeMillis();
        Long last = lastUse.put(p.getName().toLowerCase(Locale.ROOT), now);
        if (last != null && now - last < PLAYER_COOLDOWN_MS) {
            error(sender, "Várj egy kicsit a következő lekérdezéssel.");
            return false;
        }
        return true;
    }

    private void sync(Runnable r) {
        if (plugin.isEnabled()) plugin.getServer().getScheduler().runTask(plugin, r);
    }

    private void failure(CommandSender sender, Throwable err) {
        Throwable cause = err instanceof CompletionException && err.getCause() != null ? err.getCause() : err;
        if (cause instanceof Center.CenterException ce) {
            error(sender, ce.getMessage());
            if (ce.status() == 401) plugin.getLogger().warning(ce.getMessage());
        } else {
            error(sender, "A Lunarya Központ most nem érhető el. Próbáld újra később.");
            plugin.getLogger().warning("Kredit-lekérdezés sikertelen: " + cause);
        }
    }

    private static void send(CommandSender to, Component msg) {
        to.sendMessage(Component.text("Kredit » ", NamedTextColor.LIGHT_PURPLE).append(msg));
    }

    private static void error(CommandSender to, String msg) {
        to.sendMessage(Component.text("Kredit » ", NamedTextColor.LIGHT_PURPLE).append(Component.text(msg, NamedTextColor.RED)));
    }

    private static Component amount(long n) {
        return Component.text(fmt(n) + " kredit", NamedTextColor.GOLD);
    }

    /** Ezres tagolás szóközzel (1 500 000). */
    static String fmt(long n) {
        return String.format(Locale.ROOT, "%,d", n).replace(',', ' ');
    }

    private static String signed(long n) {
        return (n > 0 ? "+" : n < 0 ? "-" : "") + fmt(Math.abs(n));
    }

    /** Egész szám, ezres elválasztóval is (1000, 1_000, 1.000); érvénytelennél {@code null}. */
    static Long parseAmount(String s) {
        String t = s.replace("_", "").replace(".", "");
        if (!t.matches("\\d{1,9}")) return null;
        return Long.parseLong(t);
    }

    /** Segéd a helyőrző-osztálynak: az összeg formázva, vagy "-", ha még nincs adat. */
    String placeholder(String name, boolean raw) {
        Long v = cached(name);
        if (v == null) return raw ? "0" : "-";
        return raw ? Long.toString(v) : fmt(v);
    }
}
