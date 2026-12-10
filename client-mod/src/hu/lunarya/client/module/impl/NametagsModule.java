package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.Setting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.Items;

/**
 * Névcímkék: a saját neved is ott van a fejed fölött, ha kívülről látod magad
 * (F5 nézet). Az F1 (rejtett HUD) és a láthatatlanság továbbra is elrejti, és az
 * inventory bábuja fölé nem kerül.
 */
public final class NametagsModule extends Module {
    private static NametagsModule instance;

    public final Setting.Bool own = add(new Setting.Bool("own", "Saját névcímke", true));

    public NametagsModule() {
        super("nametags", "Névcímkék", "A saját neved is látszik a fejed fölött (F5 nézetben).", Category.VISUAL,
                Items.NAME_TAG, true);
        instance = this;
    }

    private static boolean ownOn() {
        return instance != null && instance.isEnabled() && instance.own.on();
    }

    /** Kell-e a saját névcímkét mutatni ennél az entitásnál (a gyári „a kamera én vagyok” tiltás helyett). */
    public static boolean showOwn(Entity entity) {
        if (!ownOn()) {
            return false;
        }
        Minecraft mc = Minecraft.getInstance();
        return entity == mc.player && !entity.isInvisible() && !mc.gui.hud.isHidden();
    }

    /** Az inventory bábujánál ne legyen névcímke. */
    public static boolean hideOnDoll(Entity entity) {
        return ownOn() && entity == Minecraft.getInstance().player;
    }
}
