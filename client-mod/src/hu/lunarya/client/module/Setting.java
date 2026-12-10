package hu.lunarya.client.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;
import java.util.Locale;
import java.util.Objects;
import java.util.function.BooleanSupplier;

/** Egy modul beállítása (kapcsoló, csúszka vagy választó). */
public abstract class Setting<T> {
    public final String id;
    public final String name;
    protected final T def;
    protected T value;
    private Runnable onChange;
    /** Mikor látszik a menüben (pl. az átlátszóság csak bekapcsolt háttérnél). */
    private BooleanSupplier visibleIf;
    /** Megjelenési beállítás (a menüben külön csoportban; másolható a többi HUD-elemre). */
    private boolean appearance;

    protected Setting(String id, String name, T def) {
        this.id = id;
        this.name = name;
        this.def = def;
        this.value = def;
    }

    public T get() {
        return value;
    }

    public void set(T v) {
        if (!Objects.equals(v, value)) {
            value = v;
            ModuleManager.markDirty();
            if (onChange != null) {
                onChange.run();
            }
        }
    }

    public void reset() {
        set(def);
    }

    public void whenChanged(Runnable r) {
        this.onChange = r;
    }

    /** Csak akkor látszik a menüben, ha a feltétel teljesül. */
    public void showIf(BooleanSupplier condition) {
        this.visibleIf = condition;
    }

    public boolean visible() {
        return visibleIf == null || visibleIf.getAsBoolean();
    }

    void markAppearance() {
        this.appearance = true;
    }

    public boolean isAppearance() {
        return appearance;
    }

    /** Egy másik modul azonos beállításának értékét veszi át (érvényesség-ellenőrzéssel). */
    void copyFrom(Setting<?> other) {
        if (other != this && other.getClass() == getClass()) {
            T before = value;
            load(other.save());
            if (!Objects.equals(before, value)) {
                ModuleManager.markDirty();
            }
        }
    }

    abstract JsonElement save();

    abstract void load(JsonElement e);

    /** Be/ki kapcsoló. */
    public static final class Bool extends Setting<Boolean> {
        public Bool(String id, String name, boolean def) {
            super(id, name, def);
        }

        public boolean on() {
            return value;
        }

        public void toggle() {
            set(!value);
        }

        @Override
        JsonElement save() {
            return new JsonPrimitive(value);
        }

        @Override
        void load(JsonElement e) {
            if (e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean()) {
                value = e.getAsBoolean();
            }
        }
    }

    /** Csúszka tartománnyal és lépésközzel. */
    public static final class Num extends Setting<Double> {
        public final double min;
        public final double max;
        public final double step;
        private final String unit;

        public Num(String id, String name, double def, double min, double max, double step, String unit) {
            super(id, name, def);
            this.min = min;
            this.max = max;
            this.step = step;
            this.unit = unit;
        }

        public float f() {
            return value.floatValue();
        }

        public int i() {
            return (int) Math.round(value);
        }

        /** 0..1 közötti arányból állítja be (csúszka). */
        public void setFraction(double t) {
            double v = min + Math.max(0, Math.min(1, t)) * (max - min);
            v = Math.round(v / step) * step;
            set(Math.max(min, Math.min(max, Math.round(v * 1000.0) / 1000.0)));
        }

        public double fraction() {
            return (value - min) / (max - min);
        }

        public String display() {
            if ("%".equals(unit)) {
                return Math.round(value * 100) + "%";
            }
            boolean whole = step >= 1 && Math.abs(value - Math.rint(value)) < 1e-6;
            String num = whole ? String.valueOf((long) Math.rint(value)) : String.format(Locale.ROOT, "%.1f", value);
            return num + unit;
        }

        @Override
        JsonElement save() {
            return new JsonPrimitive(value);
        }

        @Override
        void load(JsonElement e) {
            if (e.isJsonPrimitive() && e.getAsJsonPrimitive().isNumber()) {
                value = Math.max(min, Math.min(max, e.getAsDouble()));
            }
        }
    }

    /** Több lehetőség közüli választás (kattintásra lép tovább). */
    public static final class Choice extends Setting<Integer> {
        public final String[] options;

        public Choice(String id, String name, int def, String... options) {
            super(id, name, def);
            this.options = options;
        }

        public int index() {
            return value;
        }

        public String display() {
            return options[Math.max(0, Math.min(options.length - 1, value))];
        }

        public void cycle(int dir) {
            set(Math.floorMod(value + dir, options.length));
        }

        @Override
        JsonElement save() {
            return new JsonPrimitive(value);
        }

        @Override
        void load(JsonElement e) {
            if (e.isJsonPrimitive() && e.getAsJsonPrimitive().isNumber()) {
                int v = e.getAsInt();
                if (v >= 0 && v < options.length) {
                    value = v;
                }
            }
        }
    }

    /** Billentyű (-1: nincs hozzárendelve). */
    public static final class Key extends Setting<Integer> {
        public Key(String id, String name, int def) {
            super(id, name, def);
        }

        public int code() {
            return value;
        }

        public boolean bound() {
            return value >= 0;
        }

        /** A billentyű neve a játék nyelvén („Nincs”, ha nincs hozzárendelve). */
        public String display() {
            if (value < 0) {
                return "Nincs";
            }
            try {
                return com.mojang.blaze3d.platform.InputConstants.Type.KEYBOARD.getOrCreate(value).getDisplayName()
                        .getString();
            } catch (Throwable t) {
                return "#" + value;
            }
        }

        @Override
        JsonElement save() {
            return new JsonPrimitive(value);
        }

        @Override
        void load(JsonElement e) {
            if (e.isJsonPrimitive() && e.getAsJsonPrimitive().isNumber()) {
                value = Math.max(-1, e.getAsInt());
            }
        }
    }

    /** Gomb a beállítások között (pl. „Minden modul alapértékre”), nem mentődik. */
    public static final class Action extends Setting<Integer> {
        public final String icon;
        public final String label;
        public final boolean confirm;
        private final Runnable run;

        public Action(String id, String name, String icon, String label, boolean confirm, Runnable run) {
            super(id, name, 0);
            this.icon = icon;
            this.label = label;
            this.confirm = confirm;
            this.run = run;
        }

        public void run() {
            run.run();
        }

        @Override
        JsonElement save() {
            return null;
        }

        @Override
        void load(JsonElement e) {}
    }
}
