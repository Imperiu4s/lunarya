package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.gui.Draw;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Setting;
import java.util.Locale;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Options;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.util.Util;
import net.minecraft.world.item.Items;
import org.joml.Matrix3x2fStack;

/** W A S D, egérgombok CPS-sel és szóköz, lenyomáskor kiemelve. */
public final class KeystrokesModule extends HudModule {
    private static final int K = 22;
    private static final int GAP = 2;
    private static final int SPACE_H = 11;

    public final Setting.Bool mouse = add(new Setting.Bool("mouse", "Egérgombok", true));
    public final Setting.Bool cps = add(new Setting.Bool("cps", "CPS az egérgombokon", true));
    public final Setting.Bool space = add(new Setting.Bool("space", "Szóköz", true));

    private final float[] anim = new float[7];
    private long lastFrame;

    public KeystrokesModule() {
        super("keystrokes", "Billentyűk", "WASD, egérgombok és szóköz lenyomása.", Category.HUD, Items.STONE_BUTTON,
                true, true, 0, 4, 0, 61);
    }

    @Override
    public int width(boolean editing) {
        return K * 3 + GAP * 2;
    }

    @Override
    public int height(boolean editing) {
        int h = K * 2 + GAP;
        if (mouse.on()) {
            h += GAP + K;
        }
        if (space.on()) {
            h += GAP + SPACE_H;
        }
        return h;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        Options o = mc().options;
        KeyMapping[] keys = {o.keyUp, o.keyLeft, o.keyDown, o.keyRight, o.keyAttack, o.keyUse, o.keyJump};
        long now = Util.getMillis();
        float dt = lastFrame == 0 ? 0f : Math.min(0.1f, (now - lastFrame) / 1000f);
        lastFrame = now;
        for (int i = 0; i < keys.length; i++) {
            float target = keys[i].isDown() ? 1f : 0f;
            anim[i] += (target - anim[i]) * Math.min(1f, dt * 18f);
        }

        int y = 0;
        key(g, K + GAP, y, K, K, label(keys[0]), null, anim[0]);
        y += K + GAP;
        key(g, 0, y, K, K, label(keys[1]), null, anim[1]);
        key(g, K + GAP, y, K, K, label(keys[2]), null, anim[2]);
        key(g, (K + GAP) * 2, y, K, K, label(keys[3]), null, anim[3]);
        y += K + GAP;
        if (mouse.on()) {
            int half = (w - GAP) / 2;
            boolean showCps = cps.on();
            key(g, 0, y, half, K, "BAL", showCps ? CpsModule.left() + " CPS" : null, anim[4]);
            key(g, half + GAP, y, w - half - GAP, K, "JOBB", showCps ? CpsModule.right() + " CPS" : null, anim[5]);
            y += K + GAP;
        }
        if (space.on()) {
            float t = anim[6];
            Draw.round(g, 0, y, w, SPACE_H, radius.i(), bg(t));
            if (border.on()) {
                Draw.outline(g, 0, y, w, SPACE_H, radius.i(), Draw.alpha(textColor(0f), 0.9f));
            }
            int c = fg(t);
            int lw = w / 3;
            g.fill((w - lw) / 2, y + SPACE_H / 2, (w + lw) / 2, y + SPACE_H / 2 + 1, c);
        }
    }

    private int bg(float t) {
        int idle = background.on() ? bgArgb() : 0x40000000;
        return Draw.lerp(idle, 0xE6C9C4FF, t);
    }

    private int fg(float t) {
        return Draw.lerp(textColor(0f), Draw.DARK_TEXT, t);
    }

    private void key(GuiGraphicsExtractor g, int x, int y, int w, int h, String label, String sub, float t) {
        Draw.round(g, x, y, w, h, radius.i(), bg(t));
        if (border.on()) {
            Draw.outline(g, x, y, w, h, radius.i(), Draw.alpha(textColor(0f), 0.9f));
        }
        int c = fg(t);
        boolean shadow = t < 0.5f && shadow(!background.on());
        if (sub == null) {
            HudFont.drawCentered(g, label, x + w / 2, y + (h - 8) / 2, c, shadow);
            return;
        }
        HudFont.drawCentered(g, label, x + w / 2, y + 3, c, shadow);
        Matrix3x2fStack pose = g.pose();
        pose.pushMatrix();
        pose.translate(x + w / 2f, y + 13.5f);
        pose.scale(0.75f, 0.75f);
        HudFont.drawCentered(g, sub, 0, 0, Draw.alpha(c, 0.85f), false);
        pose.popMatrix();
    }

    private static String label(KeyMapping k) {
        String s = k.getTranslatedKeyMessage().getString().toUpperCase(Locale.ROOT);
        return s.length() > 3 ? s.substring(0, 3) : s;
    }
}
