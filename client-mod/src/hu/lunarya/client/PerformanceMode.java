package hu.lunarya.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import java.util.List;
import java.util.function.Function;
import net.minecraft.client.CloudStatus;
import net.minecraft.client.Minecraft;
import net.minecraft.client.OptionInstance;
import net.minecraft.client.Options;
import net.minecraft.server.level.ParticleStatus;

/**
 * Teljesítmény mód: a látványos, de drága videóbeállításokat gyorsabbra állítja, a
 * korábbi értékeket pedig megjegyzi, így kikapcsoláskor minden visszaáll.
 */
public final class PerformanceMode {
    private record Opt(String id, Function<Options, OptionInstance<?>> get, Object fast) {}

    private static final List<Opt> OPTS = List.of(
            new Opt("clouds", Options::cloudStatus, CloudStatus.OFF),
            new Opt("shadows", Options::entityShadows, false),
            new Opt("particles", Options::particles, ParticleStatus.DECREASED),
            new Opt("biomeblend", Options::biomeBlendRadius, 0),
            new Opt("ao", Options::ambientOcclusion, false),
            new Opt("transparency", Options::improvedTransparency, false),
            new Opt("leaves", Options::cutoutLeaves, false),
            new Opt("fade", Options::chunkSectionFadeInTime, 0.0),
            new Opt("vignette", Options::vignette, false));

    /** A bekapcsolás előtti értékek (null: a mód ki van kapcsolva). */
    private static JsonObject backup;

    private PerformanceMode() {}

    public static JsonObject backup() {
        return backup;
    }

    /** Betöltéskor: a mentett előző értékek visszakerülnek a memóriába. */
    public static void restoreBackup(JsonObject b) {
        backup = b;
    }

    public static void set(boolean on) {
        Minecraft mc = Minecraft.getInstance();
        Options o = mc.options;
        if (o == null) {
            return;
        }
        if (on) {
            if (backup == null) {
                backup = new JsonObject();
                for (Opt opt : OPTS) {
                    try {
                        Object v = opt.get.apply(o).get();
                        backup.add(opt.id, encode(v));
                    } catch (Throwable t) {
                        LunaryaClient.LOG.warn("Teljesítmény mód: {} nem menthető", opt.id, t);
                    }
                }
            }
            for (Opt opt : OPTS) {
                apply(o, opt, opt.fast);
            }
        } else if (backup != null) {
            for (Opt opt : OPTS) {
                JsonElement e = backup.get(opt.id);
                if (e != null) {
                    Object v = decode(e, opt.fast);
                    if (v != null) {
                        apply(o, opt, v);
                    }
                }
            }
            backup = null;
        }
        o.save();
        hu.lunarya.client.module.ModuleManager.markDirty();
    }

    @SuppressWarnings("unchecked")
    private static void apply(Options o, Opt opt, Object v) {
        try {
            ((OptionInstance<Object>) opt.get.apply(o)).set(v);
        } catch (Throwable t) {
            LunaryaClient.LOG.warn("Teljesítmény mód: {} nem állítható", opt.id, t);
        }
    }

    private static JsonElement encode(Object v) {
        if (v instanceof Boolean b) {
            return new JsonPrimitive(b);
        }
        if (v instanceof Number n) {
            return new JsonPrimitive(n);
        }
        return new JsonPrimitive(((Enum<?>) v).name());
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static Object decode(JsonElement e, Object like) {
        try {
            if (like instanceof Boolean) {
                return e.getAsBoolean();
            }
            if (like instanceof Integer) {
                return e.getAsInt();
            }
            if (like instanceof Double) {
                return e.getAsDouble();
            }
            return Enum.valueOf((Class) ((Enum<?>) like).getDeclaringClass(), e.getAsString());
        } catch (Exception ex) {
            return null;
        }
    }
}
