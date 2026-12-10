package hu.lunarya.client.module;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import hu.lunarya.client.gui.Draw;
import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.gui.ui.TextCache.Weight;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.util.Mth;
import net.minecraft.world.item.Item;
import org.joml.Matrix3x2fStack;

/**
 * A képernyőn megjelenő (HUD) modul. A helyét a képernyő egy pontjához
 * (bal/közép/jobb × fent/közép/lent) viszonyítva tárolja, így átméretezéskor
 * és más GUI-méretnél is a helyén marad.
 */
public abstract class HudModule extends Module {
    /** Szövegszín-választék (utána a „szivárvány” és az „egyéni”). */
    public static final String[] COLOR_NAMES = {"Levendula", "Fehér", "Égkék", "Rózsa", "Menta", "Arany", "Szivárvány",
            "Egyéni"};
    private static final int[] COLORS = {0xFFC9C4FF, 0xFFFFFFFF, 0xFF7DD3FC, 0xFFF9A8D4, 0xFF86EFAC, 0xFFFCD34D};
    private static final int RAINBOW = 6;
    private static final int CUSTOM = 7;

    /** Háttérszínek (az utolsó a szövegszín sötét árnyalata). */
    private static final String[] BG_NAMES = {"Lila", "Fekete", "Éjkék", "Grafit", "Szövegszín szerint"};
    private static final int[] BG_RGB = {0x261C60, 0x000000, 0x0F1A3A, 0x26262E};

    /** Az érték (pl. a szám az „FPS: 144”-ben) színe. */
    private static final String[] VALUE_NAMES = {"Fehér", "Mint a felirat", "Levendula", "Égkék", "Rózsa", "Menta",
            "Arany", "Szürke"};
    private static final int[] VALUE_COLORS = {0xFFFFFFFF, 0, 0xFFC9C4FF, 0xFF7DD3FC, 0xFFF9A8D4, 0xFF86EFAC,
            0xFFFCD34D, 0xFFB4B1C8};

    private static final Weight[] WEIGHTS = {Weight.REGULAR, Weight.SEMIBOLD, Weight.BOLD};

    public final Setting.Num scale = style(new Setting.Num("scale", "Méret", 1.0, 0.5, 2.0, 0.05, "%"));
    public final Setting.Bool background;
    public final Setting.Choice bgColor;
    public final Setting.Num bgOpacity;
    public final Setting.Num radius;
    public final Setting.Bool border;
    public final Setting.Choice color;
    public final Setting.Num hue;
    public final Setting.Num saturation;
    public final Setting.Choice shadow;
    public final Setting.Choice weight;

    private final int defAx;
    private final int defAy;
    private final int defOx;
    private final int defOy;
    /** Igazítás: 0 = bal/fent, 1 = közép, 2 = jobb/lent. */
    private int ax;
    private int ay;
    private int ox;
    private int oy;

    /** Az utolsó rajzolás helye képernyő-koordinátában (a HUD-szerkesztőhöz). */
    public int lastX;
    public int lastY;
    public int lastW;
    public int lastH;

