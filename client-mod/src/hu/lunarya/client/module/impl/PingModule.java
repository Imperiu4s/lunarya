package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.TextHudModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.world.item.Items;

public final class PingModule extends TextHudModule {
    public PingModule() {
        super("ping", "Ping", "A szerverrel mért késleltetés.", Items.ENDER_PEARL, true, 0, 4, 0, 42);
    }

    @Override
    protected String label() {
        return "Ping";
    }

    @Override
    protected String value(boolean editing) {
        Minecraft mc = mc();
        if (mc.player == null) {
            return editing ? "32 ms" : null;
        }
        if (mc.hasSingleplayerServer()) {
            return editing ? "0 ms" : null;
        }
        ClientPacketListener conn = mc.getConnection();
        PlayerInfo info = conn == null ? null : conn.getPlayerInfo(mc.player.getUUID());
        return info == null ? "? ms" : info.getLatency() + " ms";
    }

    @Override
    protected String template() {
        return "000 ms";
    }
}
