package hu.lunarya.client.gui;

import com.mojang.blaze3d.platform.InputConstants;
import hu.lunarya.client.Keybinds;
import hu.lunarya.client.gui.ui.Canvas;
import hu.lunarya.client.gui.ui.TextCache.Weight;
import hu.lunarya.client.module.ClientSettings;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.ModuleManager;
import hu.lunarya.client.module.Setting;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/**
 * HUD-szerkesztő: a bekapcsolt HUD-modulok egérrel húzhatók (a képernyő szélei,
 * közepe és egymás széle felé illesztővonalakkal), görgővel méretezhetők,
 * jobb klikkre a beállításaik nyílnak meg.
 */
public final class HudEditorScreen extends Screen {
    private static final int SNAP = 4;
    /** A szerkesztő rácsának osztása GUI-egységben. */
    private static final int GRID = 10;

    private final Screen parent;
    private final Canvas canvas = new Canvas();
    private HudModule dragging;
    private int grabDx;
    private int grabDy;
    private int guideX = Integer.MIN_VALUE;
    private int guideY = Integer.MIN_VALUE;

    public HudEditorScreen(Screen parent) {
        super(Component.literal("HUD szerkesztése"));
        this.parent = parent;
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

    private List<HudModule> modules() {
        List<HudModule> out = new ArrayList<>();
        for (HudModule h : ModuleManager.get().hudModules()) {
            if (h.isEnabled()) {
                out.add(h);
            }
        }
        return out;
    }

    private HudModule at(double mx, double my) {
        List<HudModule> list = modules();
        for (int i = list.size() - 1; i >= 0; i--) {
            HudModule h = list.get(i);
            if (h.lastW > 0 && mx >= h.lastX && my >= h.lastY && mx < h.lastX + h.lastW && my < h.lastY + h.lastH) {
                return h;
            }
        }
        return null;
    }

    private int[] doneRect() {
        return new int[] {width / 2 + 4, height / 2 + 10, 80, 20};
    }

    private int[] menuRect() {
        return new int[] {width / 2 - 84, height / 2 + 10, 80, 20};
    }

    // ── Rajzolás ─────────────────────────────────────────────────────

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        // Világban nincs elmosás: a játék látszódjon, hogy jól lehessen igazítani.
        // A főmenüből nyitva a menü háttere (panoráma) kerül mögé.
        if (minecraft.level == null) {
            super.extractBackground(g, mouseX, mouseY, partialTick);
        }
        g.fill(0, 0, width, height, 0x48000000);
        if (ClientSettings.get().editorGrid.on()) {
            for (int x = GRID; x < width; x += GRID) {
                g.fill(x, 0, x + 1, height, 0x0CFFFFFF);
            }
            for (int y = GRID; y < height; y += GRID) {
                g.fill(0, y, width, y + 1, 0x0CFFFFFF);
            }
        }
        g.fill(width / 2, 0, width / 2 + 1, height, 0x18FFFFFF);
        g.fill(0, height / 2, width, height / 2 + 1, 0x18FFFFFF);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        super.extractRenderState(g, mouseX, mouseY, partialTick);
        List<HudModule> list = modules();
        for (HudModule h : list) {
            h.render(g, width, height, true);
        }
        HudModule hover = dragging != null ? dragging : at(mouseX, mouseY);
        for (HudModule h : list) {
            if (h.lastW <= 0) {
                continue;
            }
            int c = h == dragging ? Theme.t(Draw.ACCENT_HI) : h == hover ? Theme.t(0xD0C9C4FF) : Theme.t(0x55C9C4FF);
            if (h == hover) {
                Draw.round(g, h.lastX - 1, h.lastY - 1, h.lastW + 2, h.lastH + 2, 2, Theme.t(0x22C9C4FF));
            }
            Draw.outline(g, h.lastX - 1, h.lastY - 1, h.lastW + 2, h.lastH + 2, 2, c);
        }
        if (dragging != null) {
            if (guideX != Integer.MIN_VALUE) {
                g.fill(guideX, 0, guideX + 1, height, Theme.t(0xB0C9C4FF));
            }
            if (guideY != Integer.MIN_VALUE) {
                g.fill(0, guideY, width, guideY + 1, Theme.t(0xB0C9C4FF));
            }
        }
        if (hover != null) {
            label(g, hover);
        }
        if (dragging == null) {
            help(g, mouseX, mouseY);
        }
    }

    private static int px(float v, float k) {
        return Math.round(v * k);
    }

