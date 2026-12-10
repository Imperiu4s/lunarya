package hu.lunarya.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;

/**
 * Discord-állapot („Rich Presence”): a Discord-profilon látszik, hogy a játékos a
 * Lunarya klienssel játszik, és hol (főmenü, egyjátékos, szerver).
 *
 * <p>Külön könyvtár nélkül, a Discord helyi csövén (\\.\pipe\discord-ipc-N) beszél a
 * futó Discord-alkalmazással. A Discord-alkalmazás azonosítóját a launcher adja át
 * ({@code -Dlunarya.discordApp}, a lunarya.toml [discord] részéből); ha nincs megadva,
 * vagy nem fut a Discord, a funkció csendben kimarad.
 */
public final class DiscordPresence {
    private static final String APP_ID = System.getProperty("lunarya.discordApp", "").trim();
    private static final long STARTED = System.currentTimeMillis() / 1000L;

    private static volatile boolean enabled;
    private static volatile String details = "Főmenüben";
    private static volatile String state = "";
    private static Thread worker;

    private DiscordPresence() {}

    public static boolean available() {
        return APP_ID.matches("\\d{15,22}") && System.getProperty("os.name", "").startsWith("Windows");
    }

    public static synchronized void setEnabled(boolean on) {
        enabled = on;
        if (on && worker == null && available()) {
            worker = new Thread(DiscordPresence::run, "Lunarya Discord");
            worker.setDaemon(true);
            worker.setPriority(Thread.MIN_PRIORITY);
            worker.start();
        }
    }

    /** Tickenként (olcsó): a megjelenítendő szöveg frissítése. */
    public static void tick(Minecraft mc, boolean showServer) {
        if (!enabled || worker == null) {
            return;
        }
        String d;
        String s = "";
        if (mc.level == null) {
            d = "Főmenüben";
        } else if (mc.hasSingleplayerServer()) {
            d = "Egyjátékos módban";
        } else {
            ServerData sd = mc.getCurrentServer();
            boolean lunarya = sd != null && sd.ip != null
                    && sd.ip.toLowerCase(java.util.Locale.ROOT).startsWith(LunaryaClient.SERVER_ADDRESS);
            d = lunarya ? "A " + LunaryaClient.SERVER_NAME + " szerveren" : "Többjátékos módban";
            if (showServer && sd != null && sd.ip != null && !lunarya) {
                s = sd.ip;
            }
        }
        details = d;
        state = s;
    }

    private static void run() {
        String sent = null;
        long sentAt = 0;
        while (true) {
            try (Pipe pipe = Pipe.open()) {
                if (pipe == null) {
                    Thread.sleep(20_000);
                    continue;
                }
                JsonObject hello = new JsonObject();
                hello.addProperty("v", 1);
                hello.addProperty("client_id", APP_ID);
                pipe.send(0, hello);
                pipe.read();
                sent = null;
                while (true) {
                    String now = enabled ? details + "|" + state : "";
                    if (!now.equals(sent) || System.currentTimeMillis() - sentAt > 300_000) {
                        pipe.send(1, activity(enabled));
                        pipe.read();
                        sent = now;
                        sentAt = System.currentTimeMillis();
                    }
                    Thread.sleep(3_000);
                }
            } catch (InterruptedException e) {
                return;
            } catch (Exception e) {
                // a Discord bezárult vagy újraindult: később újrapróbáljuk
                try {
                    Thread.sleep(20_000);
                } catch (InterruptedException ie) {
                    return;
                }
            }
        }
    }

    private static JsonObject activity(boolean show) {
        JsonObject args = new JsonObject();
        args.addProperty("pid", ProcessHandle.current().pid());
        if (show) {
            JsonObject a = new JsonObject();
            a.addProperty("details", details);
            if (!state.isEmpty()) {
                a.addProperty("state", state);
            }
            JsonObject ts = new JsonObject();
            ts.addProperty("start", STARTED);
            a.add("timestamps", ts);
            JsonObject assets = new JsonObject();
            assets.addProperty("large_image", "lunarya");
            assets.addProperty("large_text", "Lunarya Kliens " + LunaryaClient.VERSION);
            a.add("assets", assets);
            JsonArray buttons = new JsonArray();
            JsonObject b = new JsonObject();
            b.addProperty("label", "Lunarya Kliens letöltése");
            b.addProperty("url", "https://lunarya.hu/letoltes");
            buttons.add(b);
            a.add("buttons", buttons);
            args.add("activity", a);
        }
        JsonObject o = new JsonObject();
        o.addProperty("cmd", "SET_ACTIVITY");
        o.add("args", args);
        o.addProperty("nonce", UUID.randomUUID().toString());
        return o;
    }

    /** A Discord helyi csöve (keretek: 4 bájt művelet, 4 bájt hossz, JSON). */
    private static final class Pipe implements AutoCloseable {
        private final RandomAccessFile f;

        private Pipe(RandomAccessFile f) {
            this.f = f;
        }

        static Pipe open() {
            for (int i = 0; i < 10; i++) {
                try {
                    return new Pipe(new RandomAccessFile("\\\\.\\pipe\\discord-ipc-" + i, "rw"));
                } catch (IOException ignored) {
                    // nincs ilyen cső, a következőt próbáljuk
                }
            }
            return null;
        }

        void send(int op, JsonObject body) throws IOException {
            byte[] json = body.toString().getBytes(StandardCharsets.UTF_8);
            ByteBuffer b = ByteBuffer.allocate(8 + json.length).order(ByteOrder.LITTLE_ENDIAN);
            b.putInt(op).putInt(json.length).put(json);
            f.write(b.array());
        }

        void read() throws IOException {
            byte[] head = new byte[8];
            f.readFully(head);
            int len = ByteBuffer.wrap(head).order(ByteOrder.LITTLE_ENDIAN).getInt(4);
            if (len < 0 || len > 1 << 20) {
                throw new IOException("Hibás Discord-válasz");
            }
            f.readFully(new byte[len]);
        }

        @Override
        public void close() throws IOException {
            f.close();
        }
    }
}
