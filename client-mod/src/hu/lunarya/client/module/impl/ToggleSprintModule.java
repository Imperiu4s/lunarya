package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Setting;
import net.minecraft.client.Options;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.world.item.Items;

/**
 * Futás (és opcionálisan lopakodás) rögzítése: egy lenyomás be, a következő ki.
 * A játék saját, jól bevált „Váltás” módját kapcsolja, és kiírja az állapotot.
 */
public final class ToggleSprintModule extends HudModule {
    private static final int PAD_X = 5;
    private static final int PAD_Y = 4;

    public final Setting.Bool sneak = add(new Setting.Bool("sneak", "Lopakodás rögzítése is", false));
    public final Setting.Bool hudText = add(new Setting.Bool("hud", "Állapot kiírása", true));

    public ToggleSprintModule() {
        super("togglesprint", "Futás rögzítése", "Egy gombnyomással bekapcsolva marad a futás.", Category.MECHANIC,
                Items.LEATHER_BOOTS, false, false, 0, 4, 2, 4);
        sneak.whenChanged(() -> {
            if (isEnabled()) {
                apply(true);
            }
        });
    }

    @Override
    protected void onEnable() {
        apply(true);
    }

    @Override
    protected void onLoaded() {
        apply(true);
    }

    @Override
    protected void onDisable() {
        apply(false);
    }

    private void apply(boolean on) {
        Options o = mc().options;
        if (o == null) {
            return;
        }
        o.toggleSprint().set(on);
        o.toggleCrouch().set(on && sneak.on());
        o.save();
    }

    private String text(boolean editing) {
        if (!hudText.on()) {
            return editing ? "[Futás (rögzítve)]" : null;
        }
        Options o = mc().options;
        LocalPlayer p = mc().player;
        if (p == null) {
            return editing ? "[Futás (rögzítve)]" : null;
        }
        if (o.toggleCrouch().get() && o.keyShift.isDown()) {
            return "[Lopakodás (rögzítve)]";
        }
        if (o.toggleSprint().get() && o.keySprint.isDown()) {
            return "[Futás (rögzítve)]";
        }
        if (p.isSprinting()) {
            return "[Futás]";
        }
        return editing ? "[Futás (rögzítve)]" : null;
    }

    @Override
    public int width(boolean editing) {
        String t = text(editing);
        return t == null ? 0 : HudFont.width(t) + PAD_X * 2;
    }

    @Override
    public int height(boolean editing) {
        return HudFont.LINE + PAD_Y * 2 - 1;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        String t = text(editing);
        if (t == null) {
            return;
        }
        box(g, w, h);
        HudFont.draw(g, t, PAD_X, PAD_Y, textColor(0f), shadow(!background.on()));
    }
}
