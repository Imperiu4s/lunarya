package hu.lunarya.client.gui;

import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.cursor.CursorTypes;
import hu.lunarya.client.Keybinds;
import hu.lunarya.client.LunaryaClient;
import hu.lunarya.client.gui.ui.Canvas;
import hu.lunarya.client.gui.ui.TextCache.Weight;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.ClientSettings;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Module;
import hu.lunarya.client.module.ModuleManager;
import hu.lunarya.client.module.Setting;
import java.text.Collator;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.util.Mth;
import net.minecraft.util.Util;

/**
 * A Lunarya modulmenü (Jobb Shift). Bal oldalt kategóriák és a HUD-szerkesztő,
 * jobb oldalt kereshető modulkártyák saját ikonokkal és kapcsolókkal; egy
 * kártya beállításai külön nézetben nyílnak.
 *
 * <p>Az egész menü a képernyő valódi képpontjaiban rajzolódik ({@link Canvas}):
 * élsimított formák, Segoe UI betűk és vektoros ikonok, így semmi sem pixeles.
 */
public final class ModMenuScreen extends Screen {
    private static final String EMBLEM = "/assets/lunarya/textures/gui/emblem.png";

    // Színek (a lila témához tervezve; a „Kliens színe” beállítás szerint forognak)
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
    private static final int DANGER = 0xFFE5484D;
    private static final int WHITE = 0xFFFFFFFF;

    static {
        retheme();
    }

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

    // Tervezési méretek (a skálázás előtt)
    private static final float W = 768f;
    private static final float H = 520f;
    private static final float SIDE_W = 192f;

    /** A „Kedvencek” a második menüpont (kategória helyett a csillagozott modulok). */
    private static final int NAV_FAV = 1;
    /** A modulrács után: a profilok és a billentyűk oldala. */
    private static final int NAV_PROFILES = 5;
    private static final int NAV_KEYS = 6;
    private static final Category[] NAV = {null, null, Category.HUD, Category.MECHANIC, Category.VISUAL, null, null};
    private static final String[] NAV_ICON = {"grid", "star", "hud", "cog", "eye", "layers", "keyboard"};
    private static final String[] NAV_LABEL = {"Összes modul", "Kedvencek", "HUD-elemek", "Mechanika", "Látvány",
            "Profilok", "Billentyűk"};
    private static final Collator HU = Collator.getInstance(Locale.forLanguageTag("hu-HU"));

    @FunctionalInterface
    private interface Click {
        void run(int button, int mouseX);
    }

    private record Hit(int x, int y, int w, int h, int[] clip, boolean text, Click action) {
        boolean contains(int px, int py) {
            if (px < x || py < y || px >= x + w || py >= y + h) {
                return false;
            }
            return clip == null || (px >= clip[0] && py >= clip[1] && px < clip[0] + clip[2] && py < clip[1] + clip[3]);
        }
    }

    private final Screen parent;
    private final Canvas c = new Canvas();
    private final List<Hit> hits = new ArrayList<>();
    private final Map<String, Float> anims = new HashMap<>();
    private final ClientSettings cs = ClientSettings.get();
    private Module selected;
    /** A kiválasztott menüpont (NAV indexe). */
    private int nav;
    /** A kliens beállításai nézet (fogaskerék gomb). */
    private boolean clientView;
    /** Billentyűre váró gyorsbillentyű-beállítás. */
    private Setting.Key listening;
    /** Billentyűre váró Minecraft-billentyű (a Billentyűk oldalon). */
    private KeyMapping listeningMapping;
    /** A Profilok oldal: a mentett profilok és az új profil neve. */
    private List<ModuleManager.Profile> profileList = new ArrayList<>();
    private String profileName = "";
    private boolean nameFocus;
    /** Megerősítésre váró gomb (kétlépéses visszaállítás) és ideje. */
    private String confirmId;
    private long confirmAt;
    private String doneId;
    private long doneAt;
    private String query = "";
    private boolean searchFocus;
    private float u = 1f;
    private float scroll;
    private float scrollTarget;
    private float maxScroll;
    private Setting.Num dragging;
    /** Mikor másoltuk a stílust az összes HUD-elemre (a gomb rövid visszajelzéséhez). */
    private long styleApplied;
    private int dragX;
    private int dragW;
    private long opened;
    private long viewChanged;
    private long lastFrame;
    private float dt;
    private int mx = -1;
    private int my = -1;
    private int[] clip;
    private boolean wantHand;
    private boolean wantBeam;

    public ModMenuScreen(Screen parent) {
        this(parent, null);
    }

    public ModMenuScreen(Screen parent, Module module) {
        super(Component.literal("Lunarya modulok"));
        this.parent = parent;
        this.selected = module;
    }

    @Override
    protected void init() {
        refreshProfiles();
        if (opened == 0) {
            opened = Util.getMillis();
            viewChanged = opened;
        }
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void onClose() {
        ModuleManager.get().saveIfDirty();
        minecraft.gui.setScreen(parent);
    }

    @Override
    public void removed() {
        Canvas.releaseCaches();
        super.removed();
    }

    /** A HUD-szerkesztőből (jobb klikk) egy modul beállításaihoz ugrik. */
    public void openSettings(Module m) {
        selected = m;
        clientView = false;
        searchFocus = false;
        switchView();
    }

    private void back() {
        selected = null;
        clientView = false;
        listening = null;
        switchView();
    }

    private void refreshProfiles() {
        profileList = ModuleManager.get().profiles();
    }

    /** A modulrács látszik-e (ide megy a gépelés keresésként). */
    private boolean gridActive() {
        return selected == null && !clientView && nav < NAV_PROFILES;
    }

    private void openClientSettings() {
        selected = null;
        clientView = true;
        searchFocus = false;
        listening = null;
        switchView();
    }

    /** Nézetváltás: görgetés az elejére, rövid áttűnéssel. */
    private void switchView() {
        resetScroll();
        viewChanged = Util.getMillis();
    }

    private void resetScroll() {
        scroll = 0;
        scrollTarget = 0;
        dragging = null;
    }

    private void openEditor() {
        minecraft.gui.setScreen(new HudEditorScreen(this));
    }

    private List<Module> visible() {
        String q = query.trim().toLowerCase(Locale.ROOT);
        List<Module> out = new ArrayList<>();
        Category filter = NAV[nav];
        for (Module m : ModuleManager.get().modules()) {
            if (filter != null && m.category != filter) {
                continue;
            }
            if (nav == NAV_FAV && !m.isFavorite()) {
                continue;
            }
            if (!q.isEmpty() && !m.name.toLowerCase(Locale.ROOT).contains(q)
                    && !m.description.toLowerCase(Locale.ROOT).contains(q)) {
                continue;
            }
            out.add(m);
        }
        if (cs.sort.index() == 1) {
            out.sort((a, b) -> HU.compare(a.name, b.name));
        }
        return out;
    }

    // ── Segédek ──────────────────────────────────────────────────────

    /** Tervezési egység → képpont. */
    private int d(float v) {
        return Math.round(v * u);
    }

    /** Betűméret képpontban. */
    private float fs(float v) {
        return v * u;
    }

    private int hair() {
        return Math.max(1, Math.round(u * 0.8f));
    }

    private boolean hover(int x, int y, int w, int h) {
        if (dragging != null) {
            return false;
        }
        if (mx < x || my < y || mx >= x + w || my >= y + h) {
            return false;
        }
        return clip == null || (mx >= clip[0] && my >= clip[1] && mx < clip[0] + clip[2] && my < clip[1] + clip[3]);
    }

    /** Kattintható terület; a kurzor kézre vált fölötte. */
    private boolean hit(int x, int y, int w, int h, Click action) {
        hits.add(new Hit(x, y, w, h, clip, false, action));
        boolean hov = hover(x, y, w, h);
        wantHand |= hov;
        return hov;
    }

    /** Sima animáció 0 és 1 között (a cél felé közelít). */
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

    private void click() {
        if (!cs.clickSound.on()) {
            return;
        }
        minecraft.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0f));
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
        clip = null;
        wantHand = false;
        wantBeam = false;

