package hu.lunarya.client.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;

/** Egy ki-be kapcsolható Lunarya modul. */
public abstract class Module {
    public final String id;
    public final String name;
    public final String description;
    public final Category category;
    private final Item iconItem;
    private ItemStack icon;
    private final boolean defaultEnabled;
    private boolean enabled;
    private final List<Setting<?>> settings = new ArrayList<>();
    /** Gyorsbillentyű: játék közben ki-be kapcsolja a modult (nincs a settings() listában). */
    public final Setting.Key keybind = new Setting.Key("key", "Gyorsbillentyű", -1);
    private boolean favorite;

    protected Module(String id, String name, String description, Category category, Item icon, boolean enabled) {
        this.id = id;
        this.name = name;
        this.description = description;
        this.category = category;
        this.iconItem = icon;
        this.defaultEnabled = enabled;
        this.enabled = enabled;
    }

    protected static Minecraft mc() {
        return Minecraft.getInstance();
    }

    protected final <S extends Setting<?>> S add(S s) {
        settings.add(s);
        return s;
    }

    public List<Setting<?>> settings() {
        return Collections.unmodifiableList(settings);
    }

    /**
     * Az ikon tárgy, vagy null, amíg a tárgyak adatai nincsenek betöltve (a főmenüben
     * az első világ előtt): ilyenkor ItemStack-et létrehozni összeomlással járna.
     */
    public ItemStack icon() {
        if (icon == null && itemsReady(iconItem)) {
            icon = new ItemStack(iconItem);
        }
        return icon;
    }

    /** Létrehozható-e már ItemStack ebből a tárgyból (be vannak-e kötve az adatai). */
    public static boolean itemsReady(Item item) {
        return item.builtInRegistryHolder().areComponentsBound();
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean on) {
        if (on == enabled) {
            return;
        }
        enabled = on;
        ModuleManager.markDirty();
        if (on) {
            onEnable();
        } else {
            onDisable();
        }
    }

    public void toggle() {
        setEnabled(!enabled);
    }

    /** Kedvenc-e (a modulmenü „Kedvencek” listájához). */
    public boolean isFavorite() {
        return favorite;
    }

    public void toggleFavorite() {
        favorite = !favorite;
        ModuleManager.markDirty();
    }

    /** Minden beállítás az alapértékére (a pozíció is, HUD-modulnál). */
    public void resetSettings() {
        for (Setting<?> s : settings) {
            s.reset();
        }
    }

    /** Játékidő-tick (20/mp), csak bekapcsolva. */
    public void tick() {}

    protected void onEnable() {}

    protected void onDisable() {}

    /** Betöltés után egyszer, ha be van kapcsolva (pl. gyári beállítás alkalmazása). */
    protected void onLoaded() {}

    JsonObject save() {
        JsonObject o = new JsonObject();
        o.addProperty("enabled", enabled);
        if (favorite) {
            o.addProperty("favorite", true);
        }
        if (keybind.bound()) {
            o.add("key", keybind.save());
        }
        JsonObject s = new JsonObject();
        for (Setting<?> setting : settings) {
            s.add(setting.id, setting.save());
        }
        o.add("settings", s);
        return o;
    }

    void load(JsonObject o) {
        JsonElement en = o.get("enabled");
        if (en != null && en.isJsonPrimitive()) {
            enabled = en.getAsBoolean();
        }
        JsonElement fav = o.get("favorite");
        favorite = fav != null && fav.isJsonPrimitive() && fav.getAsBoolean();
        JsonElement key = o.get("key");
        if (key != null) {
            keybind.load(key);
        }
        JsonElement s = o.get("settings");
        if (s != null && s.isJsonObject()) {
            for (Setting<?> setting : settings) {
                JsonElement v = s.getAsJsonObject().get(setting.id);
                if (v != null) {
                    setting.load(v);
                }
            }
        }
    }

    /** Profil betöltése játék közben: alapértékek, majd a profil; a be-/kikapcsolás rendesen lefut. */
    void applyProfile(JsonObject o) {
        boolean was = enabled;
        resetSettings();
        keybind.reset();
        load(o);
        boolean now = enabled;
        if (now != was) {
            enabled = was;
            setEnabled(now);
        }
    }

    void afterLoad() {
        if (enabled) {
            onLoaded();
        }
    }

    boolean defaultEnabled() {
        return defaultEnabled;
    }
}