    /** A modul neve és mérete egy kis címkén a modul fölött (élsimított szöveggel). */
    private void label(GuiGraphicsExtractor g, HudModule h) {
        String text = h.name + "  ·  " + Math.round(h.scale.get() * 100) + "%";
        canvas.begin(g);
        try {
            float k = canvas.scale();
            float size = 6.5f * k;
            float tw = Canvas.textWidth(text, size, Weight.SEMIBOLD) / k;
            float w = tw + 10;
            float lh = 13;
            float x = Math.max(2, Math.min(width - w - 2, h.lastX));
            float y = h.lastY - lh - 3 >= 2 ? h.lastY - lh - 3 : h.lastY + h.lastH + 3;
            canvas.round(px(x, k), px(y, k), px(w, k), px(lh, k), px(4, k), Theme.t(0xF02E2470));
            canvas.ring(px(x, k), px(y, k), px(w, k), px(lh, k), px(4, k), 1, Theme.t(0x408F87F1));
            canvas.textMid(text, (x + 5) * k, (y + lh / 2f) * k, size, Weight.SEMIBOLD, Theme.t(Draw.ACCENT_HI));
        } finally {
            canvas.end();
        }
    }

    private void help(GuiGraphicsExtractor g, int mx, int my) {
        int w = 244;
        int h = 76;
        int x = width / 2 - w / 2;
        int y = height / 2 - 38;
        canvas.begin(g);
        try {
            float k = canvas.scale();
            int bx = px(x, k);
            int by = px(y, k);
            int bw = px(w, k);
            int bh = px(h, k);
            canvas.shadow(bx, by, bw, bh, px(9, k), px(14, k), 0x90000000);
            canvas.round(bx, by, bw, bh, px(9, k), Theme.t(0xF22A2166));
            canvas.ring(bx, by, bw, bh, px(9, k), 1, Theme.t(0x33C9C4FF));
            String title = "HUD szerkesztése";
            float ts = 9.5f * k;
            float tw = Canvas.textWidth(title, ts, Weight.BOLD);
            int is = px(9, k);
            float tx = width / 2f * k - (tw + is + px(5, k)) / 2f;
            float ty = (y + 17) * k;
            canvas.iconMid("move", tx + is / 2f, ty, is, Theme.t(Draw.ACCENT_HI));
            canvas.textMid(title, tx + is + px(5, k), ty, ts, Weight.BOLD, Draw.TEXT);
            canvas.textCenter("Húzd a modulokat  ·  Görgő: méret  ·  Jobb klikk: beállítások", width / 2f * k,
                    (y + 33) * k, 6.5f * k, Weight.REGULAR, Draw.DIM);
            button(menuRect(), "grid", "Modulok", false, in(mx, my, menuRect()), k);
            button(doneRect(), "check", "Kész", true, in(mx, my, doneRect()), k);
        } finally {
            canvas.end();
        }
    }

    private void button(int[] r, String icon, String label, boolean primary, boolean hov, float k) {
        int x = px(r[0], k);
        int y = px(r[1], k);
        int w = px(r[2], k);
        int h = px(r[3], k);
        int rad = px(6, k);
        if (primary) {
            canvas.round(x, y, w, h, rad, hov ? Theme.t(0xFF837AF5) : Theme.t(0xFF6D64E8));
        } else {
            canvas.round(x, y, w, h, rad, hov ? 0x26FFFFFF : 0x12FFFFFF);
            canvas.ring(x, y, w, h, rad, 1, hov ? Theme.t(0x668F87F1) : 0x1FFFFFFF);
        }
        int color = primary || hov ? 0xFFFFFFFF : Draw.TEXT;
        float size = 7f * k;
        int is = px(8, k);
        float lw = Canvas.textWidth(label, size, Weight.SEMIBOLD);
        float gx = x + (w - (is + px(4, k) + lw)) / 2f;
        canvas.iconMid(icon, gx + is / 2f, y + h / 2f, is, color);
        canvas.textMid(label, gx + is + px(4, k), y + h / 2f, size, Weight.SEMIBOLD, color);
    }

    private static boolean in(double mx, double my, int[] r) {
        return mx >= r[0] && my >= r[1] && mx < r[0] + r[2] && my < r[1] + r[3];
    }

    // ── Bevitel ──────────────────────────────────────────────────────

