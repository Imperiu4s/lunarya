package hu.lunarya.paper;

import me.clip.placeholderapi.expansion.PlaceholderExpansion;
import org.bukkit.OfflinePlayer;

import java.util.Locale;

/**
 * PlaceholderAPI-helyőrzők (TAB, scoreboard, DeluxeHub…):
 * <ul>
 *   <li>{@code %lunarya_kredit%} – a játékos egyenlege tagolva (pl. 1 500), betöltés közben "-"</li>
 *   <li>{@code %lunarya_kredit_raw%} – ugyanez számként (pl. 1500)</li>
 *   <li>{@code %lunarya_credits%}, {@code %lunarya_credits_raw%} – angol nevű változatok</li>
 * </ul>
 * Ezt az osztályt csak akkor tölti be a plugin, ha a PlaceholderAPI fent van a szerveren.
 */
final class CreditPlaceholders extends PlaceholderExpansion {
    private final LunaryaPaper plugin;
    private final Credits credits;

    private CreditPlaceholders(LunaryaPaper plugin, Credits credits) {
        this.plugin = plugin;
        this.credits = credits;
    }

    /** Regisztrálja a helyőrzőket; csak akkor hívható, ha a PlaceholderAPI engedélyezve van. */
    static boolean hook(LunaryaPaper plugin, Credits credits) {
        return new CreditPlaceholders(plugin, credits).register();
    }

    @Override
    public String getIdentifier() {
        return "lunarya";
    }

    @Override
    public String getAuthor() {
        return "Imperiu4s és Noemi";
    }

    @Override
    public String getVersion() {
        return plugin.getPluginMeta().getVersion();
    }

    /** A PlaceholderAPI újratöltésekor (/papi reload) se tűnjön el. */
    @Override
    public boolean persist() {
        return true;
    }

    @Override
    public String onRequest(OfflinePlayer player, String params) {
        if (player == null || player.getName() == null) return "";
        return switch (params.toLowerCase(Locale.ROOT)) {
            case "kredit", "credits" -> credits.placeholder(player.getName(), false);
            case "kredit_raw", "credits_raw" -> credits.placeholder(player.getName(), true);
            default -> null;
        };
    }
}