        c.begin(g);
        try {
            draw();
        } finally {
            c.end();
        }
        if (dragging != null) {
            g.requestCursor(CursorTypes.RESIZE_EW);
        } else if (wantBeam) {
            g.requestCursor(CursorTypes.IBEAM);
        } else if (wantHand) {
            g.requestCursor(CursorTypes.POINTING_HAND);
        }
    }

    private void draw() {
        int sw = c.width();
        int sh = c.height();
        float fit = Math.min((sw - 24f) / W, (sh - 24f) / H);
        float pref = Math.max(1f, Math.min(sw / 1180f, sh / 700f));
        u = Math.max(0.45f, Math.min(fit, pref * cs.menuScale.f()));
        retheme();
        boolean animate = cs.animations.on();

        float t = animate ? Mth.clamp((Util.getMillis() - opened) / 240f, 0f, 1f) : 1f;
        float ease = 1f - (1f - t) * (1f - t) * (1f - t);
        int pw = d(W);
        int ph = d(H);
        int px = (sw - pw) / 2;
        int py = (sh - ph) / 2 + Math.round((1f - ease) * d(16));

        c.setAlpha(ease);
        c.gradient(0, 0, sw, sh, T(0x401A1240), T(0x701A1240));
        c.shadow(px, py, pw, ph, d(18), d(30), 0xA0000000);
        c.round(px, py, pw, ph, d(18), PANEL);
        c.ring(px, py, pw, ph, d(18), hair(), PANEL_RING);

        sidebar(px, py, ph);

        int cx = px + d(10) + d(SIDE_W) + d(22);
        int cr = px + pw - d(22);
        int top = py + d(24);

        // bezárás
        int cs = d(34);
        int closeX = cr - cs;
        boolean hc = hit(closeX, top, cs, cs, (b, x) -> onClose());
        float hca = anim("close", hc, 16);
        c.round(closeX, top, cs, cs, d(10), lerp(0x0FFFFFFF, DANGER, hca));
        c.iconMid("close", closeX + cs / 2f, top + cs / 2f, d(15), lerp(DIM, WHITE, hca));

        // nézetváltáskor rövid áttűnés
        float vt = animate ? Mth.clamp((Util.getMillis() - viewChanged) / 160f, 0f, 1f) : 1f;
        float vease = 1f - (1f - vt) * (1f - vt);
        c.setAlpha(ease * vease);
        int slideIn = Math.round((1f - vease) * d(6));
        int bottom = py + ph - d(20);
        if (clientView) {
            clientView(cx, cr, top, closeX, bottom, slideIn);
        } else if (selected != null) {
            settingsView(cx, cr, top, closeX, bottom, slideIn);
        } else if (nav == NAV_PROFILES) {
            profilesView(cx, cr, top, closeX, bottom, slideIn);
        } else if (nav == NAV_KEYS) {
            keysView(cx, cr, top, closeX, bottom, slideIn);
        } else {
            gridView(cx, cr, top, closeX, bottom, slideIn);
        }
        c.setAlpha(ease);

        scroll += (scrollTarget - scroll) * (1f - (float) Math.exp(-dt * 16f));
        if (!animate || Math.abs(scrollTarget - scroll) < 0.3f) {
            scroll = scrollTarget;
        }
    }

    private void sidebar(int px, int py, int ph) {
        int sx = px + d(10);
        int sy = py + d(10);
        int sw = d(SIDE_W);
        int sh = ph - d(20);
        c.round(sx, sy, sw, sh, d(13), 0x0CFFFFFF);

        // márka
        int es = d(38);
        int ex = sx + d(14);
        int ey = sy + d(14);
        c.image(EMBLEM, ex, ey, es, es, WHITE);
        float tx = ex + es + d(10);
        c.text("LUNARYA", tx, ey + d(18), fs(15.5f), Weight.BLACK, TEXT);
        c.text("Kliens modulok", tx, ey + d(33), fs(11f), Weight.REGULAR, FAINT);
        c.fill(sx + d(14), sy + d(66), sw - d(28), hair(), 0x14FFFFFF);

        c.text("KATEGÓRIÁK", sx + d(16), sy + d(88), fs(9.5f), Weight.BOLD, FAINT);
        List<Module> all = ModuleManager.get().modules();
        int ny = sy + d(98);
        int ix = sx + d(8);
        int iw = sw - d(16);
        int ih = d(34);
        for (int i = 0; i < NAV.length; i++) {
            Category cat = NAV[i];
            int idx = i;
            if (i == NAV_PROFILES) {
                c.fill(ix + d(8), ny + d(3), iw - d(16), hair(), 0x14FFFFFF);
                ny += d(10);
            }
            boolean sel = nav == i && !clientView;
            boolean hov = hit(ix, ny, iw, ih, (b, x) -> {
                nav = idx;
                selected = null;
                clientView = false;
                listening = null;
                listeningMapping = null;
                nameFocus = false;
                query = "";
                if (idx == NAV_PROFILES) {
                    refreshProfiles();
                }
                switchView();
            });
            float h = anim("nav" + i, hov, 16);
            float s = anim("navsel" + i, sel, 14);
            c.round(ix, ny, iw, ih, d(10), mul(0x0FFFFFFF, h * (1f - s)));
            c.round(ix, ny, iw, ih, d(10), mul(T(0x2E8F87F1), s));
            if (s > 0.01f) {
                c.round(ix, ny + d(10), d(3), ih - d(20), d(2), mul(ACCENT, s));
            }
            int col = lerp(DIM, TEXT, Math.max(h, s));
            c.iconMid(NAV_ICON[i], ix + d(21), ny + ih / 2f, d(17), lerp(col, ACCENT_HI, s));
            c.textMid(NAV_LABEL[i], ix + d(38), ny + ih / 2f, fs(12.5f), Weight.SEMIBOLD, col);
            int n = 0;
            if (i == NAV_PROFILES) {
                n = profileList.size();
            } else if (i == NAV_KEYS) {
                n = Keybinds.ALL.length;
                for (Module m : all) {
                    if (m.keybind.bound()) {
                        n++;
                    }
                }
            } else {
                for (Module m : all) {
                    if (i == NAV_FAV ? m.isFavorite() : cat == null || m.category == cat) {
                        n++;
                    }
                }
            }
            String count = String.valueOf(n);
            int cw = Math.round(Canvas.textWidth(count, fs(10.5f), Weight.SEMIBOLD)) + d(14);
            int chh = d(19);
            int cxp = ix + iw - d(9) - cw;
            c.round(cxp, ny + (ih - chh) / 2, cw, chh, chh / 2, lerp(0x12FFFFFF, T(0x478F87F1), s));
            c.textCenter(count, cxp + cw / 2f, ny + ih / 2f, fs(10.5f), Weight.SEMIBOLD, lerp(DIM, ACCENT_HI, s));
            ny += ih + d(4);
        }

        // HUD-szerkesztő gomb és mellette a kliens beállításai (fogaskerék)
        int bh = d(38);
        int bx = sx + d(12);
        int bw = sw - d(24) - bh - d(8);
        int by = sy + sh - d(106);
        boolean hb = hit(bx, by, bw, bh, (b, x) -> openEditor());
        float hba = anim("hudbtn", hb, 14);
        c.shadow(bx, by, bw, bh, d(11), d(12), mul(T(0x8C6D64E8), 0.35f + 0.65f * hba));
        c.round(bx, by, bw, bh, d(11), lerp(BUTTON, BUTTON_HI, hba));
        int gxs = bx + bw + d(8);
        boolean hg = hit(gxs, by, bh, bh, (b, x) -> {
            if (clientView) {
                back();
            } else {
                openClientSettings();
            }
        });
        float hga = anim("gearbtn", hg, 14);
        float gsel = anim("gearsel", clientView, 14);
        c.round(gxs, by, bh, bh, d(11), lerp(lerp(0x12FFFFFF, 0x22FFFFFF, hga), T(0x478F87F1), gsel));
        c.ring(gxs, by, bh, bh, d(11), hair(), lerp(0x1AFFFFFF, T(0x998F87F1), Math.max(gsel, hga * 0.6f)));
        c.iconMid("cog", gxs + bh / 2f, by + bh / 2f, d(17), lerp(lerp(DIM, TEXT, hga), ACCENT_HI, gsel));
        String label = "HUD szerkesztő";
        float lw = Canvas.textWidth(label, fs(12.5f), Weight.SEMIBOLD);
        int is = d(15);
        float gx = bx + (bw - (is + d(8) + lw)) / 2f;
        c.iconMid("move", gx + is / 2f, by + bh / 2f, is, WHITE);
        c.textMid(label, gx + is + d(8), by + bh / 2f, fs(12.5f), Weight.SEMIBOLD, WHITE);

        // készítők és verzió
        c.fill(sx + d(14), sy + sh - d(52), sw - d(28), hair(), 0x14FFFFFF);
        float kx = sx + d(16);
        float ky = sy + sh - d(31);
        kx += c.text("Készítők ", kx, ky, fs(10.5f), Weight.REGULAR, FAINT);
        for (int i = 0; i < LunaryaClient.AUTHORS.length; i++) {
            if (i > 0) kx += c.text(" és ", kx, ky, fs(10.5f), Weight.REGULAR, FAINT);
            kx += c.text(LunaryaClient.AUTHORS[i], kx, ky, fs(10.5f), Weight.BOLD, ACCENT_HI);
        }
        String ver = Canvas.ellipsize("Lunarya Kliens " + LunaryaClient.VERSION + "  ·  MC "
                + LunaryaClient.gameVersion(), sw - d(32), fs(10f), Weight.REGULAR);
        c.text(ver, sx + d(16), sy + sh - d(15), fs(10f), Weight.REGULAR, mul(FAINT, 0.85f));
    }

    // ── Modulkártyák ─────────────────────────────────────────────────

    private void gridView(int cx, int cr, int top, int closeX, int bottom, int slide) {
        List<Module> list = visible();
        int cw = cr - cx;
        int enabled = 0;
        for (Module m : list) {
            if (m.isEnabled()) {
                enabled++;
            }
        }
        c.text(NAV_LABEL[nav], cx, top + d(21), fs(21f), Weight.BOLD, TEXT);
        String sub = query.isBlank()
                ? list.size() + " modul  ·  " + enabled + " bekapcsolva"
                : list.size() + " találat";
        c.text(sub, cx, top + d(39), fs(11.5f), Weight.REGULAR, DIM);
        int sbx = closeX - d(10) - d(216);
        searchBox(sbx, top, d(216), d(34));
        sortButton(sbx - d(8), top, d(34));

        int gy = top + d(58);
        int gh = bottom - gy;
        int gap = d(12);
        int cols = Math.max(2, (cw + gap) / (d(160) + gap));
        int cardW = (cw - (cols - 1) * gap) / cols;
        int cardH = d(128);
        int rows = (list.size() + cols - 1) / cols;
        int contentH = Math.max(0, rows * (cardH + gap) - gap + d(4));
        maxScroll = Math.max(0, contentH - gh);
        scrollTarget = Mth.clamp(scrollTarget, 0, maxScroll);
        scroll = Mth.clamp(scroll, 0, maxScroll);
        int oy = Math.round(scroll);

        int[] area = {cx - d(6), gy, cw + d(12), gh};
        c.clip(area[0], area[1], area[2], area[3]);
        clip = area;
        try {
            for (int i = 0; i < list.size(); i++) {
                int x = cx + (i % cols) * (cardW + gap);
                int y = gy + d(2) + (i / cols) * (cardH + gap) - oy + slide;
                if (y + cardH < gy || y > gy + gh) {
                    continue;
                }
                card(list.get(i), x, y, cardW, cardH);
            }
            if (list.isEmpty()) {
                int my0 = gy + gh / 2 - d(30);
                boolean favs = nav == NAV_FAV && query.isBlank();
                c.iconMid(favs ? "star" : "search", cx + cw / 2f, my0, d(30), mul(FAINT, 0.7f));
                c.textCenter(favs ? "Még nincs kedvenc modulod" : "Nincs ilyen modul", cx + cw / 2f, my0 + d(36),
                        fs(14f), Weight.SEMIBOLD, DIM);
                c.textCenter(favs ? "Egy modul kártyáján a csillagra kattintva ide kerül."
                        : "Próbálj más keresőszót, vagy nyomd meg az Esc-et.", cx + cw / 2f, my0 + d(56),
                        fs(11f), Weight.REGULAR, FAINT);
            }
            edgeFades(area, oy);
        } finally {
            c.unclip();
            clip = null;
        }
        scrollbar(cr + d(9), gy, gh, contentH);
    }

    /** Rendezés (ajánlott / betűrend), jobbra igazítva `right`-hoz. */
    private void sortButton(int right, int y, int h) {
        String label = cs.sort.display();
        int is = d(14);
        float lw = Canvas.textWidth(label, fs(12f), Weight.SEMIBOLD);
        int w = Math.round(d(12) + is + d(7) + lw + d(14));
        int x = right - w;
        boolean hov = hit(x, y, w, h, (b, px) -> {
            cs.sort.cycle(1);
            ModuleManager.markDirty();
            resetScroll();
        });
        float ha = anim("sort", hov, 16);
        c.round(x, y, w, h, d(10), lerp(0x0CFFFFFF, 0x18FFFFFF, ha));
        c.ring(x, y, w, h, d(10), hair(), lerp(0x17FFFFFF, T(0x668F87F1), ha));
        c.iconMid("sliders", x + d(12) + is / 2f, y + h / 2f, is, lerp(FAINT, ACCENT_HI, ha));
        c.textMid(label, x + d(12) + is + d(7), y + h / 2f, fs(12f), Weight.SEMIBOLD, lerp(DIM, TEXT, ha));
    }

    private void searchBox(int x, int y, int w, int h) {
        boolean hov = hover(x, y, w, h);
        hits.add(new Hit(x, y, w, h, null, true, (b, px) -> searchFocus = true));
        wantBeam |= hov;
        float f = anim("searchFocus", searchFocus, 16);
        float hv = anim("searchHov", hov, 16);
        c.round(x, y, w, h, d(10), lerp(0x0CFFFFFF, 0x14FFFFFF, Math.max(hv, f * 0.6f)));
        c.ring(x, y, w, h, d(10), hair(), lerp(0x17FFFFFF, T(0xCC8F87F1), f));
        c.iconMid("search", x + d(18), y + h / 2f, d(15), lerp(FAINT, ACCENT_HI, f));
        float tx = x + d(34);
        float maxW = w - d(34) - d(14) - (query.isEmpty() ? 0 : d(18));
        float cy = y + h / 2f;
        boolean caret = searchFocus && (Util.getMillis() / 530) % 2 == 0;
        if (query.isEmpty()) {
            c.textMid("Modul keresése…", tx, cy, fs(12.5f), Weight.REGULAR, FAINT);
            if (caret) {
                c.fill(Math.round(tx), y + d(10), Math.max(1, Math.round(u)), h - d(20), ACCENT_HI);
            }
            return;
        }
        String shown = query;
        while (shown.length() > 1 && Canvas.textWidth(shown, fs(12.5f), Weight.REGULAR) > maxW) {
            shown = shown.substring(1);
        }
        float tw = c.textMid(shown, tx, cy, fs(12.5f), Weight.REGULAR, TEXT);
        if (caret) {
            c.fill(Math.round(tx + tw + 1), y + d(10), Math.max(1, Math.round(u)), h - d(20), ACCENT_HI);
        }
        int bs = d(20);
        int bx = x + w - d(8) - bs;
        int by = y + (h - bs) / 2;
        boolean hx = hit(bx, by, bs, bs, (b, px) -> {
            query = "";
            resetScroll();
        });
        c.round(bx, by, bs, bs, bs / 2, hx ? 0x26FFFFFF : 0x12FFFFFF);
        c.iconMid("close", bx + bs / 2f, cy, d(10), hx ? TEXT : DIM);
    }

    private void card(Module m, int x, int y, int w, int h) {
        boolean on = m.isEnabled();
        int split = d(104);
        boolean hovTop = hit(x, y, w, split, (b, px) -> {
            if (b == InputConstants.MOUSE_BUTTON_RIGHT) {
                openSettings(m);
            } else {
                m.toggle();
            }
        });
        boolean hovBottom = hit(x, y + split, w, h - split, (b, px) -> openSettings(m));
        float hv = anim("card" + m.id, hovTop || hovBottom, 16);
        float e = anim("on" + m.id, on, 13);

        c.round(x, y, w, h, d(14), lerp(0x0AFFFFFF, 0x13FFFFFF, hv));
        c.ring(x, y, w, h, d(14), hair(), lerp(lerp(0x12FFFFFF, 0x24FFFFFF, hv), T(0x8C8F87F1), e));

        // ikoncsempe
        int ts = d(42);
        int tx = x + d(14);
        int ty = y + d(14);
        if (e > 0.01f) {
            c.shadow(tx, ty, ts, ts, d(12), d(12), mul(T(0x707B72EE), e));
        }
        c.round(tx, ty, ts, ts, d(12), lerp(0x14FFFFFF, ACCENT_TILE, e));
        c.iconMid(m.id, tx + ts / 2f, ty + ts / 2f, d(22), lerp(DIM, WHITE, e));

        // kapcsoló
        int sw = d(38);
        int sh = d(22);
        toggle(x + w - d(14) - sw, ty + (ts - sh) / 2, sw, sh, e);

        float maxW = w - d(28);
        c.text(Canvas.ellipsize(m.name, maxW, fs(13.5f), Weight.SEMIBOLD), x + d(14), y + d(77), fs(13.5f),
                Weight.SEMIBOLD, TEXT);
        c.text(Canvas.ellipsize(m.description, maxW, fs(10.5f), Weight.REGULAR), x + d(14), y + d(93), fs(10.5f),
                Weight.REGULAR, FAINT);

        // alsó sáv: beállítások
        c.fill(x + d(14), y + split, w - d(28), hair(), 0x10FFFFFF);
        float hs = anim("cset" + m.id, hovBottom, 18);
        int lc = lerp(FAINT, ACCENT_HI, hs);
        float rowCy = y + split + (h - split) / 2f;
        c.iconMid("sliders", x + d(21), rowCy, d(13), lc);
        c.textMid("Beállítások", x + d(34), rowCy, fs(11f), Weight.SEMIBOLD, lc);
        if (m.keybind.bound()) {
            String kn = Canvas.ellipsize(m.keybind.display(), d(56), fs(9.5f), Weight.SEMIBOLD);
            int kw = Math.round(Canvas.textWidth(kn, fs(9.5f), Weight.SEMIBOLD)) + d(10);
            int kh = d(17);
            int kx = x + w - d(40) - kw;
            c.round(kx, Math.round(rowCy - kh / 2f), kw, kh, d(5), 0x14FFFFFF);
            c.textCenter(kn, kx + kw / 2f, rowCy, fs(9.5f), Weight.SEMIBOLD, DIM);
        }

        // kedvenc csillag
        int ss = d(26);
        int stx = x + w - d(8) - ss;
        int sty = Math.round(rowCy - ss / 2f);
        boolean hst = hit(stx, sty, ss, ss, (b, px) -> m.toggleFavorite());
        float fav = anim("fav" + m.id, m.isFavorite(), 14);
        float hsa = anim("favh" + m.id, hst, 18);
        if (hsa > 0.01f) {
            c.round(stx, sty, ss, ss, d(8), mul(0x1AFFFFFF, hsa));
        }
        int starCol = lerp(lerp(FAINT, TEXT, hsa), 0xFFFFD166, fav);
        c.iconMid(fav > 0.5f ? "star_fill" : "star", stx + ss / 2f, rowCy, d(14), starCol);
    }

    private void toggle(int x, int y, int w, int h, float e) {
        c.round(x, y, w, h, h / 2, lerp(TRACK_OFF, ACCENT, e));
        int pad = Math.max(2, d(3));
        int ks = h - 2 * pad;
        int kx = Math.round(x + pad + (w - 2 * pad - ks) * e);
        c.shadow(kx, y + pad, ks, ks, ks / 2, Math.max(1, d(3)), 0x55000000);
        c.round(kx, y + pad, ks, ks, ks / 2, lerp(0xFFD9D5F5, WHITE, e));
    }

    /** Görgetéskor a lista széle finoman elhalványul. */
    private void edgeFades(int[] a, int oy) {
        int fh = d(16);
        if (oy > 0) {
            c.gradient(a[0], a[1], a[2], fh, PANEL, PANEL & 0x00FFFFFF);
        }
        if (oy < maxScroll - 1) {
            c.gradient(a[0], a[1] + a[3] - fh, a[2], fh, PANEL & 0x00FFFFFF, PANEL);
        }
    }

    private void scrollbar(int x, int y, int h, int contentH) {
        if (maxScroll <= 0 || contentH <= 0) {
            return;
        }
        int w = Math.max(2, d(4));
        c.round(x, y, w, h, w / 2, 0x0DFFFFFF);
        int th = Math.max(d(28), Math.round((float) h * h / contentH));
        int ty = y + Math.round((h - th) * (scroll / maxScroll));
        c.round(x, ty, w, th, w / 2, T(0x66C9C4FF));
    }

    // ── Beállítások nézet ────────────────────────────────────────────

    private void settingsView(int cx, int cr, int top, int closeX, int bottom, int slide) {
        Module m = selected;
        int cw = cr - cx;
        float e = anim("on" + m.id, m.isEnabled(), 13);

        // vissza
        int bs = d(34);
        boolean hb = hit(cx, top, bs, bs, (b, x) -> back());
        float hba = anim("back", hb, 16);
        c.round(cx, top, bs, bs, d(10), lerp(0x0FFFFFFF, 0x1FFFFFFF, hba));
        c.iconMid("chevron_left", cx + bs / 2f - Math.round(hba * d(1)), top + bs / 2f, d(16), lerp(DIM, TEXT, hba));

        // ikon, név, leírás
        int ts = d(44);
        int tx = cx + bs + d(14);
        int ty = top + bs / 2 - ts / 2;
        if (e > 0.01f) {
            c.shadow(tx, ty, ts, ts, d(12), d(12), mul(T(0x707B72EE), e));
        }
        c.round(tx, ty, ts, ts, d(12), lerp(0x14FFFFFF, ACCENT_TILE, e));
        c.iconMid(m.id, tx + ts / 2f, ty + ts / 2f, d(23), lerp(DIM, WHITE, e));

        int tgW = d(46);
        int tgH = d(26);
        int tgX = closeX - d(16) - tgW;
        int textX = tx + ts + d(14);
        float maxW = tgX - d(16) - textX;
        c.text(Canvas.ellipsize(m.name, maxW, fs(19f), Weight.BOLD), textX, top + d(15), fs(19f), Weight.BOLD, TEXT);
        c.text(Canvas.ellipsize(m.category.label + "  ·  " + m.description, maxW, fs(11.5f), Weight.REGULAR),
                textX, top + d(33), fs(11.5f), Weight.REGULAR, DIM);
        hit(tgX - d(4), top, tgW + d(8), bs, (b, x) -> m.toggle());
        toggle(tgX, top + (bs - tgH) / 2, tgW, tgH, e);

        // beállítássorok
        int gy = top + d(58);
        int gh = bottom - gy;
        int[] area = {cx - d(6), gy, cw + d(12), gh};
        int oy = Math.round(scroll);
        int y0 = gy + d(2) - oy + slide;
        int y = y0;
        c.clip(area[0], area[1], area[2], area[3]);
        clip = area;
        try {
            // előbb a modul saját beállításai, utána külön csoportban a megjelenés;
            // ami épp nem számít (pl. átlátszóság kikapcsolt háttérnél), nem látszik
            List<Setting<?>> own = new ArrayList<>();
            List<Setting<?>> look = new ArrayList<>();
            for (Setting<?> s : m.settings()) {
                if (s.visible()) {
                    (s.isAppearance() ? look : own).add(s);
                }
            }
            // a gyorsbillentyű minden modulnál az első sor
            y += settingRow(m.id, m.keybind, cx, y, cw) + d(8);
            for (Setting<?> s : own) {
                y += settingRow(m.id, s, cx, y, cw) + d(8);
            }
            if (!look.isEmpty()) {
                if (!own.isEmpty()) {
                    y += d(8);
                }
                c.text("MEGJELENÉS", cx + d(6), y + d(12), fs(10.5f), Weight.BOLD, FAINT);
                y += d(24);
                for (Setting<?> s : look) {
                    y += settingRow(m.id, s, cx, y, cw) + d(8);
                }
            }
            y += d(6);
            int bx = cx;
            if (m instanceof HudModule hm) {
                bx += actionButton("move", "Pozíció és méret", bx, y, this::openEditor) + d(10);
                boolean applied = Util.getMillis() - styleApplied < 1600;
                bx += actionButton(applied ? "check" : "palette", applied ? "Alkalmazva!" : "Stílus mindre", bx, y,
                        () -> {
                            hm.applyStyleToAll();
                            styleApplied = Util.getMillis();
                        }) + d(10);
            }
            actionButton("reset", "Alapértelmezett", bx, y, m::resetSettings);
            y += d(36);
            edgeFades(area, oy);
        } finally {
            c.unclip();
            clip = null;
        }
        int contentH = y - y0 + d(4);
        maxScroll = Math.max(0, contentH - gh);
        scrollTarget = Mth.clamp(scrollTarget, 0, maxScroll);
        scroll = Mth.clamp(scroll, 0, maxScroll);
        scrollbar(cr + d(9), gy, gh, contentH);
    }

    private int settingRow(String owner, Setting<?> s, int x, int y, int w) {
        return settingRow(owner, s, x, y, w, s.name);
    }

    private int settingRow(String owner, Setting<?> s, int x, int y, int w, String name) {
        int rh = d(52);
        String key = owner + ":" + s.id;
        boolean rowHov = hover(x, y, w, rh);
        float hv = anim("row" + key, rowHov, 16);
        c.round(x, y, w, rh, d(12), lerp(0x09FFFFFF, 0x10FFFFFF, hv));
        float cy = y + rh / 2f;
        float labelW = c.textMid(name, x + d(18), cy, fs(13f), Weight.SEMIBOLD, TEXT);
        int right = x + w - d(18);

        if (s instanceof Setting.Bool b) {
            int tw = d(40);
            int th = d(22);
            hit(x, y, w, rh, (btn, px) -> b.toggle());
            toggle(right - tw, Math.round(cy - th / 2f), tw, th, anim("b" + key, b.on(), 14));
        } else if (s instanceof Setting.Num n) {
            int vw = d(60);
            int vh = d(28);
            c.round(right - vw, Math.round(cy - vh / 2f), vw, vh, d(8), 0x12FFFFFF);
            c.textCenter(n.display(), right - vw / 2f, cy, fs(11.5f), Weight.SEMIBOLD, TEXT);
            int tr = right - vw - d(18);
            int tl = Math.max(Math.round(x + d(18) + labelW + d(28)), tr - d(230));
            int trackW = Math.max(d(40), tr - tl);
            boolean active = dragging == n;
            boolean hs = hit(tl - d(10), y, trackW + d(20), rh, (btn, px) -> {
                dragging = n;
                dragX = tl;
                dragW = trackW;
                n.setFraction((double) (px - tl) / trackW);
            });
            float ha = anim("s" + key, hs || active, 16);
            int trh = Math.max(2, d(6));
            int ty = Math.round(cy - trh / 2f);
            float f = (float) Mth.clamp(n.fraction(), 0, 1);
            int kx = Math.round(tl + trackW * f);
            c.round(tl, ty, trackW, trh, trh / 2, TRACK_OFF);
            c.round(tl, ty, Math.max(trh, kx - tl), trh, trh / 2, ACCENT);
            int kr = d(8) + Math.round(ha * d(1.5f));
            if (ha > 0.01f) {
                c.circle(kx, cy, kr + d(5), mul(T(0x408F87F1), ha));
            }
            c.shadow(kx - kr, Math.round(cy - kr), kr * 2, kr * 2, kr, Math.max(1, d(3)), 0x60000000);
            c.circle(kx, cy, kr, WHITE);
        } else if (s instanceof Setting.Choice ch) {
            int sw = d(196);
            int sh = d(32);
            int sx = right - sw;
            int sy = Math.round(cy - sh / 2f);
            int zone = d(34);
            boolean hl = hit(sx, sy, zone, sh, (btn, px) -> ch.cycle(-1));
            boolean hr = hit(sx + zone, sy, sw - zone, sh,
                    (btn, px) -> ch.cycle(btn == InputConstants.MOUSE_BUTTON_RIGHT ? -1 : 1));
            float ha = anim("c" + key, hl || hr, 16);
            c.round(sx, sy, sw, sh, d(9), lerp(0x0FFFFFFF, 0x18FFFFFF, ha));
            c.ring(sx, sy, sw, sh, d(9), hair(), 0x14FFFFFF);
            c.iconMid("chevron_left", sx + zone / 2f, cy, d(13), hl ? TEXT : FAINT);
            c.iconMid("chevron_right", sx + sw - zone / 2f, cy, d(13), hr ? TEXT : FAINT);
            String v = Canvas.ellipsize(ch.display(), sw - 2 * zone - d(8), fs(12f), Weight.SEMIBOLD);
            c.textCenter(v, sx + sw / 2f, cy, fs(12f), Weight.SEMIBOLD, TEXT);
        } else if (s instanceof Setting.Key k) {
            boolean wait = listening == k;
            keyButton(key, wait ? "Nyomj egy billentyűt…" : k.display(), wait, k.bound(), rowHov, right, cy,
                    (btn, px) -> {
                        if (btn == InputConstants.MOUSE_BUTTON_RIGHT) {
                            k.set(-1);
                            listening = null;
                        } else {
                            listening = wait ? null : k;
                        }
                    }, "Jobb klikk: törlés");
        } else if (s instanceof Setting.Action a) {
            pill(key, a.icon, a.label, right, cy, a.confirm, false, a::run);
        }
        return rh;
    }

    /** Gyorsbillentyű-gomb (várakozáskor lüktet); a sor jobb széléhez igazítva. */
    private void keyButton(String key, String v, boolean wait, boolean bound, boolean rowHov, int right, float cy,
            Click action, String hint) {
        int is = d(14);
        float vw = Canvas.textWidth(v, fs(12f), Weight.SEMIBOLD);
        int bw = Math.max(d(132), Math.round(d(14) + is + d(8) + vw + d(16)));
        int bh = d(32);
        int bx = right - bw;
        int by = Math.round(cy - bh / 2f);
        boolean hk = hit(bx, by, bw, bh, action);
        float ha = anim("k" + key, hk, 16);
        float wa = anim("kw" + key, wait, 14);
        c.round(bx, by, bw, bh, d(9), lerp(lerp(0x0FFFFFFF, 0x18FFFFFF, ha), T(0x338F87F1), wa));
        float pulse = wait ? 0.55f + 0.45f * (float) Math.sin(Util.getMillis() / 180.0) : 0f;
        c.ring(bx, by, bw, bh, d(9), hair(), lerp(0x14FFFFFF, mul(ACCENT, 0.5f + 0.5f * pulse), wa));
        int col = wait ? ACCENT_HI : bound ? TEXT : FAINT;
        c.iconMid("keyboard", bx + d(14) + is / 2f, cy, is, wait ? ACCENT_HI : DIM);
        c.textMid(v, bx + d(14) + is + d(8), cy, fs(12f), Weight.SEMIBOLD, col);
        if (!wait && bound && rowHov && hint != null) {
            c.textMid(hint, bx - d(12) - Canvas.textWidth(hint, fs(10.5f), Weight.REGULAR), cy, fs(10.5f),
                    Weight.REGULAR, FAINT);
        }
    }

    /**
     * Kisebb gomb ikonnal, a `right` széléhez igazítva; visszaadja a szélességét.
     * `confirm`: első kattintásra „Biztosan?”, a másodikra fut le.
     */
    private int pill(String id, String icon, String label, int right, float cy, boolean confirm, boolean primary,
            Runnable action) {
        long now = Util.getMillis();
        boolean confirming = id.equals(confirmId) && now - confirmAt < 3000;
        boolean done = id.equals(doneId) && now - doneAt < 1600;
        String text = done ? "Kész!" : confirming ? "Biztosan? Kattints újra" : label;
        String ic = done ? "check" : icon;
        int is = d(14);
        float lw = Canvas.textWidth(text, fs(12f), Weight.SEMIBOLD);
        int bw = Math.round(d(14) + is + d(8) + lw + d(16));
        int bh = d(32);
        int bx = right - bw;
        int by = Math.round(cy - bh / 2f);
        boolean hb = hit(bx, by, bw, bh, (btn, px) -> {
            if (confirm && !id.equals(confirmId)) {
                confirmId = id;
                confirmAt = Util.getMillis();
                return;
            }
            confirmId = null;
            action.run();
            doneId = id;
            doneAt = Util.getMillis();
        });
        if (!confirming && id.equals(confirmId)) {
            confirmId = null;
        }
        float ha = anim("a" + id, hb, 16);
        float ca = anim("ac" + id, confirming, 14);
        int base = primary ? lerp(BUTTON, BUTTON_HI, ha) : lerp(0x0FFFFFFF, 0x1CFFFFFF, ha);
        c.round(bx, by, bw, bh, d(9), lerp(base, 0x40E5484D, ca));
        if (!primary) {
            c.ring(bx, by, bw, bh, d(9), hair(), lerp(lerp(0x14FFFFFF, T(0x668F87F1), ha), 0xB3E5484D, ca));
        }
        int col = primary ? WHITE : lerp(lerp(DIM, TEXT, ha), WHITE, ca);
        int icol = done ? 0xFF6EE7B7 : primary ? WHITE : lerp(col, ACCENT_HI, ha * (1f - ca));
        c.iconMid(ic, bx + d(14) + is / 2f, cy, is, icol);
        c.textMid(text, bx + d(14) + is + d(8), cy, fs(12f), Weight.SEMIBOLD, col);
        return bw;
    }

    /** Fejléc a Profilok és a Billentyűk oldalon: ikoncsempe, cím, alcím. */
    private void pageHeader(String icon, String title, String sub, int cx, int top, int right) {
        int ts = d(44);
        int ty = top + d(17) - ts / 2;
        c.shadow(cx, ty, ts, ts, d(12), d(12), T(0x707B72EE));
        c.round(cx, ty, ts, ts, d(12), ACCENT_TILE);
        c.iconMid(icon, cx + ts / 2f, ty + ts / 2f, d(22), WHITE);
        int textX = cx + ts + d(14);
        float maxW = right - textX;
        c.text(title, textX, top + d(15), fs(19f), Weight.BOLD, TEXT);
        c.text(Canvas.ellipsize(sub, maxW, fs(11.5f), Weight.REGULAR), textX, top + d(33), fs(11.5f), Weight.REGULAR,
                DIM);
    }

    // ── Profilok ─────────────────────────────────────────────────────

    private void profilesView(int cx, int cr, int top, int closeX, int bottom, int slide) {
        int cw = cr - cx;
        pageHeader("layers", "Profilok", "Mentsd el a modulok beállítását, és válts köztük egy kattintással.", cx,
                top, closeX - d(16));

        // új profil: név és mentés
        int fy = top + d(58);
        int fh = d(40);
        int btnW = d(150);
        int fw = cw - btnW - d(10);
        nameField(cx, fy, fw, fh);
        boolean can = ModuleManager.profileName(profileName) != null;
        int bx = cx + fw + d(10);
        boolean hb = can && hit(bx, fy, btnW, fh, (b, px) -> saveNewProfile());
        float ha = anim("psave", hb, 16);
        c.round(bx, fy, btnW, fh, d(11), can ? lerp(BUTTON, BUTTON_HI, ha) : 0x14FFFFFF);
        String bl = "Mentés profilként";
        int is = d(15);
        float lw = Canvas.textWidth(bl, fs(12.5f), Weight.SEMIBOLD);
        float gx = bx + (btnW - (is + d(8) + lw)) / 2f;
        int bc = can ? WHITE : FAINT;
        c.iconMid("save", gx + is / 2f, fy + fh / 2f, is, bc);
        c.textMid(bl, gx + is + d(8), fy + fh / 2f, fs(12.5f), Weight.SEMIBOLD, bc);

        int gy = fy + fh + d(16);
        int gh = bottom - gy;
        int[] area = {cx - d(6), gy, cw + d(12), gh};
        int oy = Math.round(scroll);
        int y0 = gy + d(2) - oy + slide;
        int y = y0;
        c.clip(area[0], area[1], area[2], area[3]);
        clip = area;
        try {
            if (profileList.isEmpty()) {
                int my0 = gy + gh / 2 - d(36);
                c.iconMid("layers", cx + cw / 2f, my0, d(30), mul(FAINT, 0.7f));
                c.textCenter("Még nincs profilod", cx + cw / 2f, my0 + d(36), fs(14f), Weight.SEMIBOLD, DIM);
                c.textCenter("Adj nevet a mostani beállításaidnak, például „PvP” vagy „Építkezés”, és mentsd el.",
                        cx + cw / 2f, my0 + d(56), fs(11f), Weight.REGULAR, FAINT);
            }
            String active = ModuleManager.get().activeProfile();
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy. MM. dd. HH:mm");
            for (ModuleManager.Profile pr : profileList) {
                y += profileRow(pr, pr.name().equals(active), fmt, cx, y, cw) + d(8);
            }
            edgeFades(area, oy);
        } finally {
            c.unclip();
            clip = null;
        }
        int contentH = y - y0 + d(4);
        maxScroll = Math.max(0, contentH - gh);
        scrollTarget = Mth.clamp(scrollTarget, 0, maxScroll);
        scroll = Mth.clamp(scroll, 0, maxScroll);
        scrollbar(cr + d(9), gy, gh, contentH);
    }

    private int profileRow(ModuleManager.Profile pr, boolean active, SimpleDateFormat fmt, int x, int y, int w) {
        int rh = d(58);
        String key = "prof:" + pr.name();
        boolean rowHov = hover(x, y, w, rh);
        float hv = anim("row" + key, rowHov, 16);
        float ea = anim("pa" + key, active, 14);
        c.round(x, y, w, rh, d(12), lerp(0x09FFFFFF, 0x10FFFFFF, hv));
        if (ea > 0.01f) {
            c.ring(x, y, w, rh, d(12), hair(), mul(T(0x8C8F87F1), ea));
        }
        int ts = d(34);
        int tx = x + d(14);
        float cy = y + rh / 2f;
        c.round(tx, Math.round(cy - ts / 2f), ts, ts, d(10), lerp(0x14FFFFFF, ACCENT_TILE, ea));
        c.iconMid("layers", tx + ts / 2f, cy, d(17), lerp(DIM, WHITE, ea));
        int textX = tx + ts + d(12);

        int right = x + w - d(12);
        String n = pr.name();
        int dw = pill(key + ":del", "trash", "Törlés", right, cy, true, false, () -> {
            ModuleManager.get().deleteProfile(n);
            refreshProfiles();
        });
        right -= dw + d(8);
        int ow = pill(key + ":over", "save", "Felülírás", right, cy, true, false, () -> {
            ModuleManager.get().saveProfile(n);
            refreshProfiles();
        });
        right -= ow + d(8);
        int lw = pill(key + ":load", "check", "Betöltés", right, cy, false, true, () -> {
            ModuleManager.get().loadProfile(n);
            refreshProfiles();
        });
        right -= lw + d(14);

        float maxW = right - textX;
        float nw = c.text(Canvas.ellipsize(n, maxW, fs(13.5f), Weight.SEMIBOLD), textX, cy - d(2), fs(13.5f),
                Weight.SEMIBOLD, TEXT);
        if (active && textX + nw + d(60) < right) {
            String badge = "AKTÍV";
            int bw = Math.round(Canvas.textWidth(badge, fs(9f), Weight.BOLD)) + d(12);
            int bh = d(16);
            int bx = Math.round(textX + nw + d(8));
            c.round(bx, Math.round(cy - d(2) - d(10) - bh / 2f + d(4)), bw, bh, bh / 2, T(0x478F87F1));
            c.textCenter(badge, bx + bw / 2f, cy - d(2) - d(10) + d(4), fs(9f), Weight.BOLD, ACCENT_HI);
        }
        c.text("Mentve: " + fmt.format(new Date(pr.modified())), textX, cy + d(14), fs(10.5f), Weight.REGULAR, FAINT);
        return rh;
    }

    private void saveNewProfile() {
        if (ModuleManager.get().saveProfile(profileName)) {
            profileName = "";
            nameFocus = false;
            refreshProfiles();
        }
    }

    private void nameField(int x, int y, int w, int h) {
        boolean hov = hover(x, y, w, h);
        hits.add(new Hit(x, y, w, h, null, true, (b, px) -> nameFocus = true));
        wantBeam |= hov;
        float f = anim("nameFocus", nameFocus, 16);
        float hv = anim("nameHov", hov, 16);
        c.round(x, y, w, h, d(11), lerp(0x0CFFFFFF, 0x14FFFFFF, Math.max(hv, f * 0.6f)));
        c.ring(x, y, w, h, d(11), hair(), lerp(0x17FFFFFF, T(0xCC8F87F1), f));
        c.iconMid("plus", x + d(19), y + h / 2f, d(15), lerp(FAINT, ACCENT_HI, f));
        float tx = x + d(36);
        float cy = y + h / 2f;
        boolean caret = nameFocus && (Util.getMillis() / 530) % 2 == 0;
        float tw = 0;
        if (profileName.isEmpty()) {
            c.textMid("Új profil neve…", tx, cy, fs(12.5f), Weight.REGULAR, FAINT);
        } else {
            tw = c.textMid(profileName, tx, cy, fs(12.5f), Weight.REGULAR, TEXT);
        }
        if (caret) {
            c.fill(Math.round(tx + tw + (tw > 0 ? 1 : 0)), y + d(11), Math.max(1, Math.round(u)), h - d(22), ACCENT_HI);
        }
    }

    // ── Billentyűk ───────────────────────────────────────────────────

    private void keysView(int cx, int cr, int top, int closeX, int bottom, int slide) {
        int cw = cr - cx;
        pageHeader("keyboard", "Billentyűk", "A Lunarya gyorsbillentyűi és a modulok be- és kikapcsoló billentyűi.",
                cx, top, closeX - d(16));
        int gy = top + d(58);
        int gh = bottom - gy;
        int[] area = {cx - d(6), gy, cw + d(12), gh};
        int oy = Math.round(scroll);
        int y0 = gy + d(2) - oy + slide;
        int y = y0;
        c.clip(area[0], area[1], area[2], area[3]);
        clip = area;
        try {
            c.text("LUNARYA", cx + d(6), y + d(12), fs(10.5f), Weight.BOLD, FAINT);
            y += d(24);
            for (KeyMapping km : Keybinds.ALL) {
                y += mappingRow(km, cx, y, cw) + d(8);
            }
            y += d(8);
            c.text("MODULOK  ·  BE- ÉS KIKAPCSOLÁS", cx + d(6), y + d(12), fs(10.5f), Weight.BOLD, FAINT);
            y += d(24);
            List<Module> mods = new ArrayList<>(ModuleManager.get().modules());
            if (cs.sort.index() == 1) {
                mods.sort((a, b) -> HU.compare(a.name, b.name));
            }
            for (Module m : mods) {
                y += settingRow(m.id, m.keybind, cx, y, cw, m.name) + d(8);
            }
            edgeFades(area, oy);
        } finally {
            c.unclip();
            clip = null;
        }
        int contentH = y - y0 + d(4);
        maxScroll = Math.max(0, contentH - gh);
        scrollTarget = Mth.clamp(scrollTarget, 0, maxScroll);
        scroll = Mth.clamp(scroll, 0, maxScroll);
        scrollbar(cr + d(9), gy, gh, contentH);
    }

    private int mappingRow(KeyMapping km, int x, int y, int w) {
        int rh = d(52);
        String key = "map:" + km.getName();
        boolean rowHov = hover(x, y, w, rh);
        float hv = anim("row" + key, rowHov, 16);
        c.round(x, y, w, rh, d(12), lerp(0x09FFFFFF, 0x10FFFFFF, hv));
        float cy = y + rh / 2f;
        c.textMid(Component.translatable(km.getName()).getString(), x + d(18), cy, fs(13f), Weight.SEMIBOLD, TEXT);
        boolean wait = listeningMapping == km;
        String v = wait ? "Nyomj egy billentyűt…" : km.getTranslatedKeyMessage().getString();
        keyButton(key, v, wait, !km.isUnbound(), rowHov && !km.isDefault(), x + w - d(18), cy, (btn, px) -> {
            if (btn == InputConstants.MOUSE_BUTTON_RIGHT) {
                km.setKey(km.getDefaultKey());
                applyMappings();
                listeningMapping = null;
            } else {
                listeningMapping = wait ? null : km;
            }
        }, "Jobb klikk: alapértelmezett");
        return rh;
    }

    private void applyMappings() {
        KeyMapping.resetMapping();
        minecraft.options.save();
    }

    // ── Kliens beállításai ───────────────────────────────────────────

    private void clientView(int cx, int cr, int top, int closeX, int bottom, int slide) {
        int cw = cr - cx;

        // vissza
        int bs = d(34);
        boolean hb = hit(cx, top, bs, bs, (b, x) -> back());
        float hba = anim("back", hb, 16);
        c.round(cx, top, bs, bs, d(10), lerp(0x0FFFFFFF, 0x1FFFFFFF, hba));
        c.iconMid("chevron_left", cx + bs / 2f - Math.round(hba * d(1)), top + bs / 2f, d(16), lerp(DIM, TEXT, hba));

        int ts = d(44);
        int tx = cx + bs + d(14);
        int ty = top + bs / 2 - ts / 2;
        c.shadow(tx, ty, ts, ts, d(12), d(12), T(0x707B72EE));
        c.round(tx, ty, ts, ts, d(12), ACCENT_TILE);
        c.iconMid("cog", tx + ts / 2f, ty + ts / 2f, d(23), WHITE);
        int textX = tx + ts + d(14);
        float maxW = closeX - d(16) - textX;
        c.text("Beállítások", textX, top + d(15), fs(19f), Weight.BOLD, TEXT);
        c.text(Canvas.ellipsize("A Lunarya kliens megjelenése, a HUD, a teljesítmény és a Discord", maxW, fs(11.5f),
                Weight.REGULAR), textX, top + d(33), fs(11.5f), Weight.REGULAR, DIM);

        int gy = top + d(58);
        int gh = bottom - gy;
        int[] area = {cx - d(6), gy, cw + d(12), gh};
        int oy = Math.round(scroll);
        int y0 = gy + d(2) - oy + slide;
        int y = y0;
        c.clip(area[0], area[1], area[2], area[3]);
        clip = area;
        try {
            boolean first = true;
            for (ClientSettings.Section sec : cs.sections()) {
                if (sec.title().equals("Discord") && !hu.lunarya.client.DiscordPresence.available()) {
                    // a launcher még nem kapott Discord-alkalmazást: nincs mit beállítani
                    continue;
                }
                if (!first) {
                    y += d(8);
                }
                first = false;
                c.text(sec.title().toUpperCase(Locale.ROOT), cx + d(6), y + d(12), fs(10.5f), Weight.BOLD, FAINT);
                y += d(24);
                for (Setting<?> s : sec.items()) {
                    if (s.visible()) {
                        y += settingRow("client", s, cx, y, cw) + d(8);
                    }
                }
            }
            y += d(4);
            edgeFades(area, oy);
        } finally {
            c.unclip();
            clip = null;
        }
        int contentH = y - y0 + d(4);
        maxScroll = Math.max(0, contentH - gh);
        scrollTarget = Mth.clamp(scrollTarget, 0, maxScroll);
        scroll = Mth.clamp(scroll, 0, maxScroll);
        scrollbar(cr + d(9), gy, gh, contentH);
    }

    /** Másodlagos gomb ikonnal; visszaadja a szélességét. */
    private int actionButton(String icon, String label, int x, int y, Runnable action) {
        int bh = d(36);
        int is = d(15);
        float lw = Canvas.textWidth(label, fs(12f), Weight.SEMIBOLD);
        int bw = Math.round(d(16) + is + d(8) + lw + d(18));
        boolean h = hit(x, y, bw, bh, (b, px) -> action.run());
        float ha = anim("btn" + label, h, 16);
        c.round(x, y, bw, bh, d(10), lerp(0x0FFFFFFF, 0x1CFFFFFF, ha));
        c.ring(x, y, bw, bh, d(10), hair(), lerp(0x14FFFFFF, T(0x668F87F1), ha));
        int col = lerp(DIM, TEXT, ha);
        c.iconMid(icon, x + d(16) + is / 2f, y + bh / 2f, is, lerp(col, ACCENT_HI, ha));
        c.textMid(label, x + d(16) + is + d(8), y + bh / 2f, fs(12f), Weight.SEMIBOLD, col);
        return bw;
    }

    // ── Bevitel ──────────────────────────────────────────────────────

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        updateMouse();
        searchFocus = false;
        nameFocus = false;
        listening = null;
        listeningMapping = null;
        for (int i = hits.size() - 1; i >= 0; i--) {
            Hit h = hits.get(i);
            if (h.contains(mx, my)) {
                h.action().run(e.button(), mx);
                if (!h.text()) {
                    click();
                }
                return true;
            }
        }
        return super.mouseClicked(e, doubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (dragging != null) {
            updateMouse();
            dragging.setFraction((double) (mx - dragX) / dragW);
            return true;
        }
        return super.mouseDragged(e, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        if (dragging != null) {
            dragging = null;
            return true;
        }
        return super.mouseReleased(e);
    }

    @Override
    public boolean mouseScrolled(double x, double y, double sx, double sy) {
        scrollTarget = Mth.clamp(scrollTarget - (float) sy * d(56), 0, maxScroll);
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        int k = e.key();
        if (listeningMapping != null) {
            KeyMapping km = listeningMapping;
            if (k == InputConstants.KEY_BACKSPACE || k == InputConstants.KEY_DELETE) {
                km.setKey(InputConstants.UNKNOWN);
            } else if (k != InputConstants.KEY_ESCAPE) {
                km.setKey(InputConstants.getKey(e));
            }
            applyMappings();
            listeningMapping = null;
            return true;
        }
        if (nameFocus) {
            if (k == InputConstants.KEY_ESCAPE) {
                nameFocus = false;
            } else if (k == InputConstants.KEY_RETURN || k == InputConstants.KEY_NUMPADENTER) {
                saveNewProfile();
            } else if (k == InputConstants.KEY_BACKSPACE && !profileName.isEmpty()) {
                profileName = e.hasControlDown() ? ""
                        : profileName.substring(0, profileName.offsetByCodePoints(profileName.length(), -1));
            }
            return true;
        }
        if (listening != null) {
            // gyorsbillentyű megadása: Esc mégse, Backspace/Delete törlés
            if (k == InputConstants.KEY_BACKSPACE || k == InputConstants.KEY_DELETE) {
                listening.set(-1);
            } else if (k != InputConstants.KEY_ESCAPE) {
                listening.set(k);
            }
            listening = null;
            return true;
        }
        if (k == InputConstants.KEY_ESCAPE) {
            if (selected != null || clientView) {
                back();
            } else if (!query.isEmpty() || searchFocus) {
                query = "";
                searchFocus = false;
                resetScroll();
            } else {
                onClose();
            }
            return true;
        }
        if (Keybinds.MENU.matches(e)) {
            onClose();
            return true;
        }
        if (gridActive() && k == InputConstants.KEY_BACKSPACE && !query.isEmpty()) {
            query = e.hasControlDown() ? "" : query.substring(0, query.offsetByCodePoints(query.length(), -1));
            searchFocus = true;
            resetScroll();
            return true;
        }
        return super.keyPressed(e);
    }

    @Override
    public boolean charTyped(CharacterEvent e) {
        if (nameFocus && e.isAllowedChatCharacter()) {
            if (profileName.length() < 32) {
                profileName += e.codepointAsString();
            }
            return true;
        }
        if (listening == null && gridActive() && e.isAllowedChatCharacter()) {
            if (query.length() < 32) {
                query += e.codepointAsString();
                resetScroll();
            }
            searchFocus = true;
            return true;
        }
        return super.charTyped(e);
    }
}
