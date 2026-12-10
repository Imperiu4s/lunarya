package hu.lunarya.client.module;

import hu.lunarya.client.gui.ui.HudFont;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.item.Item;

/** Egysoros HUD-elem: „Felirat: érték”, pl. „FPS: 144”. */
public abstract class TextHudModule extends HudModule {
    private static final int PAD_X = 5;
    private static final int PAD_Y = 4;

    public final Setting.Bool showLabel = add(new Setting.Bool("label", "Felirat", true));
    public final Setting.Bool brackets = add(new Setting.Bool("brackets", "Szögletes zárójel", false));
    public final Setting.Choice valueColor = valueColorSetting();
    public final Setting.Choice align = style(new Setting.Choice("align", "Igazítás", 0, "Közép", "Bal", "Jobb"));

    protected TextHudModule(String id, String name, String description, Item icon, boolean enabled, int ax, int ox,
            int ay, int oy) {
        super(id, name, description, Category.HUD, icon, enabled, true, ax, ox, ay, oy);
    }

    protected abstract String label();

    /** Az érték; `null` = most nincs mit mutatni. */
    protected abstract String value(boolean editing);

    /** A szélesség ehhez a mintához igazodik, hogy ne ugráljon (pl. „000”). */
    protected String template() {
        return "00";
    }

    private String prefix() {
        return (brackets.on() ? "[" : "") + (showLabel.on() ? label() + ": " : "");
    }

    private String suffix() {
        return brackets.on() ? "]" : "";
    }

    @Override
    public int width(boolean editing) {
        String v = value(editing);
        if (v == null) {
            return 0;
        }
        int tw = HudFont.width(prefix() + v + suffix());
        int min = HudFont.width(prefix() + template() + suffix());
        return Math.max(tw, min) + PAD_X * 2;
    }

    @Override
    public int height(boolean editing) {
        return HudFont.LINE + PAD_Y * 2 - 1;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        String v = value(editing);
        if (v == null) {
            return;
        }
        box(g, w, h);
        String pre = prefix();
        String suf = suffix();
        float tw = HudFont.widthF(pre + v + suf);
        float x = switch (align.index()) {
            case 1 -> PAD_X;
            case 2 -> w - PAD_X - tw;
            default -> (w - tw) / 2f;
        };
        int y = PAD_Y;
        boolean shadow = shadow(!background.on());
        int accent = textColor(0f);
        if (!pre.isEmpty()) {
            x += HudFont.draw(g, pre, x, y, accent, shadow);
        }
        x += HudFont.draw(g, v, x, y, valueColor(valueColor, 0.15f), shadow);
        if (!suf.isEmpty()) {
            HudFont.draw(g, suf, x, y, accent, shadow);
        }
    }
}
