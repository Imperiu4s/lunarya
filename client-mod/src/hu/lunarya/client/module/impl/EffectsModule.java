package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Setting;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.Hud;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.item.Items;

/** Aktív bájitalhatások ikonnal, szinttel és hátralévő idővel. */
public final class EffectsModule extends HudModule {
    private static EffectsModule instance;
    private static final int ROW = 22;

    public final Setting.Bool hideVanilla = add(new Setting.Bool("hide_vanilla", "Gyári kijelző elrejtése", true));
    public final Setting.Bool names = add(new Setting.Bool("names", "Hatás neve", true));

    private List<MobEffectInstance> sample;

    public EffectsModule() {
        super("effects", "Hatások", "Bájitalhatások ikonnal és hátralévő idővel.", Category.HUD, Items.POTION, true,
                false, 2, 4, 0, 4);
        instance = this;
    }

    /** A HudMixin kérdezi: elrejtse-e a gyári hatáskijelzőt. */
    public static boolean hidesVanilla() {
        return instance != null && instance.isEnabled() && instance.hideVanilla.on();
    }

    private List<MobEffectInstance> effects(boolean editing) {
        LocalPlayer p = mc().player;
        List<MobEffectInstance> out = new ArrayList<>();
        if (p != null) {
            Collection<MobEffectInstance> active = p.getActiveEffects();
            out.addAll(active);
        }
        if (out.isEmpty() && editing) {
            if (sample == null) {
                sample = List.of(new MobEffectInstance(MobEffects.SPEED, 1800, 1),
                        new MobEffectInstance(MobEffects.STRENGTH, 900, 0));
            }
            return sample;
        }
        return out;
    }

    private String title(MobEffectInstance e) {
        String n = e.getEffect().value().getDisplayName().getString();
        int lvl = e.getAmplifier() + 1;
        if (lvl > 1) {
            n += " " + Component.translatable("enchantment.level." + lvl).getString();
        }
        return n;
    }

    private static String time(MobEffectInstance e) {
        if (e.isInfiniteDuration()) {
            return "∞";
        }
        int s = Math.max(0, e.getDuration() / 20);
        return s / 60 + ":" + String.format("%02d", s % 60);
    }

    @Override
    public int width(boolean editing) {
        List<MobEffectInstance> list = effects(editing);
        if (list.isEmpty()) {
            return 0;
        }
        int w = 0;
        for (MobEffectInstance e : list) {
            w = Math.max(w, names.on() ? Math.max(HudFont.width(title(e)), HudFont.width(time(e))) : HudFont.width(time(e)));
        }
        return 24 + w + 5;
    }

    @Override
    public int height(boolean editing) {
        int n = effects(editing).size();
        return n == 0 ? 0 : n * ROW + 2;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        box(g, w, h);
        int y = 2;
        boolean shadow = shadow(true);
        for (MobEffectInstance e : effects(editing)) {
            g.blitSprite(RenderPipelines.GUI_TEXTURED, Hud.getMobEffectSprite(e.getEffect()), 3, y + 2, 18, 18);
            boolean ending = !e.isInfiniteDuration() && e.getDuration() < 200;
            int timeColor = ending ? 0xFFF87171 : 0xFFB9B4E6;
            if (names.on()) {
                // a sima betű ékezetei és alsó szárai miatt egy kicsit több hely kell a két sor közé
                HudFont.draw(g, title(e), 24, y + 1.5f, textColor(0f), shadow);
                HudFont.draw(g, time(e), 24, y + 12.5f, timeColor, shadow);
            } else {
                HudFont.draw(g, time(e), 24, y + 7, timeColor, shadow);
            }
            y += ROW;
        }
    }
}
