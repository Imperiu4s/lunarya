package hu.lunarya.client.gui;

import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.cursor.CursorTypes;
import hu.lunarya.client.LunaryaClient;
import hu.lunarya.client.gui.ui.Canvas;
import hu.lunarya.client.gui.ui.TextCache.Weight;
import hu.lunarya.client.module.ClientSettings;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.ModuleManager;
import hu.lunarya.client.module.Setting;
import hu.lunarya.client.module.impl.BlockHighlightModule;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.DoubleConsumer;
import java.util.function.DoubleSupplier;
import net.minecraft.client.Minecraft;
import net.minecraft.client.NarratorStatus;
import net.minecraft.client.OptionInstance;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.Mth;
import net.minecraft.util.Util;

/**
 * Első indítási varázsló: hang és nyelv, kinézet, a fontosabb modulok, a blokk-kiemelés,
 * a HUD-elemek, végül hogy mit hol találsz később. Minden változás azonnal érvényes;
 * a „Kihagyás” csak bezárja. A kliens beállításaiból bármikor újra megnyitható.
 */
public final class SetupScreen extends Screen {
    private static final String EMBLEM = "/assets/lunarya/textures/gui/emblem.png";
    private static final String[] STEPS = {"Üdvözlés", "Kinézet", "Modulok", "Blokk-kiemelés", "HUD", "Kész"};
    private static final String[] TITLES = {"Üdv a Lunarya Kliensben!", "Kinézet", "Hasznos modulok",
            "Blokk-kiemelés", "HUD-elemek", "Minden kész!"};
    private static final String[] SUBTITLES = {
            "Néhány lépésben beállítjuk a klienst. Bármit később is megváltoztathatsz.",
            "A kliens színe és mérete. A változást rögtön látod ezen az ablakon is.",
            "Kapcsold be, amit használni szeretnél. A modulmenüben további modulokat is találsz.",
            "A nézett blokk körvonala. Válassz egy kész stílust, vagy állítsd be magad.",
            "Mit mutasson a képernyő játék közben? A helyüket a HUD szerkesztőben állíthatod.",
            "Innen már csak játszani kell. Ezeket érdemes megjegyezni:"};
    /** A „Modulok” lépés kártyái (a modul azonosítójával). */
    private static final String[] MECHANICS = {"togglesprint", "zoom", "freelook", "fullbright", "low_fire",
            "nohurtcam", "nametags", "crosshair"};
    private static final String[] LANGS = {"hu_hu", "en_us"};
    private static final String[] LANG_NAMES = {"Magyar", "English"};
    private static final String[] GUI_SCALES = {"Auto", "1", "2", "3", "4"};

    private static final float W = 780f;
    private static final float H = 520f;
    private static final int WHITE = 0xFFFFFFFF;
    /** Egy beállítássor magassága és a sorok távolsága (tervezési egységben). */
    private static final float RH = 48f;
    private static final float STEP = 54f;

    private static int PANEL;
    private static int PANEL_RING;
    private static int TEXT;
    private static int DIM;
    private static int FAINT;
    private static int ACCENT;
    private static int ACCENT_HI;
    private static int ACCENT_TILE;
    private static int BUTTON;
    private static int BUTTON_HI;
    private static int TRACK_OFF;

    private static void retheme() {
        PANEL = T(0xF52A2166);
        PANEL_RING = T(0x2EC9C4FF);
        TEXT = T(0xFFF3F1FF);
        DIM = T(0xFFB8B2E6);
        FAINT = T(0xFF908AC8);
        ACCENT = T(0xFF8F87F1);
        ACCENT_HI = T(0xFFC9C4FF);
        ACCENT_TILE = T(0xFF7B72EE);
        BUTTON = T(0xFF6D64E8);
        BUTTON_HI = T(0xFF837AF5);
        TRACK_OFF = T(0xFF4A4190);
    }

    private static int T(int argb) {
        return Theme.t(argb);
    }

    @FunctionalInterface
    private interface Click {
        void run(int button, int mouseX);
    }

    private record Hit(int x, int y, int w, int h, Click action) {
        boolean contains(int px, int py) {
            return px >= x && py >= y && px < x + w && py < y + h;
        }
    }

    private final Screen parent;
    private final Canvas c = new Canvas();
    private final List<Hit> hits = new ArrayList<>();
    private final Map<String, Float> anims = new HashMap<>();
    private final ClientSettings cs = ClientSettings.get();
    private int step;
    private int lastStep;
    private long stepChanged;
    private int language;
    private long opened;
    private long lastFrame;
    private float dt;
    private float u = 1f;
    private int mx = -1;
    private int my = -1;
    private boolean wantHand;
    /** Húzott csúszka: beállító, bal szél, szélesség. */
    private DoubleConsumer dragSet;
    private int dragX;
    private int dragW;

    private SetupScreen(Screen parent) {
        super(Component.literal("Lunarya – első beállítás"));
        this.parent = parent;
        String lang = Minecraft.getInstance().options.languageCode;
        language = "en_us".equals(lang) ? 1 : 0;
    }

