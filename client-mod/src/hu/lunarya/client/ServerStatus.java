package hu.lunarya.client;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * A szerver állapota (Server List Ping) a főmenühöz, háttérszálon lekérdezve.
 * Saját, verziófüggetlen megvalósítás, a Minecraft hálózati kódjához nem nyúl.
 */
public final class ServerStatus {
    public enum State { CHECKING, ONLINE, OFFLINE }

    private static final long REFRESH_MS = 10_000;
    private static final int TIMEOUT_MS = 3_000;

    public static volatile State state = State.CHECKING;
    public static volatile int online;
    public static volatile int max;
    public static volatile long ping;

    private static volatile boolean running;
    private static volatile long lastStart;

    private ServerStatus() {}

    public static void refreshIfStale() {
        long now = System.currentTimeMillis();
        if (running || now - lastStart < REFRESH_MS) {
            return;
        }
        running = true;
        lastStart = now;
        Thread t = new Thread(ServerStatus::run, "Lunarya-Ping");
        t.setDaemon(true);
        t.start();
    }

    private static void run() {
        try {
            query();
        } catch (Throwable e) {
            state = State.OFFLINE;
            LunaryaClient.LOG.debug("A szerver nem válaszolt: {}", e.toString());
        } finally {
            running = false;
        }
    }

    private static void query() throws IOException {
        String addr = LunaryaClient.SERVER_ADDRESS;
        String host = addr;
        int port = 25565;
        int colon = addr.lastIndexOf(':');
        if (colon > 0 && addr.indexOf(':') == colon) {
            host = addr.substring(0, colon);
            port = Integer.parseInt(addr.substring(colon + 1));
        }
        try (Socket socket = new Socket()) {
            socket.setTcpNoDelay(true);
            socket.connect(new InetSocketAddress(host, port), TIMEOUT_MS);
            socket.setSoTimeout(TIMEOUT_MS);
            DataOutputStream out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
            DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));

            ByteArrayOutputStream hsBytes = new ByteArrayOutputStream();
            DataOutputStream hs = new DataOutputStream(hsBytes);
            writeVarInt(hs, 0x00); // handshake
            writeVarInt(hs, -1); // protokoll: csak állapotlekérés
            writeString(hs, host);
            hs.writeShort(port);
            writeVarInt(hs, 1); // következő állapot: status
            writePacket(out, hsBytes.toByteArray());
            writePacket(out, new byte[] {0x00}); // status request
            out.flush();

            readVarInt(in);
            if (readVarInt(in) != 0x00) {
                throw new IOException("váratlan válasz");
            }
            byte[] json = new byte[readVarInt(in)];
            in.readFully(json);

            long sent = System.nanoTime();
            ByteArrayOutputStream pingBytes = new ByteArrayOutputStream();
            DataOutputStream p = new DataOutputStream(pingBytes);
            writeVarInt(p, 0x01);
            p.writeLong(sent);
            writePacket(out, pingBytes.toByteArray());
            out.flush();
            readVarInt(in);
            readVarInt(in);
            in.readLong();
            long latency = (System.nanoTime() - sent) / 1_000_000L;

            JsonObject root = JsonParser.parseString(new String(json, StandardCharsets.UTF_8)).getAsJsonObject();
            JsonElement players = root.get("players");
            if (players != null && players.isJsonObject()) {
                JsonObject pl = players.getAsJsonObject();
                online = pl.has("online") ? pl.get("online").getAsInt() : 0;
                max = pl.has("max") ? pl.get("max").getAsInt() : 0;
            }
            ping = latency;
            state = State.ONLINE;
        }
    }

    private static void writePacket(DataOutputStream out, byte[] data) throws IOException {
        writeVarInt(out, data.length);
        out.write(data);
    }

    private static void writeString(DataOutputStream out, String s) throws IOException {
        byte[] b = s.getBytes(StandardCharsets.UTF_8);
        writeVarInt(out, b.length);
        out.write(b);
    }

    private static void writeVarInt(DataOutputStream out, int value) throws IOException {
        while ((value & ~0x7F) != 0) {
            out.writeByte((value & 0x7F) | 0x80);
            value >>>= 7;
        }
        out.writeByte(value);
    }

    private static int readVarInt(DataInputStream in) throws IOException {
        int value = 0;
        for (int i = 0; i < 5; i++) {
            int b = in.readUnsignedByte();
            value |= (b & 0x7F) << (7 * i);
            if ((b & 0x80) == 0) {
                return value;
            }
        }
        throw new IOException("érvénytelen VarInt");
    }
}
