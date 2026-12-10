package hu.lunarya.client.module.impl;

import com.mojang.blaze3d.platform.InputConstants;
import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.TextHudModule;
import java.util.ArrayDeque;
import net.minecraft.util.Util;
import net.minecraft.world.item.Items;

/** Kattintás per másodperc; a számlálót a MouseHandler mixin táplálja. */
public final class CpsModule extends TextHudModule {
    private static final ArrayDeque<Long> LEFT = new ArrayDeque<>();
    private static final ArrayDeque<Long> RIGHT = new ArrayDeque<>();

    public final Setting.Bool showRight = add(new Setting.Bool("right", "Jobb klikk is", true));

    public CpsModule() {
        super("cps", "CPS", "Kattintás per másodperc (bal | jobb).", Items.STONE_BUTTON, true, 0, 4, 0, 23);
    }

    /** Egérgomb lenyomása a játékban (InputConstants.MOUSE_BUTTON_*). */
    public static void click(int button) {
        long now = Util.getMillis();
        if (button == InputConstants.MOUSE_BUTTON_LEFT) {
            LEFT.addLast(now);
        } else if (button == InputConstants.MOUSE_BUTTON_RIGHT) {
            RIGHT.addLast(now);
        }
    }

    public static int left() {
        return count(LEFT);
    }

    public static int right() {
        return count(RIGHT);
    }

    private static int count(ArrayDeque<Long> q) {
        long limit = Util.getMillis() - 1000L;
        while (!q.isEmpty() && q.peekFirst() < limit) {
            q.pollFirst();
        }
        return q.size();
    }

    @Override
    protected String label() {
        return "CPS";
    }

    @Override
    protected String value(boolean editing) {
        return showRight.on() ? left() + " | " + right() : String.valueOf(left());
    }

    @Override
    protected String template() {
        return showRight.on() ? "00 | 00" : "00";
    }
}
