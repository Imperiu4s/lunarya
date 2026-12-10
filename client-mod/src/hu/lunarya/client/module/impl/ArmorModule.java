package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Setting;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

/** A felvett páncél és a kézben lévő tárgy tartóssággal. */
public final class ArmorModule extends HudModule {
    private static final EquipmentSlot[] ARMOR = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS,
            EquipmentSlot.FEET};
    private static final int ROW = 17;

    public final Setting.Choice layout = add(new Setting.Choice("layout", "Elrendezés", 0, "Függőleges", "Vízszintes"));
    public final Setting.Choice durability = add(new Setting.Choice("durability", "Tartósság", 0, "Szám", "Százalék",
            "Nincs"));
    public final Setting.Bool hand = add(new Setting.Bool("hand", "Kézben lévő tárgy", true));

    private List<ItemStack> sample;

    public ArmorModule() {
        super("armor", "Páncél", "A páncélod és a fegyvered tartóssága.", Category.HUD, Items.DIAMOND_CHESTPLATE, true,
                false, 2, 4, 1, 0);
    }

    private List<ItemStack> items(boolean editing) {
        List<ItemStack> out = new ArrayList<>();
        LocalPlayer p = mc().player;
        if (p != null) {
            for (EquipmentSlot s : ARMOR) {
                ItemStack st = p.getItemBySlot(s);
                if (!st.isEmpty()) {
                    out.add(st);
                }
            }
            if (hand.on() && !p.getMainHandItem().isEmpty()) {
                out.add(p.getMainHandItem());
            }
        }
        if (out.isEmpty() && editing && itemsReady(Items.DIAMOND_HELMET)) {
            if (sample == null) {
                sample = List.of(new ItemStack(Items.DIAMOND_HELMET), new ItemStack(Items.DIAMOND_CHESTPLATE),
                        new ItemStack(Items.DIAMOND_LEGGINGS), new ItemStack(Items.DIAMOND_BOOTS),
                        new ItemStack(Items.DIAMOND_SWORD));
            }
            return hand.on() ? sample : sample.subList(0, 4);
        }
        return out;
    }

    private String text(ItemStack st) {
        if (st.isDamageableItem() && durability.index() != 2) {
            int left = st.getMaxDamage() - st.getDamageValue();
            return durability.index() == 1 ? Math.round(left * 100f / st.getMaxDamage()) + "%" : String.valueOf(left);
        }
        return st.getCount() > 1 ? String.valueOf(st.getCount()) : "";
    }

    private static int color(ItemStack st) {
        if (!st.isDamageableItem()) {
            return 0xFFFFFFFF;
        }
        float f = 1f - st.getDamageValue() / (float) st.getMaxDamage();
        return f > 0.6f ? 0xFF86EFAC : f > 0.3f ? 0xFFFCD34D : 0xFFF87171;
    }

    private int cell(ItemStack st) {
        String t = text(st);
        return 16 + (t.isEmpty() ? 0 : 3 + HudFont.width(t));
    }

    @Override
    public int width(boolean editing) {
        List<ItemStack> list = items(editing);
        if (list.isEmpty()) {
            return 0;
        }
        int w = 0;
        for (ItemStack st : list) {
            w = layout.index() == 0 ? Math.max(w, cell(st)) : w + cell(st) + 6;
        }
        return (layout.index() == 0 ? w : w - 6) + 6;
    }

    @Override
    public int height(boolean editing) {
        int n = items(editing).size();
        if (n == 0) {
            return 0;
        }
        return (layout.index() == 0 ? n * ROW - 1 : 16) + 6;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        box(g, w, h);
        boolean shadow = shadow(true);
        int x = 3;
        int y = 3;
        for (ItemStack st : items(editing)) {
            g.item(st, x, y);
            String t = text(st);
            if (!t.isEmpty()) {
                HudFont.draw(g, t, x + 19, y + 4, color(st), shadow);
            }
            if (layout.index() == 0) {
                y += ROW;
            } else {
                x += cell(st) + 6;
            }
        }
    }
}
