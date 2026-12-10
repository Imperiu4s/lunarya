package hu.lunarya.client;

import com.mojang.blaze3d.platform.InputConstants;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;

/**
 * A Lunarya billentyűi. A gyári Irányítás menüben is megjelennek („Lunarya Kliens”
 * kategória), ott át is állíthatók, és az options.txt-be mentődnek.
 */
public final class Keybinds {
    public static final KeyMapping.Category CATEGORY =
            KeyMapping.Category.register(Identifier.fromNamespaceAndPath("lunarya", "main"));

    /** Modulmenü (alapból Jobb Shift, mint a Lunar Clientben). */
    public static final KeyMapping MENU = new KeyMapping("key.lunarya.menu", InputConstants.KEY_RSHIFT, CATEGORY);
    /** Nagyítás (alapból C). */
    public static final KeyMapping ZOOM = new KeyMapping("key.lunarya.zoom", InputConstants.KEY_C, CATEGORY);
    /** Szabad nézelődés (alapból Bal Alt). */
    public static final KeyMapping FREELOOK = new KeyMapping("key.lunarya.freelook", InputConstants.KEY_LALT, CATEGORY);

    /** Mind, a menükben ebben a sorrendben. */
    public static final KeyMapping[] ALL = {MENU, ZOOM, FREELOOK};

    private Keybinds() {}

    /** Az Options billentyűlistájához fűzi a sajátjainkat (az OptionsMixin hívja betöltés előtt). */
    public static KeyMapping[] append(KeyMapping[] existing) {
        List<KeyMapping> list = new ArrayList<>(Arrays.asList(existing));
        for (KeyMapping k : ALL) {
            if (!list.contains(k)) {
                list.add(k);
            }
        }
        return list.toArray(new KeyMapping[0]);
    }
}