    @Override
    public boolean mouseClicked(MouseButtonEvent e, boolean doubleClick) {
        double mx = e.x();
        double my = e.y();
        HudModule h = at(mx, my);
        if (e.button() == InputConstants.MOUSE_BUTTON_LEFT && h != null) {
            dragging = h;
            grabDx = (int) mx - h.lastX;
            grabDy = (int) my - h.lastY;
            return true;
        }
        if (e.button() == InputConstants.MOUSE_BUTTON_RIGHT && h != null) {
            ModMenuScreen menu = parent instanceof ModMenuScreen p ? p : new ModMenuScreen(null);
            menu.openSettings(h);
            ModuleManager.get().saveIfDirty();
            minecraft.gui.setScreen(menu);
            return true;
        }
        if (e.button() == InputConstants.MOUSE_BUTTON_LEFT && in(mx, my, doneRect())) {
            ModuleManager.get().saveIfDirty();
            minecraft.gui.setScreen(null);
            return true;
        }
        if (e.button() == InputConstants.MOUSE_BUTTON_LEFT && in(mx, my, menuRect())) {
            onClose();
            return true;
        }
        return super.mouseClicked(e, doubleClick);
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent e, double dx, double dy) {
        if (dragging == null) {
            return super.mouseDragged(e, dx, dy);
        }
        int w = dragging.lastW;
        int h = dragging.lastH;
        int x = (int) Math.round(e.x()) - grabDx;
        int y = (int) Math.round(e.y()) - grabDy;
        x = Math.max(0, Math.min(width - w, x));
        y = Math.max(0, Math.min(height - h, y));

        ClientSettings cs = ClientSettings.get();
        if (cs.editorGrid.on()) {
            // rácsra illesztés
            x = Math.max(0, Math.min(width - w, Math.round(x / (float) GRID) * GRID));
            y = Math.max(0, Math.min(height - h, Math.round(y / (float) GRID) * GRID));
        }
        if (!cs.snapGuides.on()) {
            guideX = Integer.MIN_VALUE;
            guideY = Integer.MIN_VALUE;
            dragging.moveTo(x, y, width, height);
            return true;
        }

        // Illesztés: képernyőszél, közép, más elemek szélei
        List<int[]> xs = new ArrayList<>();
        List<int[]> ys = new ArrayList<>();
        xs.add(new int[] {0, 0});
        xs.add(new int[] {width - w, width - 1});
        xs.add(new int[] {(width - w) / 2, width / 2});
        ys.add(new int[] {0, 0});
        ys.add(new int[] {height - h, height - 1});
        ys.add(new int[] {(height - h) / 2, height / 2});
        for (HudModule o : modules()) {
            if (o == dragging || o.lastW <= 0) {
                continue;
            }
            xs.add(new int[] {o.lastX, o.lastX});
            xs.add(new int[] {o.lastX + o.lastW - w, o.lastX + o.lastW});
            ys.add(new int[] {o.lastY, o.lastY});
            ys.add(new int[] {o.lastY + o.lastH - h, o.lastY + o.lastH});
            ys.add(new int[] {o.lastY + o.lastH + 3, o.lastY + o.lastH + 1});
            ys.add(new int[] {o.lastY - h - 3, o.lastY - 2});
        }
        guideX = Integer.MIN_VALUE;
        guideY = Integer.MIN_VALUE;
        int best = SNAP + 1;
        for (int[] c : xs) {
            int d = Math.abs(c[0] - x);
            if (d < best) {
                best = d;
                guideX = c[1];
                x = c[0];
            }
        }
        best = SNAP + 1;
        for (int[] c : ys) {
            int d = Math.abs(c[0] - y);
            if (d < best) {
                best = d;
                guideY = c[1];
                y = c[0];
            }
        }
        dragging.moveTo(x, y, width, height);
        return true;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent e) {
        if (dragging != null) {
            dragging = null;
            guideX = Integer.MIN_VALUE;
            guideY = Integer.MIN_VALUE;
            return true;
        }
        return super.mouseReleased(e);
    }

    @Override
    public boolean mouseScrolled(double x, double y, double sx, double sy) {
        HudModule h = at(x, y);
        if (h != null && sy != 0) {
            Setting.Num s = h.scale;
            s.set(Math.max(s.min, Math.min(s.max, Math.round((s.get() + (sy > 0 ? 0.05 : -0.05)) * 100) / 100.0)));
            return true;
        }
        return super.mouseScrolled(x, y, sx, sy);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (Keybinds.MENU.matches(e)) {
            onClose();
            return true;
        }
        HudModule h = at(minecraft.mouseHandler.getScaledXPos(minecraft.getWindow()),
                minecraft.mouseHandler.getScaledYPos(minecraft.getWindow()));
        if (h != null) {
            int dx = e.key() == InputConstants.KEY_LEFT ? -1 : e.key() == InputConstants.KEY_RIGHT ? 1 : 0;
            int dy = e.key() == InputConstants.KEY_UP ? -1 : e.key() == InputConstants.KEY_DOWN ? 1 : 0;
            if (dx != 0 || dy != 0) {
                h.moveTo(h.lastX + dx, h.lastY + dy, width, height);
                return true;
            }
        }
        return super.keyPressed(e);
    }
}
