package hu.lunarya.client.module.impl;

import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.TextHudModule;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.world.item.Items;

/** Hány blokk szabad hely van a fejed fölött (ugráshoz, parkourhoz). */
public final class BlockAboveModule extends TextHudModule {
    public final Setting.Num range = add(new Setting.Num("range", "Vizsgált magasság", 5, 1, 12, 1, " blokk"));
    public final Setting.Bool hideFree = add(new Setting.Bool("hide_free", "Rejtve, ha szabad fölötted", true));

    public BlockAboveModule() {
        super("block_above", "Blokk a fejed fölött", "Megmutatja, milyen közel van blokk a fejed fölött.",
                Items.SCAFFOLDING, false, 1, 0, 1, 24);
    }

    @Override
    protected String label() {
        return "Fölötted";
    }

    @Override
    protected String value(boolean editing) {
        LocalPlayer p = mc().player;
        ClientLevel level = mc().level;
        if (p == null || level == null) {
            return editing ? "2 blokk" : null;
        }
        int max = range.i();
        BlockPos head = BlockPos.containing(p.getX(), p.getBoundingBox().maxY, p.getZ());
        for (int i = 0; i < max; i++) {
            BlockPos pos = head.above(i);
            if (!level.getBlockState(pos).getCollisionShape(level, pos).isEmpty()) {
                return i + " blokk";
            }
        }
        return hideFree.on() && !editing ? null : "szabad";
    }

    @Override
    protected String template() {
        return "00 blokk";
    }
}
