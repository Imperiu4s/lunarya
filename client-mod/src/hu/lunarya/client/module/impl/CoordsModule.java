package hu.lunarya.client.module.impl;

import hu.lunarya.client.gui.ui.HudFont;
import hu.lunarya.client.module.Category;
import hu.lunarya.client.module.HudModule;
import hu.lunarya.client.module.Setting;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.Direction;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.Items;

/** X / Y / Z, égtáj és (opcionálisan) a biom neve. */
public final class CoordsModule extends HudModule {
    private static final int PAD_X = 5;
    private static final int PAD_Y = 4;
    private static final int LINE = 10;

    public final Setting.Bool decimals = add(new Setting.Bool("decimals", "Tizedesjegy", false));
    public final Setting.Bool direction = add(new Setting.Bool("direction", "Égtáj", true));
    public final Setting.Bool biome = add(new Setting.Bool("biome", "Biom", false));
    public final Setting.Choice valueColor = valueColorSetting();

    public CoordsModule() {
        super("coords", "Koordináták", "Helyzet (X, Y, Z), égtáj és biom.", Category.HUD, Items.MAP, true, true, 0, 4,
                0, 147);
    }

    private List<String[]> lines(boolean editing) {
        List<String[]> out = new ArrayList<>();
        LocalPlayer p = mc().player;
        if (p == null) {
            if (!editing) {
                return out;
            }
            out.add(new String[] {"X", "128"});
            out.add(new String[] {"Y", "64"});
            out.add(new String[] {"Z", "-256"});
            if (direction.on()) {
                out.add(new String[] {"Irány", "Észak (-Z)"});
            }
            if (biome.on()) {
                out.add(new String[] {"Biom", "Síkság"});
            }
            return out;
        }
        out.add(new String[] {"X", num(p.getX())});
        out.add(new String[] {"Y", num(p.getY())});
        out.add(new String[] {"Z", num(p.getZ())});
        if (direction.on()) {
            out.add(new String[] {"Irány", facing(Direction.fromYRot(p.getYRot()))});
        }
        if (biome.on() && mc().level != null) {
            String name = mc().level.getBiome(p.blockPosition()).unwrapKey()
                    .map(k -> Component.translatable(k.identifier().toLanguageKey("biome")).getString())
                    .orElse("?");
            out.add(new String[] {"Biom", name});
        }
        return out;
    }

    private String num(double v) {
        return decimals.on() ? String.format(Locale.ROOT, "%.1f", v) : String.valueOf((long) Math.floor(v));
    }

    private static String facing(Direction d) {
        return switch (d) {
            case NORTH -> "Észak (-Z)";
            case SOUTH -> "Dél (+Z)";
            case EAST -> "Kelet (+X)";
            case WEST -> "Nyugat (-X)";
            default -> d.getName();
        };
    }

    @Override
    public int width(boolean editing) {
        List<String[]> ls = lines(editing);
        if (ls.isEmpty()) {
            return 0;
        }
        int w = HudFont.width(decimals.on() ? "X: -00000.0" : "X: -00000");
        for (String[] l : ls) {
            w = Math.max(w, HudFont.width(l[0] + ": " + l[1]));
        }
        return w + PAD_X * 2;
    }

    @Override
    public int height(boolean editing) {
        int n = lines(editing).size();
        return n == 0 ? 0 : n * LINE + PAD_Y * 2 - 2;
    }

    @Override
    protected void draw(GuiGraphicsExtractor g, int w, int h, boolean editing) {
        box(g, w, h);
        boolean shadow = shadow(!background.on());
        int y = PAD_Y;
        int i = 0;
        for (String[] l : lines(editing)) {
            String pre = l[0] + ": ";
            float x = PAD_X + HudFont.draw(g, pre, PAD_X, y, textColor(i * 0.08f), shadow);
            HudFont.draw(g, l[1], x, y, valueColor(valueColor, i * 0.08f + 0.15f), shadow);
            y += LINE;
            i++;
        }
    }
}
