package hu.lunarya.client.gui.ui;

import com.mojang.blaze3d.platform.NativeImage;
import hu.lunarya.client.LunaryaClient;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;

/**
 * Futás közben készített felület-textúrák (szöveg, ikon, lekerekített formák)
 * gyorsítótára. Ami egy ideig nem kell, felszabadul.
 */
final class UiTex {
    static final class Entry {
        final Identifier id;
        final int w;
        final int h;
        long lastUsed;
        /** Szövegnél: az alapvonal távolsága a textúra tetejétől. */
        float baseline;
        /** Hamis, ha a textúrát már felszabadítottuk (a külső gyorsítótárak ebből tudják). */
        boolean alive = true;

        Entry(Identifier id, int w, int h) {
            this.id = id;
            this.w = w;
            this.h = h;
        }
    }

    private static final long KEEP_MS = 4_000;
    private static final Map<String, Entry> CACHE = new HashMap<>();
    private static int counter;
    private static long lastSweep;

    private UiTex() {}

    interface Factory {
        /** Elkészíti a képet; a baseline mezőt is beállíthatja. Null: nincs mit rajzolni. */
        NativeImage make(float[] baselineOut);
    }

    static Entry get(String key, Factory factory) {
        long now = Util.getMillis();
        Entry e = CACHE.get(key);
        if (e == null) {
            float[] base = {0f};
            NativeImage img;
            try {
                img = factory.make(base);
            } catch (Throwable t) {
                LunaryaClient.LOG.warn("Felületelem nem készíthető: {}", key, t);
                img = null;
            }
            if (img == null) {
                return null;
            }
            Identifier id = Identifier.fromNamespaceAndPath("lunarya", "dyn/ui_" + (counter++));
            String label = "Lunarya UI " + key;
            Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(() -> label, img));
            e = new Entry(id, img.getWidth(), img.getHeight());
            e.baseline = base[0];
            CACHE.put(key, e);
        }
        e.lastUsed = now;
        return e;
    }

    /** A régóta nem használt textúrák felszabadítása (képkockánként hívható, ritkán dolgozik). */
    static void sweep() {
        long now = Util.getMillis();
        if (now - lastSweep < 1_000) {
            return;
        }
        lastSweep = now;
        Iterator<Map.Entry<String, Entry>> it = CACHE.entrySet().iterator();
        while (it.hasNext()) {
            Entry e = it.next().getValue();
            if (now - e.lastUsed > KEEP_MS) {
                e.alive = false;
                Minecraft.getInstance().getTextureManager().release(e.id);
                it.remove();
            }
        }
    }

    /** Minden felszabadítása (a menü bezárásakor). */
    static void releaseAll() {
        for (Entry e : CACHE.values()) {
            e.alive = false;
            Minecraft.getInstance().getTextureManager().release(e.id);
        }
        CACHE.clear();
    }
}
