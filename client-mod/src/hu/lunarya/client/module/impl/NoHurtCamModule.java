package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.Items;

/** Sebzéskor nem billen meg a kamera (PvP-ben nyugodtabb célzás). */
public final class NoHurtCamModule extends Module {
    private static NoHurtCamModule instance;

    public NoHurtCamModule() {
        super("nohurtcam", "Nyugodt kamera", "Sebzéskor nem billen meg a kép.", Category.VISUAL, Items.SHIELD, false);
        instance = this;
    }

    public static boolean active() {
        if (instance == null || !instance.isEnabled()) {
            return false;
        }
        Minecraft mc = Minecraft.getInstance();
        return mc.player != null && !mc.player.isDeadOrDying();
    }
}