    protected HudModule(String id, String name, String description, Category category, Item icon, boolean enabled,
            boolean background, int ax, int ox, int ay, int oy) {
        super(id, name, description, category, icon, enabled);
        this.background = style(new Setting.Bool("background", "Háttér", background));
        this.bgColor = style(new Setting.Choice("bgcolor", "Háttérszín", 0, BG_NAMES));
        this.bgOpacity = style(new Setting.Num("bgopacity", "Háttér átlátszatlansága", 0.5, 0.1, 1.0, 0.05, "%"));
        this.radius = style(new Setting.Num("radius", "Lekerekítés", 3, 0, 8, 1, " px"));
        this.border = style(new Setting.Bool("border", "Keret", false));
        this.color = style(new Setting.Choice("color", "Szín", 0, COLOR_NAMES));
        this.hue = style(new Setting.Num("hue", "Árnyalat", 260, 0, 360, 5, "°"));
        this.saturation = style(new Setting.Num("sat", "Telítettség", 0.45, 0, 1, 0.05, "%"));
        this.shadow = style(new Setting.Choice("shadow", "Szövegárnyék", 0, "Automatikus", "Be", "Ki"));
        this.weight = style(new Setting.Choice("weight", "Betűvastagság", 1, "Normál", "Félkövér", "Vastag"));
        Setting.Bool bg = this.background;
        this.bgColor.showIf(bg::on);
        this.bgOpacity.showIf(bg::on);
        this.radius.showIf(() -> bg.on() || border.on());
        this.hue.showIf(() -> color.index() == CUSTOM);
        this.saturation.showIf(() -> color.index() == CUSTOM);
        this.defAx = ax;
        this.defAy = ay;
        this.defOx = ox;
        this.defOy = oy;
        resetPosition();
    }

    /** Méret skálázás nélkül; 0 = most nincs mit mutatni. */
    public abstract int width(boolean editing);

    public abstract int height(boolean editing);

    /** Rajzolás a (0, 0) ponttól, `width × height` területen (a skálázást a hívó intézi). */
    protected abstract void draw(GuiGraphicsExtractor g, int w, int h, boolean editing);

    protected static Font font() {
        return mc().font;
    }

    /** Megjelenési beállítás felvétele (a menüben a „Megjelenés” csoportba kerül). */
    protected final <S extends Setting<?>> S style(S s) {
        s.markAppearance();
        return add(s);
    }

    /** Az érték színének beállítása (a szöveges HUD-elemekhez). */
    protected final Setting.Choice valueColorSetting() {
        return style(new Setting.Choice("valuecolor", "Értékszín", 0, VALUE_NAMES));
    }

    /** A kiválasztott szövegszín (szivárványnál időben változik, `offset` szerint eltolva). */
    public int textColor(float offset) {
        int i = color.index();
        if (i == RAINBOW) {
            return Draw.chroma(offset);
        }
        if (i == CUSTOM) {
            return 0xFF000000 | Draw.hsv(hue.f() / 360f, saturation.f(), 1f);
        }
        return COLORS[Math.min(i, COLORS.length - 1)];
    }

    /** Az érték színe a `valueColorSetting()` szerint. */
    protected int valueColor(Setting.Choice c, float offset) {
        int i = Math.min(c.index(), VALUE_COLORS.length - 1);
        return i == 1 ? textColor(offset) : VALUE_COLORS[i];
    }

    /** A háttér színe az átlátszósággal együtt. */
    public int bgArgb() {
        int i = bgColor.index();
        int rgb = i < BG_RGB.length ? BG_RGB[i] : Draw.lerp(0xFF000000, textColor(0f), 0.3f) & 0xFFFFFF;
        int a = Math.round(Math.max(0f, Math.min(1f, bgOpacity.f())) * 255f);
        return (a << 24) | rgb;
    }

    /** Legyen-e árnyéka a szövegnek; `auto` az elem saját alapértelmezése. */
    protected boolean shadow(boolean auto) {
        return switch (shadow.index()) {
            case 1 -> true;
            case 2 -> false;
            default -> auto;
        };
    }

    public Weight fontWeight() {
        return WEIGHTS[Math.min(weight.index(), WEIGHTS.length - 1)];
    }

    /** A megjelenési beállításokat (a méret kivételével) átmásolja az összes többi HUD-elemre. */
    public void applyStyleToAll() {
        for (HudModule o : ModuleManager.get().hudModules()) {
            if (o == this) {
                continue;
            }
            for (Setting<?> mine : settings()) {
                if (!mine.isAppearance() || mine == scale) {
                    continue;
                }
                for (Setting<?> theirs : o.settings()) {
                    if (theirs.id.equals(mine.id)) {
                        theirs.copyFrom(mine);
                    }
                }
            }
        }
    }

