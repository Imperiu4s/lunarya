package hu.lunarya.client.gui.ui;

import com.mojang.blaze3d.platform.NativeImage;
import hu.lunarya.client.LunaryaClient;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * A mod nagy felbontású ikonjai (és az embléma), pontosan a megjelenítési
 * képpontméretre kicsinyítve (területarányos átlagolás), így élesek és simák.
 */
final class Icons {
    /** Forráskép előre szorzott RGBA lebegőpontos tömbként. */
    private record Source(int w, int h, float[] rgba) {}

    private static final Map<String, Source> SOURCES = new HashMap<>();

    private Icons() {}

    private static Source source(String path) {
        if (SOURCES.containsKey(path)) {
            return SOURCES.get(path);
        }
        Source src = null;
        try (InputStream in = LunaryaClient.class.getResourceAsStream(path)) {
            if (in != null) {
                try (NativeImage img = NativeImage.read(in)) {
                    int w = img.getWidth();
                    int h = img.getHeight();
                    float[] px = new float[w * h * 4];
                    for (int y = 0; y < h; y++) {
                        for (int x = 0; x < w; x++) {
                            int c = img.getPixel(x, y);
                            float a = (c >>> 24) / 255f;
                            int i = (y * w + x) * 4;
                            px[i] = ((c >> 16) & 0xFF) / 255f * a;
                            px[i + 1] = ((c >> 8) & 0xFF) / 255f * a;
                            px[i + 2] = (c & 0xFF) / 255f * a;
                            px[i + 3] = a;
                        }
                    }
                    src = new Source(w, h, px);
                }
            }
        } catch (Throwable t) {
            LunaryaClient.LOG.warn("Ikon nem tölthető be: {}", path, t);
        }
        SOURCES.put(path, src);
        return src;
    }

    /** A modul- és felületikonok: assets/lunarya/textures/gui/icons/&lt;name&gt;.png */
    static UiTex.Entry icon(String name, int size) {
        return image("/assets/lunarya/textures/gui/icons/" + name + ".png", size, size);
    }

    static UiTex.Entry image(String path, int w, int h) {
        if (w <= 0 || h <= 0) {
            return null;
        }
        return UiTex.get("img" + path + "|" + w + "x" + h, b -> {
            Source src = source(path);
            return src == null ? null : downscale(src, w, h);
        });
    }

    private static NativeImage downscale(Source s, int w, int h) {
        NativeImage out = new NativeImage(w, h, false);
        float sx = (float) s.w / w;
        float sy = (float) s.h / h;
        for (int ty = 0; ty < h; ty++) {
            float y0 = ty * sy;
            float y1 = y0 + sy;
            for (int tx = 0; tx < w; tx++) {
                float x0 = tx * sx;
                float x1 = x0 + sx;
                float r = 0, g = 0, bl = 0, a = 0, area = 0;
                for (int y = (int) y0; y < Math.min(s.h, (int) Math.ceil(y1)); y++) {
                    float wy = Math.min(y1, y + 1) - Math.max(y0, y);
                    for (int x = (int) x0; x < Math.min(s.w, (int) Math.ceil(x1)); x++) {
                        float wx = Math.min(x1, x + 1) - Math.max(x0, x);
                        float k = wx * wy;
                        int i = (y * s.w + x) * 4;
                        r += s.rgba[i] * k;
                        g += s.rgba[i + 1] * k;
                        bl += s.rgba[i + 2] * k;
                        a += s.rgba[i + 3] * k;
                        area += k;
                    }
                }
                if (area <= 0 || a <= 0) {
                    out.setPixel(tx, ty, 0);
                    continue;
                }
                a /= area;
                float inv = 1f / (a * area);
                int ai = Math.round(a * 255f);
                int ri = Math.min(255, Math.round(r * inv * 255f));
                int gi = Math.min(255, Math.round(g * inv * 255f));
                int bi = Math.min(255, Math.round(bl * inv * 255f));
                out.setPixel(tx, ty, (ai << 24) | (ri << 16) | (gi << 8) | bi);
            }
        }
        return out;
    }
}
