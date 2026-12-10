package hu.lunarya.client.module.impl;

import hu.lunarya.client.Keybinds;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.Setting;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.util.Mth;
import net.minecraft.world.item.Items;

/**
 * Szabad nézelődés: a gomb nyomva tartása alatt a kamera körbenézhet, a karakter
 * iránya (és a mozgás) nem változik. Alapból Bal Alt, az Irányításban átállítható.
 */
public final class FreelookModule extends Module {
    private static FreelookModule instance;

    public final Setting.Choice mode = add(new Setting.Choice("mode", "Működés", 0, "Nyomva tartva", "Kapcsoló"));
    public final Setting.Bool thirdPerson = add(new Setting.Bool("third_person", "Harmadik személyű nézet", true));

    private boolean active;
    private boolean wasDown;
    private float yaw;
    private float pitch;
    private CameraType previous;

    public FreelookModule() {
        super("freelook", "Szabad nézelődés", "Tartsd lenyomva a Bal Altot, és nézz körül irányváltás nélkül.",
                Category.MECHANIC, Items.ENDER_EYE, true);
        instance = this;
    }

    @Override
    public void tick() {
        update();
    }

    @Override
    protected void onDisable() {
        stop();
    }

    private void update() {
        Minecraft mc = mc();
        LocalPlayer p = mc.player;
        boolean down = p != null && mc.gui.screen() == null && Keybinds.FREELOOK.isDown();
        boolean want = mode.index() == 1 ? (active ^ (down && !wasDown)) : down;
        wasDown = down;
        if (p == null) {
            want = false;
        }
        if (want && !active) {
            start(mc, p);
        } else if (!want && active) {
            stop();
        }
    }

    private void start(Minecraft mc, LocalPlayer p) {
        active = true;
        yaw = p.getYRot();
        pitch = p.getXRot();
        previous = mc.options.getCameraType();
        if (thirdPerson.on() && previous.isFirstPerson()) {
            mc.options.setCameraType(CameraType.THIRD_PERSON_BACK);
        }
    }

    private void stop() {
        if (!active) {
            return;
        }
        active = false;
        Minecraft mc = mc();
        if (previous != null && mc.options.getCameraType() != previous) {
            mc.options.setCameraType(previous);
        }
        previous = null;
    }

    /** A MouseHandler mixin hívja: igaz, ha az egérmozgást a szabad nézelődés kapta meg. */
    public static boolean turn(double dx, double dy) {
        FreelookModule m = instance;
        if (m == null || !m.active) {
            return false;
        }
        m.yaw += (float) dx * 0.15f;
        m.pitch = Mth.clamp(m.pitch + (float) dy * 0.15f, -90f, 90f);
        return true;
    }

    public static boolean active() {
        FreelookModule m = instance;
        return m != null && m.active;
    }

    public static float yaw(float vanilla) {
        return active() ? instance.yaw : vanilla;
    }

    public static float pitch(float vanilla) {
        return active() ? instance.pitch : vanilla;
    }
}
