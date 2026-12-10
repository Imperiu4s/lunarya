package hu.lunarya.client.module.impl;

import hu.lunarya.client.Keybinds;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.Setting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.Items;

/** Nagyítás (alapból C), görgővel állítható mértékkel és sima átmenettel. */
public final class ZoomModule extends Module {
    private static ZoomModule instance;

    public final Setting.Num strength = add(new Setting.Num("strength", "Nagyítás mértéke", 4.0, 1.5, 10.0, 0.5, "×"));
    public final Setting.Bool scroll = add(new Setting.Bool("scroll", "Görgővel állítható", true));
    public final Setting.Bool smooth = add(new Setting.Bool("smooth", "Sima átmenet", true));
    public final Setting.Bool slowMouse = add(new Setting.Bool("slow_mouse", "Lassabb egér nagyításkor", true));
    public final Setting.Bool cinematic = add(new Setting.Bool("cinematic", "Filmes kamera nagyításkor", false));

    private double current = 1.0;
    private double scrollMul = 1.0;
    private long lastNanos;
    private boolean wasZooming;
    private boolean savedSmooth;

    public ZoomModule() {
        super("zoom", "Nagyítás", "Tartsd lenyomva a C-t (az Irányításban átállítható).", Category.MECHANIC,
                Items.SPYGLASS, true);
        instance = this;
    }

    private boolean zooming() {
        Minecraft mc = mc();
        return isEnabled() && mc.player != null && mc.gui.screen() == null && Keybinds.ZOOM.isDown();
    }

    /** A Camera mixin hívja minden képkockán: a látószög a nagyítás arányában szűkül. */
    public static float applyFov(float fov) {
        ZoomModule z = instance;
        return z == null ? fov : z.fov(fov);
    }

    /** A MouseHandler mixin hívja: nagyítás közben lassabb egér. */
    public static double mouseFactor() {
        ZoomModule z = instance;
        if (z == null || !z.slowMouse.on() || z.current <= 1.0001) {
            return 1.0;
        }
        return 1.0 / z.current;
    }

    /** Görgetés nagyítás közben: a mértéket állítja; igaz, ha elnyeltük. */
    public static boolean onScroll(double amount) {
        ZoomModule z = instance;
        if (z == null || !z.zooming() || !z.scroll.on() || amount == 0) {
            return false;
        }
        double base = z.strength.get();
        double total = base * z.scrollMul * (amount > 0 ? 1.25 : 0.8);
        total = Math.max(1.1, Math.min(50.0, total));
        z.scrollMul = total / base;
        return true;
    }

    private float fov(float fov) {
        long now = System.nanoTime();
        double dt = lastNanos == 0 ? 0 : Math.min(0.1, (now - lastNanos) / 1e9);
        lastNanos = now;
        boolean z = zooming();
        if (z != wasZooming) {
            wasZooming = z;
            changed(z);
        }
        double target = z ? strength.get() * scrollMul : 1.0;
        if (smooth.on()) {
            current += (target - current) * (1 - Math.exp(-dt * 14));
            if (Math.abs(current - target) < 0.002) {
                current = target;
            }
        } else {
            current = target;
        }
        return current <= 1.0001 ? fov : (float) (fov / current);
    }

    private void changed(boolean zoomingNow) {
        Minecraft mc = mc();
        if (zoomingNow) {
            scrollMul = 1.0;
            if (cinematic.on()) {
                savedSmooth = mc.options.smoothCamera;
                mc.options.smoothCamera = true;
            }
        } else if (cinematic.on()) {
            mc.options.smoothCamera = savedSmooth;
        }
    }

    @Override
    protected void onDisable() {
        if (wasZooming && cinematic.on()) {
            mc().options.smoothCamera = savedSmooth;
        }
        wasZooming = false;
        current = 1.0;
    }
}