    /** Első indításkor a főmenü elé teszi a varázslót (egyébként a képernyőt adja vissza). */
    public static Screen wrapFirstRun(Screen next) {
        ModuleManager.get();
        if (ClientSettings.get().setupDone.on()) {
            return next;
        }
        return new SetupScreen(next);
    }

    /** Megnyitás a kliens beállításaiból (a végén oda tér vissza). */
    public static void open() {
        Minecraft mc = Minecraft.getInstance();
        mc.gui.setScreen(new SetupScreen(mc.gui.screen()));
    }

    @Override
    protected void init() {
        if (opened == 0) {
            opened = Util.getMillis();
            stepChanged = opened;
        }
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void onClose() {
        finish();
    }

    @Override
    public void removed() {
        Canvas.releaseCaches();
        super.removed();
    }

    private void go(int to) {
        to = Mth.clamp(to, 0, STEPS.length - 1);
        if (to == step) {
            return;
        }
        lastStep = step;
        step = to;
        stepChanged = Util.getMillis();
    }

    /** Vége (vagy kihagyás): megjegyezzük, mentünk, és ha kellett, nyelvet váltunk. */
    private void finish() {
        cs.setupDone.set(true);
        ModuleManager.markDirty();
        ModuleManager.get().save();
        Minecraft mc = minecraft != null ? minecraft : Minecraft.getInstance();
        mc.options.save();
        mc.gui.setScreen(parent);
        String code = LANGS[language];
        if (!code.equals(mc.options.languageCode)) {
            mc.options.languageCode = code;
            mc.getLanguageManager().setSelected(code);
            mc.options.save();
            mc.reloadResourcePacks();
        }
    }

    // ── Segédek ──────────────────────────────────────────────────────

    private int d(float v) {
        return Math.round(v * u);
    }

    private float fs(float v) {
        return v * u;
    }

    private int hair() {
        return Math.max(1, Math.round(u * 0.8f));
    }

    private boolean hover(int x, int y, int w, int h) {
        return dragSet == null && mx >= x && my >= y && mx < x + w && my < y + h;
    }

    private boolean hit(int x, int y, int w, int h, Click action) {
        hits.add(new Hit(x, y, w, h, action));
        boolean hov = hover(x, y, w, h);
        wantHand |= hov;
        return hov;
    }

    private float anim(String key, boolean on, float speed) {
        float target = on ? 1f : 0f;
        if (!cs.animations.on()) {
            anims.put(key, target);
            return target;
        }
        Float cur = anims.get(key);
        float v = cur == null ? target : cur;
        v += (target - v) * (1f - (float) Math.exp(-dt * speed));
        if (Math.abs(target - v) < 0.002f) {
            v = target;
        }
        anims.put(key, v);
        return v;
    }

    private static int lerp(int a, int b, float t) {
        return Draw.lerp(a, b, t);
    }

    private static int mul(int argb, float f) {
        return Draw.alpha(argb, f);
    }

    private void updateMouse() {
        var w = minecraft.getWindow();
        double sx = (double) w.getWidth() / Math.max(1, w.getScreenWidth());
        double sy = (double) w.getHeight() / Math.max(1, w.getScreenHeight());
        mx = (int) Math.floor(minecraft.mouseHandler.xpos() * sx);
        my = (int) Math.floor(minecraft.mouseHandler.ypos() * sy);
    }

    private void clickSound() {
        if (cs.clickSound.on()) {
            minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0f));
        }
    }

    // ── Rajzolás ─────────────────────────────────────────────────────

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        super.extractRenderState(g, mouseX, mouseY, partialTick);
        long now = Util.getNanos();
        dt = lastFrame == 0 ? 0.016f : Math.min(0.1f, (now - lastFrame) / 1e9f);
        lastFrame = now;
        updateMouse();
        hits.clear();
        wantHand = false;
        c.begin(g);
        try {
            draw();
        } finally {
            c.end();
        }
        if (dragSet != null) {
            g.requestCursor(CursorTypes.RESIZE_EW);
        } else if (wantHand) {
            g.requestCursor(CursorTypes.POINTING_HAND);
        }
    }

    private void draw() {
        retheme();
        int sw = c.width();
        int sh = c.height();
        float fit = Math.min((sw - 24f) / W, (sh - 24f) / H);
        float pref = Math.max(1f, Math.min(sw / 1180f, sh / 700f));
        u = Math.max(0.45f, Math.min(fit, pref * cs.menuScale.f()));
        boolean animate = cs.animations.on();

        float t = animate ? Mth.clamp((Util.getMillis() - opened) / 280f, 0f, 1f) : 1f;
        float ease = 1f - (1f - t) * (1f - t) * (1f - t);
        int pw = d(W);
        int ph = d(H);
        int px = (sw - pw) / 2;
        int py = (sh - ph) / 2 + Math.round((1f - ease) * d(16));

        c.setAlpha(ease);
        c.gradient(0, 0, sw, sh, T(0x501A1240), T(0x901A1240));
        c.shadow(px, py, pw, ph, d(20), d(34), 0xA0000000);
        c.round(px, py, pw, ph, d(20), PANEL);
        c.ring(px, py, pw, ph, d(20), hair(), PANEL_RING);

        // fejléc: márka és a lépés száma
        int pad = d(30);
        int es = d(30);
        c.image(EMBLEM, px + pad, py + d(22), es, es, WHITE);
        c.text("LUNARYA", px + pad + es + d(10), py + d(36), fs(13.5f), Weight.BLACK, TEXT);
        c.text("Első beállítás", px + pad + es + d(10), py + d(49), fs(10.5f), Weight.REGULAR, FAINT);
        String counter = (step + 1) + " / " + STEPS.length + "  ·  " + STEPS[step];
        c.textRight(counter, px + pw - pad, py + d(37), fs(11.5f), Weight.SEMIBOLD, DIM);

        // a lépés tartalma, rövid csúszással
        float st = animate ? Mth.clamp((Util.getMillis() - stepChanged) / 220f, 0f, 1f) : 1f;
        float sease = 1f - (1f - st) * (1f - st) * (1f - st);
        int dir = step >= lastStep ? 1 : -1;
        int slide = Math.round((1f - sease) * d(28)) * dir;
        c.setAlpha(ease * sease);
        int cx = px + pad + slide;
        int cw = pw - 2 * pad;
        int top = py + d(74);
        c.text(TITLES[step], cx, top + d(20), fs(24f), Weight.BOLD, TEXT);
        c.text(SUBTITLES[step], cx, top + d(42), fs(12f), Weight.REGULAR, DIM);
        int body = top + d(60);
        int bottom = py + ph - d(76);
        switch (step) {
            case 0 -> welcome(cx, body, cw, bottom);
            case 1 -> looks(cx, body, cw, bottom);
            case 2 -> mechanics(cx, body, cw, bottom);
            case 3 -> highlight(cx, body, cw, bottom);
            case 4 -> hud(cx, body, cw, bottom);
            default -> done(cx, body, cw, bottom);
        }
        c.setAlpha(ease);

        footer(px, py + ph - d(64), pw, pad);
    }

    private void footer(int px, int fy, int pw, int pad) {
        c.fill(px + pad, fy, pw - 2 * pad, hair(), 0x14FFFFFF);
        int by = fy + d(16);
        int bh = d(38);

        // lépésjelző (kattintható)
        int dx = px + pad;
        float dcy = by + bh / 2f;
        for (int i = 0; i < STEPS.length; i++) {
            int idx = i;
            float a = anim("dot" + i, i == step, 14);
            int w = Math.round(d(8) + a * d(18));
            int h = d(8);
            boolean hv = hit(dx - d(3), by, w + d(6), bh, (b, x) -> go(idx));
            int col = i == step ? ACCENT : i < step ? mul(ACCENT, 0.55f) : hv ? 0x40FFFFFF : 0x24FFFFFF;
            c.round(dx, Math.round(dcy - h / 2f), w, h, h / 2, col);
            dx += w + d(7);
        }

        // gombok jobbról balra
        int right = px + pw - pad;
        boolean last = step == STEPS.length - 1;
        int nw = primaryButton(last ? "Kezdjük!" : "Tovább", last ? "check" : "chevron_right", right, by, bh,
                () -> {
                    if (last) {
                        finish();
                    } else {
                        go(step + 1);
                    }
                });
        right -= nw + d(10);
        if (step > 0) {
            int bw = secondaryButton("Vissza", "chevron_left", right, by, bh, () -> go(step - 1));
            right -= bw + d(10);
        }
        if (!last) {
            String skip = "Kihagyás";
            float lw = Canvas.textWidth(skip, fs(12f), Weight.SEMIBOLD);
            int sw = Math.round(lw + d(24));
            int sx = right - sw;
            boolean hs = hit(sx, by, sw, bh, (b, x) -> finish());
            float ha = anim("skip", hs, 16);
            c.textCenter(skip, sx + sw / 2f, by + bh / 2f, fs(12f), Weight.SEMIBOLD, lerp(FAINT, TEXT, ha));
        }
    }

    private int primaryButton(String label, String icon, int right, int y, int h, Runnable action) {
        int is = d(15);
        float lw = Canvas.textWidth(label, fs(12.5f), Weight.SEMIBOLD);
        int w = Math.max(d(120), Math.round(d(20) + lw + d(8) + is + d(18)));
        int x = right - w;
        boolean hv = hit(x, y, w, h, (b, px) -> action.run());
        float ha = anim("p" + label, hv, 16);
        c.shadow(x, y, w, h, d(11), d(12), mul(T(0x8C6D64E8), 0.35f + 0.65f * ha));
        c.round(x, y, w, h, d(11), lerp(BUTTON, BUTTON_HI, ha));
        float gx = x + (w - (lw + d(8) + is)) / 2f;
        c.textMid(label, gx, y + h / 2f, fs(12.5f), Weight.SEMIBOLD, WHITE);
        c.iconMid(icon, gx + lw + d(8) + is / 2f + Math.round(ha * d(2)), y + h / 2f, is, WHITE);
        return w;
    }

    private int secondaryButton(String label, String icon, int right, int y, int h, Runnable action) {
        int is = d(15);
        float lw = Canvas.textWidth(label, fs(12.5f), Weight.SEMIBOLD);
        int w = Math.round(d(16) + is + d(8) + lw + d(20));
        int x = right - w;
        boolean hv = hit(x, y, w, h, (b, px) -> action.run());
        float ha = anim("s" + label, hv, 16);
        c.round(x, y, w, h, d(11), lerp(0x0FFFFFFF, 0x1CFFFFFF, ha));
        c.ring(x, y, w, h, d(11), hair(), lerp(0x14FFFFFF, T(0x668F87F1), ha));
        int col = lerp(DIM, TEXT, ha);
        c.iconMid(icon, x + d(16) + is / 2f, y + h / 2f, is, col);
        c.textMid(label, x + d(16) + is + d(8), y + h / 2f, fs(12.5f), Weight.SEMIBOLD, col);
        return w;
    }

    private void toggle(int x, int y, int w, int h, float e) {
        c.round(x, y, w, h, h / 2, lerp(TRACK_OFF, ACCENT, e));
        int pad = Math.max(2, d(3));
        int ks = h - 2 * pad;
        int kx = Math.round(x + pad + (w - 2 * pad - ks) * e);
        c.shadow(kx, y + pad, ks, ks, ks / 2, Math.max(1, d(3)), 0x55000000);
        c.round(kx, y + pad, ks, ks, ks / 2, lerp(0xFFD9D5F5, WHITE, e));
    }

    /** Beállítássor kerettel; visszaadja a magasságát. A jobb oldali vezérlőt a hívó rajzolja. */
    private float row(String key, String label, String hint, int x, int y, int w, int h) {
        boolean hv = hover(x, y, w, h);
        float a = anim("row" + key, hv, 16);
        c.round(x, y, w, h, d(12), lerp(0x09FFFFFF, 0x10FFFFFF, a));
        float cy = y + h / 2f;
        if (hint == null) {
            c.textMid(label, x + d(18), cy, fs(13f), Weight.SEMIBOLD, TEXT);
        } else {
            c.text(label, x + d(18), cy - d(1), fs(13f), Weight.SEMIBOLD, TEXT);
            c.text(hint, x + d(18), cy + d(14), fs(10.5f), Weight.REGULAR, FAINT);
        }
        return cy;
    }

    private void boolRow(String key, String label, String hint, boolean on, Runnable flip, int x, int y, int w) {
        int h = d(RH);
        float cy = row(key, label, hint, x, y, w, h);
        hit(x, y, w, h, (b, px) -> flip.run());
        int tw = d(40);
        int th = d(22);
        toggle(x + w - d(18) - tw, Math.round(cy - th / 2f), tw, th, anim("t" + key, on, 14));
    }

    private void sliderRow(String key, String label, String value, DoubleSupplier get, DoubleConsumer set, int x,
            int y, int w) {
        int h = d(RH);
        float cy = row(key, label, null, x, y, w, h);
        int right = x + w - d(18);
        int vw = d(60);
        int vh = d(28);
        c.round(right - vw, Math.round(cy - vh / 2f), vw, vh, d(8), 0x12FFFFFF);
        c.textCenter(value, right - vw / 2f, cy, fs(11.5f), Weight.SEMIBOLD, TEXT);
        int tr = right - vw - d(18);
        int tl = tr - d(220);
        int trackW = tr - tl;
        boolean active = dragSet == set;
        boolean hs = hit(tl - d(10), y, trackW + d(20), h, (b, px) -> {
            dragSet = set;
            dragX = tl;
            dragW = trackW;
            set.accept(Mth.clamp((double) (px - tl) / trackW, 0, 1));
        });
        float ha = anim("sl" + key, hs || active, 16);
        int trh = Math.max(2, d(6));
        int ty = Math.round(cy - trh / 2f);
        float f = (float) Mth.clamp(get.getAsDouble(), 0, 1);
        int kx = Math.round(tl + trackW * f);
        c.round(tl, ty, trackW, trh, trh / 2, TRACK_OFF);
        c.round(tl, ty, Math.max(trh, kx - tl), trh, trh / 2, ACCENT);
        int kr = d(8) + Math.round(ha * d(1.5f));
        if (ha > 0.01f) {
            c.circle(kx, cy, kr + d(5), mul(T(0x408F87F1), ha));
        }
        c.shadow(kx - kr, Math.round(cy - kr), kr * 2, kr * 2, kr, Math.max(1, d(3)), 0x60000000);
        c.circle(kx, cy, kr, WHITE);
    }

    /** Szegmentált választó a sor jobb oldalán. */
    private void segmentRow(String key, String label, String[] options, int selected, java.util.function.IntConsumer pick,
            int x, int y, int w) {
        int h = d(RH);
        float cy = row(key, label, null, x, y, w, h);
        int right = x + w - d(18);
        int sh = d(32);
        int[] widths = new int[options.length];
        int total = d(6);
        for (int i = 0; i < options.length; i++) {
            widths[i] = Math.max(d(46), Math.round(Canvas.textWidth(options[i], fs(12f), Weight.SEMIBOLD) + d(24)));
            total += widths[i];
        }
        int sx = right - total;
        int sy = Math.round(cy - sh / 2f);
        c.round(sx, sy, total, sh, d(9), 0x12FFFFFF);
        int ox = sx + d(3);
        for (int i = 0; i < options.length; i++) {
            int idx = i;
            boolean hv = hit(ox, sy + d(3), widths[i], sh - d(6), (b, px) -> pick.accept(idx));
            float a = anim("seg" + key + i, i == selected, 16);
            float ha = anim("segh" + key + i, hv, 16);
            if (a > 0.01f) {
                c.round(ox, sy + d(3), widths[i], sh - d(6), d(7), mul(ACCENT_TILE, a));
            } else if (ha > 0.01f) {
                c.round(ox, sy + d(3), widths[i], sh - d(6), d(7), mul(0x14FFFFFF, ha));
            }
            c.textCenter(options[i], ox + widths[i] / 2f, cy, fs(12f), Weight.SEMIBOLD, lerp(DIM, WHITE,
                    Math.max(a, ha * 0.6f)));
            ox += widths[i];
        }
    }

    /** Modulkártya kapcsolóval (a „Modulok” és a „HUD” lépésben). */
    private void moduleCard(Module m, int x, int y, int w, int h, boolean showDesc) {
        boolean on = m.isEnabled();
        boolean hv = hit(x, y, w, h, (b, px) -> m.toggle());
        float ha = anim("card" + m.id, hv, 16);
        float e = anim("on" + m.id, on, 13);
        c.round(x, y, w, h, d(13), lerp(0x0AFFFFFF, 0x13FFFFFF, ha));
        c.ring(x, y, w, h, d(13), hair(), lerp(lerp(0x12FFFFFF, 0x24FFFFFF, ha), T(0x8C8F87F1), e));
        int ts = Math.min(d(36), h - d(10));
        int tx = x + d(12);
        float cy = y + h / 2f;
        int ty = Math.round(cy - ts / 2f);
        if (e > 0.01f) {
            c.shadow(tx, ty, ts, ts, d(10), d(10), mul(T(0x707B72EE), e));
        }
        c.round(tx, ty, ts, ts, d(10), lerp(0x14FFFFFF, ACCENT_TILE, e));
        c.iconMid(m.id, tx + ts / 2f, cy, Math.round(ts * 0.53f), lerp(DIM, WHITE, e));
        int sw = d(36);
        int sh = d(20);
        toggle(x + w - d(12) - sw, Math.round(cy - sh / 2f), sw, sh, e);
        int textX = tx + ts + d(11);
        float maxW = x + w - d(12) - sw - d(10) - textX;
        if (showDesc) {
            c.text(Canvas.ellipsize(m.name, maxW, fs(13f), Weight.SEMIBOLD), textX, cy - d(1), fs(13f),
                    Weight.SEMIBOLD, TEXT);
            c.text(Canvas.ellipsize(m.description, maxW, fs(10.5f), Weight.REGULAR), textX, cy + d(14), fs(10.5f),
                    Weight.REGULAR, FAINT);
        } else {
            c.textMid(Canvas.ellipsize(m.name, maxW, fs(12.5f), Weight.SEMIBOLD), textX, cy, fs(12.5f),
                    Weight.SEMIBOLD, TEXT);
        }
    }

    // ── A lépések ────────────────────────────────────────────────────

    private void welcome(int x, int y, int w, int bottom) {
        // bal oldalt a címer, finom ragyogással
        int lw = d(220);
        int es = d(128);
        int ex = x + (lw - es) / 2;
        int ey = y + (bottom - y - es) / 2 - d(14);
        float pulse = cs.animations.on() ? 0.75f + 0.25f * (float) Math.sin(Util.getMillis() / 900.0) : 1f;
        c.circle(ex + es / 2f, ey + es / 2f, Math.round(es * 0.62f), mul(T(0x338F87F1), pulse));
        c.image(EMBLEM, ex, ey, es, es, WHITE);
        c.textCenter("Készítők: " + String.join(" és ", LunaryaClient.AUTHORS), x + lw / 2f, ey + es + d(26),
                fs(11f), Weight.REGULAR, FAINT);

        int rx = x + lw + d(20);
        int rw = w - lw - d(20);
        int ry = y;
        Minecraft mc = minecraft;
        segmentRow("lang", "Nyelv", LANG_NAMES, language, i -> language = i, rx, ry, rw);
        ry += d(STEP);
        OptionInstance<Double> master = mc.options.getSoundSourceOptionInstance(SoundSource.MASTER);
        sliderRow("master", "Összhangerő", Math.round(master.get() * 100) + "%", master::get, master::set, rx, ry,
                rw);
        ry += d(STEP);
        OptionInstance<Double> music = mc.options.getSoundSourceOptionInstance(SoundSource.MUSIC);
        sliderRow("music", "Zene", Math.round(music.get() * 100) + "%", music::get, music::set, rx, ry, rw);
        ry += d(STEP);
        boolean narrator = mc.options.narrator().get() != NarratorStatus.OFF;
        boolRow("narrator", "Narrátor", "Felolvassa a menüket és a csevegést.", narrator,
                () -> mc.options.narrator().set(narrator ? NarratorStatus.OFF : NarratorStatus.ALL), rx, ry, rw);
        ry += d(STEP);
        boolRow("motion", "Animációk", "Kikapcsolva a menük nem mozognak (csökkentett mozgás).",
                cs.animations.on(), () -> {
                    cs.animations.set(!cs.animations.on());
                    ModuleManager.markDirty();
                }, rx, ry, rw);
    }

    private void looks(int x, int y, int w, int bottom) {
        // színminták
        int h = d(66);
        float rh = anim("rowaccent", hover(x, y, w, h), 16);
        c.round(x, y, w, h, d(12), lerp(0x09FFFFFF, 0x10FFFFFF, rh));
        c.text("Kliens színe", x + d(18), y + d(21), fs(13f), Weight.SEMIBOLD, TEXT);
        int n = Theme.NAMES.length - 1;
        int sz = d(26);
        int gap = d(12);
        int sx = x + d(18);
        int sy = y + d(31);
        for (int i = 0; i < n; i++) {
            int idx = i;
            int col = Theme.preview(i, 0f);
            boolean sel = cs.accent.index() == i;
            boolean hv = hit(sx - d(3), sy - d(3), sz + d(6), sz + d(6), (b, px) -> {
                cs.accent.set(idx);
                ModuleManager.markDirty();
            });
            float a = anim("acc" + i, sel, 16);
            float ha = anim("acch" + i, hv, 16);
            if (a > 0.01f) {
                c.ring(sx - d(4), sy - d(4), sz + d(8), sz + d(8), (sz + d(8)) / 2, Math.max(2, d(2)), mul(WHITE, a));

            }
            int r = Math.round(sz / 2f + ha * d(1.5f));
            c.circle(sx + sz / 2f, sy + sz / 2f, r, col);
            if (a > 0.5f) {
                c.iconMid("check", sx + sz / 2f, sy + sz / 2f, d(15), WHITE);
            }
            sx += sz + gap;
        }
        c.textRight(Theme.NAMES[Math.min(cs.accent.index(), Theme.NAMES.length - 1)], x + w - d(18), y + d(16.5f),
                fs(11.5f), Weight.SEMIBOLD, ACCENT_HI);
        int ry = y + h + d(8);

        boolRow("blur", "Háttér elmosása a menükben", null, cs.blur.on(), () -> {
            cs.blur.set(!cs.blur.on());
            ModuleManager.markDirty();
        }, x, ry, w);
        ry += d(STEP);
        Setting.Num ms = cs.menuScale;
        sliderRow("menuscale", "Menük mérete", ms.display(), ms::fraction, v -> {
            ms.setFraction(v);
            ModuleManager.markDirty();
        }, x, ry, w);
        ry += d(STEP);
        OptionInstance<Integer> gs = minecraft.options.guiScale();
        int cur = Mth.clamp(gs.get(), 0, GUI_SCALES.length - 1);
        segmentRow("gui", "Minecraft felület mérete", GUI_SCALES, cur, i -> gs.set(i), x, ry, w);
        ry += d(STEP);
        segmentRow("font", "HUD betűtípus", new String[] {"Modern", "Minecraft"}, cs.hudFont.index(), i -> {
            cs.hudFont.set(i);
            ModuleManager.markDirty();
        }, x, ry, w);
    }

    private void mechanics(int x, int y, int w, int bottom) {
        List<Module> list = new ArrayList<>();
        for (String id : MECHANICS) {
            Module m = ModuleManager.get().byId(id);
            if (m != null) {
                list.add(m);
            }
        }
        int cols = 2;
        int gap = d(12);
        int cw = (w - gap) / cols;
        int ch = d(62);
        for (int i = 0; i < list.size(); i++) {
            int cx = x + (i % cols) * (cw + gap);
            int cy = y + (i / cols) * (ch + gap);
            if (cy + ch > bottom) {
                break;
            }
            moduleCard(list.get(i), cx, cy, cw, ch, true);
        }
    }

    private void highlight(int x, int y, int w, int bottom) {
        BlockHighlightModule m = (BlockHighlightModule) ModuleManager.get().byId("block_highlight");
        if (m == null) {
            return;
        }
        // előnézet: egy fűblokk a választott körvonallal
        int pw = d(230);
        int ph = bottom - y;
        c.round(x, y, pw, ph, d(14), 0x0CFFFFFF);
        int bs = d(112);
        int bx = x + (pw - bs) / 2;
        int by = y + (ph - bs) / 2 - d(10);
        grassBlock(bx, by, bs);
        int col;
        int thick;
        if (m.isEnabled()) {
            col = BlockHighlightModule.color(0);
            thick = Math.max(1, Math.round(BlockHighlightModule.width(1f) * d(2)));
        } else {
            col = 0x66000000;
            thick = Math.max(1, d(2));
        }
        int o = d(3);
        c.ring(bx - o - thick, by - o - thick, bs + 2 * (o + thick), bs + 2 * (o + thick), d(2), thick, col);
        c.textCenter("Előnézet", x + pw / 2f, y + ph - d(20), fs(10.5f), Weight.SEMIBOLD, FAINT);

        int rx = x + pw + d(18);
        int rw = w - pw - d(18);
        // kész stílusok
        String[] names = {"Klasszikus", "Lunarya", "Feltűnő", "Szivárvány"};
        int preset = presetOf(m);
        int gap = d(8);
        int chw = (rw - 3 * gap) / 4;
        int chh = d(44);
        for (int i = 0; i < names.length; i++) {
            int idx = i;
            int cx = rx + i * (chw + gap);
            boolean hv = hit(cx, y, chw, chh, (b, px) -> applyPreset(m, idx));
            float a = anim("hp" + i, preset == i, 16);
            float ha = anim("hph" + i, hv, 16);
            c.round(cx, y, chw, chh, d(11), lerp(lerp(0x0CFFFFFF, 0x16FFFFFF, ha), T(0x388F87F1), a));
            c.ring(cx, y, chw, chh, d(11), hair(), lerp(0x14FFFFFF, T(0xB38F87F1), a));
            c.textCenter(names[i], cx + chw / 2f, y + chh / 2f, fs(12f), Weight.SEMIBOLD, lerp(DIM, WHITE,
                    Math.max(a, ha * 0.6f)));
        }
        int ry = y + chh + d(12);
        if (!m.isEnabled()) {
            c.text("A Minecraft saját, vékony fekete körvonala.", rx + d(4), ry + d(16), fs(11.5f), Weight.REGULAR,
                    FAINT);
            return;
        }
        Setting.Choice color = m.color;
        segmentArrows("hcolor", "Szín", color.display(), () -> color.cycle(-1), () -> color.cycle(1), rx, ry, rw);
        ry += d(STEP);
        Setting.Num op = m.opacity;
        sliderRow("hop", "Átlátszatlanság", op.display(), op::fraction, v -> {
            op.setFraction(v);
            ModuleManager.markDirty();
        }, rx, ry, rw);
        ry += d(STEP);
        Setting.Num th = m.thickness;
        sliderRow("hth", "Vastagság", th.display(), th::fraction, v -> {
            th.setFraction(v);
            ModuleManager.markDirty();
        }, rx, ry, rw);
    }

    /** Választó nyilakkal (sok lehetőségnél, pl. színeknél). */
    private void segmentArrows(String key, String label, String value, Runnable prev, Runnable next, int x, int y,
            int w) {
        int h = d(RH);
        float cy = row(key, label, null, x, y, w, h);
        int sw = d(196);
        int sh = d(32);
        int sx = x + w - d(18) - sw;
        int sy = Math.round(cy - sh / 2f);
        int zone = d(34);
        boolean hl = hit(sx, sy, zone, sh, (b, px) -> {
            prev.run();
            ModuleManager.markDirty();
        });
        boolean hr = hit(sx + zone, sy, sw - zone, sh, (b, px) -> {
            if (b == InputConstants.MOUSE_BUTTON_RIGHT) {
                prev.run();
            } else {
                next.run();
            }
            ModuleManager.markDirty();
        });
        float ha = anim("ar" + key, hl || hr, 16);
        c.round(sx, sy, sw, sh, d(9), lerp(0x0FFFFFFF, 0x18FFFFFF, ha));
        c.ring(sx, sy, sw, sh, d(9), hair(), 0x14FFFFFF);
        c.iconMid("chevron_left", sx + zone / 2f, cy, d(13), hl ? TEXT : FAINT);
        c.iconMid("chevron_right", sx + sw - zone / 2f, cy, d(13), hr ? TEXT : FAINT);
        c.textCenter(Canvas.ellipsize(value, sw - 2 * zone - d(8), fs(12f), Weight.SEMIBOLD), sx + sw / 2f, cy,
                fs(12f), Weight.SEMIBOLD, TEXT);
    }

    private static int presetOf(BlockHighlightModule m) {
        if (!m.isEnabled()) {
            return 0;
        }
        int col = m.color.index();
        double th = m.thickness.get();
        if (col == 8) {
            return 3;
        }
        if (col == 0 && Math.abs(th - 1.5) < 0.01) {
            return 1;
        }
        if (col == 1 && Math.abs(th - 3.0) < 0.01) {
            return 2;
        }
        return -1;
    }

    private static void applyPreset(BlockHighlightModule m, int preset) {
        if (preset == 0) {
            m.setEnabled(false);
            return;
        }
        m.setEnabled(true);
        switch (preset) {
            case 1 -> {
                m.color.set(0);
                m.opacity.set(0.8);
                m.thickness.set(1.5);
            }
            case 2 -> {
                m.color.set(1);
                m.opacity.set(1.0);
                m.thickness.set(3.0);
            }
            default -> {
                m.color.set(8);
                m.opacity.set(1.0);
                m.thickness.set(2.0);
            }
        }
        ModuleManager.markDirty();
    }

    /** Egyszerű, lapos fűblokk (a blokk-kiemelés előnézetéhez). */
    private void grassBlock(int x, int y, int s) {
        int px = Math.max(1, s / 16);
        int dirt = 0xFF866043;
        int dirtDark = 0xFF6C4A32;
        int dirtLight = 0xFF9A7352;
        int grass = 0xFF6AA84F;
        int grassDark = 0xFF57913F;
        c.fill(x, y, s, s, dirt);
        // determinisztikus „zaj”, hogy textúrának hasson
        for (int i = 0; i < 16; i++) {
            for (int j = 0; j < 16; j++) {
                int hsh = (i * 73 + j * 151 + i * j * 7) % 11;
                int col = j < 4 || (j == 4 && hsh % 2 == 0) ? (hsh < 4 ? grassDark : grass)
                        : hsh < 2 ? dirtDark : hsh > 8 ? dirtLight : 0;
                if (col != 0) {
                    c.fill(x + i * px, y + j * px, px, px, col);
                }
            }
        }
    }

    private void hud(int x, int y, int w, int bottom) {
        List<HudModule> list = ModuleManager.get().hudModules();
        int cols = 3;
        int gap = d(8);
        int cw = (w - (cols - 1) * gap) / cols;
        int rows = (list.size() + cols - 1) / cols;
        int ch = Math.min(d(50), (bottom - y + gap) / Math.max(1, rows) - gap);
        for (int i = 0; i < list.size(); i++) {
            int cx = x + (i % cols) * (cw + gap);
            int cy = y + (i / cols) * (ch + gap);
            moduleCard(list.get(i), cx, cy, cw, ch, false);
        }
        // a HUD szerkesztő gombja a cím mellett, jobbra
        secondaryButton("HUD szerkesztő", "move", x + w, y - d(58), d(36),
                () -> minecraft.gui.setScreen(new HudEditorScreen(this)));
    }

    private void done(int x, int y, int w, int bottom) {
        String[][] tips = {
                {"keyboard", "Jobb Shift: modulmenü", "Modulok be- és kikapcsolása, beállításaik, profilok és billentyűk."},
                {"move", "HUD szerkesztő", "A modulmenü bal alsó gombja: a HUD-elemek helye, mérete és stílusa."},
                {"cog", "A kliens beállításai", "A fogaskerék a modulmenüben: szín, HUD, teljesítmény. Innen ez a varázsló is újranyitható."},
                {"layers", "Launcher", "Saját példányok, modcsomagok, gardrób és a Lunarya-fiók a launcherben."}};
        int ry = y;
        int h = d(54);
        for (String[] t : tips) {
            boolean hv = hover(x, ry, w, h);
            float a = anim("tip" + t[1], hv, 16);
            c.round(x, ry, w, h, d(12), lerp(0x09FFFFFF, 0x10FFFFFF, a));
            int ts = d(36);
            int tx = x + d(14);
            float cy = ry + h / 2f;
            c.round(tx, Math.round(cy - ts / 2f), ts, ts, d(10), ACCENT_TILE);
            c.iconMid(t[0], tx + ts / 2f, cy, d(18), WHITE);
            int textX = tx + ts + d(14);
            c.text(t[1], textX, cy - d(1), fs(13f), Weight.SEMIBOLD, TEXT);
            c.text(Canvas.ellipsize(t[2], x + w - d(16) - textX, fs(10.5f), Weight.REGULAR), textX, cy + d(14),
                    fs(10.5f), Weight.REGULAR, FAINT);
            ry += h + d(8);
        }
    }

    // ── Bevitel ──────────────────────────────────────────────────────

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        updateMouse();
        for (int i = hits.size() - 1; i >= 0; i--) {
            Hit h = hits.get(i);
            if (h.contains(mx, my)) {
                h.action().run(e.button(), mx);
                if (dragSet == null) {
                    clickSound();
                }
                return true;
            }
        }
        return super.mouseClicked(e, doubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (dragSet != null) {
            updateMouse();
            dragSet.accept(Mth.clamp((double) (mx - dragX) / dragW, 0, 1));
            return true;
        }
        return super.mouseDragged(e, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        if (dragSet != null) {
            dragSet = null;
            return true;
        }
        return super.mouseReleased(e);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        int k = e.key();
        if (k == InputConstants.KEY_RIGHT || k == InputConstants.KEY_RETURN || k == InputConstants.KEY_NUMPADENTER) {
            if (step == STEPS.length - 1) {
                finish();
            } else {
                go(step + 1);
            }
            return true;
        }
        if (k == InputConstants.KEY_LEFT) {
            go(step - 1);
            return true;
        }
        return super.keyPressed(e);
    }
}
