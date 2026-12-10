package hu.lunarya.client.module;

/** A modulmenü fülei. */
public enum Category {
    HUD("HUD"),
    MECHANIC("Mechanika"),
    VISUAL("Látvány");

    public final String label;

    Category(String label) {
        this.label = label;
    }
}