    public final void render(GuiGraphicsExtractor g, int sw, int sh, boolean editing) {
        Weight prev = HudFont.use(fontWeight());
        try {
            renderStyled(g, sw, sh, editing);
        } finally {
            HudFont.use(prev);
        }
    }

    private void renderStyled(GuiGraphicsExtractor g, int sw, int sh, boolean editing) {
        int w0 = width(editing);
        int h0 = height(editing);
        if (w0 <= 0 || h0 <= 0) {
            lastW = 0;
            lastH = 0;
            return;
        }
        float s = scale.f();
        int w = Math.round(w0 * s);
        int h = Math.round(h0 * s);
        int x = switch (ax) {
            case 0 -> ox;
            case 2 -> sw - w - ox;
            default -> (sw - w) / 2 + ox;
        };
        int y = switch (ay) {
            case 0 -> oy;
            case 2 -> sh - h - oy;
            default -> (sh - h) / 2 + oy;
        };
        x = Mth.clamp(x, 0, Math.max(0, sw - w));
        y = Mth.clamp(y, 0, Math.max(0, sh - h));
        lastX = x;
        lastY = y;
        lastW = w;
        lastH = h;
        Matrix3x2fStack pose = g.pose();
        pose.pushMatrix();
        try {
            pose.translate(x, y);
            if (s != 1f) {
                pose.scale(s, s);
            }
            draw(g, w0, h0, editing);
        } finally {
            pose.popMatrix();
        }
    }

    /** Új hely beállítása képernyő-koordinátából; a legközelebbi igazításhoz köt. */
    public void moveTo(int x, int y, int sw, int sh) {
        int w = lastW;
        int h = lastH;
        int cx = x + w / 2;
        int cy = y + h / 2;
        ax = cx < sw / 3 ? 0 : (cx > sw * 2 / 3 ? 2 : 1);
        ay = cy < sh / 3 ? 0 : (cy > sh * 2 / 3 ? 2 : 1);
        ox = switch (ax) {
            case 0 -> x;
            case 2 -> sw - w - x;
            default -> x - (sw - w) / 2;
        };
        oy = switch (ay) {
            case 0 -> y;
            case 2 -> sh - h - y;
            default -> y - (sh - h) / 2;
        };
        lastX = x;
        lastY = y;
        ModuleManager.markDirty();
    }

    public void resetPosition() {
        ax = defAx;
        ay = defAy;
        ox = defOx;
        oy = defOy;
        ModuleManager.markDirty();
    }

    @Override
    public void resetSettings() {
        super.resetSettings();
        resetPosition();
    }

    /** Lekerekített, áttetsző háttér és keret, a beállítások szerint. */
    protected void box(GuiGraphicsExtractor g, int w, int h) {
        box(g, 0, 0, w, h);
    }

    protected void box(GuiGraphicsExtractor g, int x, int y, int w, int h) {
        int r = radius.i();
        if (background.on()) {
            Draw.round(g, x, y, w, h, r, bgArgb());
        }
        if (border.on()) {
            Draw.outline(g, x, y, w, h, r, Draw.alpha(textColor(0f), 0.9f));
        }
    }

    @Override
    JsonObject save() {
        JsonObject o = super.save();
        JsonArray pos = new JsonArray();
        pos.add(ax);
        pos.add(ox);
        pos.add(ay);
        pos.add(oy);
        o.add("pos", pos);
        return o;
    }

    @Override
    void load(JsonObject o) {
        super.load(o);
        JsonElement p = o.get("pos");
        if (p != null && p.isJsonArray() && p.getAsJsonArray().size() == 4) {
            JsonArray a = p.getAsJsonArray();
            ax = Mth.clamp(a.get(0).getAsInt(), 0, 2);
            ox = a.get(1).getAsInt();
            ay = Mth.clamp(a.get(2).getAsInt(), 0, 2);
            oy = a.get(3).getAsInt();
        }
    }
}
