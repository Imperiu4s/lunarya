package hu.lunarya.client.module.impl;

import hu.lunarya.client.LunaryaClient;
import hu.lunarya.client.module.TextHudModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.world.item.Items;

public final class ServerModule extends TextHudModule {
    public ServerModule() {
        super("server", "Szervercím", "Melyik szerveren játszol éppen.", Items.NAME_TAG, false, 2, 4, 2, 23);
    }

    @Override
    protected String label() {
        return "Szerver";
    }

    @Override
    protected String value(boolean editing) {
        Minecraft mc = mc();
        ServerData data = mc.getCurrentServer();
        if (data != null && data.ip != null && !data.ip.isBlank()) {
            return data.ip;
        }
        if (mc.hasSingleplayerServer()) {
            return "Egyjátékos";
        }
        return editing ? LunaryaClient.SERVER_ADDRESS : null;
    }
}
