package hu.lunarya.client;

import java.lang.reflect.Field;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadPoolExecutor;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.multiplayer.ServerSelectionList;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.server.network.EventLoopGroupHolder;

/**
 * Gyorsabb szerverpingelés a Többjátékos listában:
 * <ul>
 *   <li>a gyári pingelő 5 szála helyett 24 dolgozik párhuzamosan (sok szervernél nem kell sorban várni),</li>
 *   <li>induláskor a háttérben feloldjuk a mentett szerverek címét (DNS-gyorsítótár),</li>
 *   <li>és előre elindítjuk a hálózati szálakat (Netty), így az első ping sem késik.</li>
 * </ul>
 * Minden lépés hibatűrő: ha egy jövőbeli verzióban valami nem stimmel, csak kimarad.
 */
public final class NetWarmup {
    private static final int PING_THREADS = 24;

    private NetWarmup() {}

    public static void start() {
        Thread t = new Thread(NetWarmup::run, "Lunarya-NetWarmup");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY + 1);
        t.start();
    }

    private static void run() {
        Minecraft mc = waitForClient();
        if (mc == null) {
            return;
        }
        widenPingPool();
        warmNetty(mc);
        prefetchDns(mc);
    }

    /** A Többjátékos lista pingelő szálkészletének bővítése. */
    private static void widenPingPool() {
        try {
            Field f = ServerSelectionList.class.getDeclaredField("THREAD_POOL");
            f.setAccessible(true);
            ThreadPoolExecutor pool = (ThreadPoolExecutor) f.get(null);
            if (pool.getMaximumPoolSize() < PING_THREADS) {
                pool.setMaximumPoolSize(PING_THREADS);
            }
            pool.setCorePoolSize(PING_THREADS);
        } catch (Throwable t) {
            LunaryaClient.LOG.debug("A pingelő szálkészlet nem bővíthető: {}", t.toString());
        }
    }

    private static Minecraft waitForClient() {
        for (int i = 0; i < 300; i++) {
            Minecraft mc = Minecraft.getInstance();
            if (mc != null && mc.options != null) {
                return mc;
            }
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                return null;
            }
        }
        return null;
    }

    private static void warmNetty(Minecraft mc) {
        try {
            EventLoopGroupHolder.remote(mc.options.useNativeTransport()).eventLoopGroup();
        } catch (Throwable t) {
            LunaryaClient.LOG.debug("A hálózati szálak előindítása kimaradt: {}", t.toString());
        }
    }

    /** A mentett szerverek (és a Lunarya szerver) címének párhuzamos feloldása. */
    private static void prefetchDns(Minecraft mc) {
        Set<String> hosts = new LinkedHashSet<>();
        hosts.add(ServerAddress.parseString(LunaryaClient.SERVER_ADDRESS).getHost());
        try {
            ServerList list = new ServerList(mc);
            list.load();
            for (int i = 0; i < list.size(); i++) {
                ServerData d = list.get(i);
                if (d != null && d.ip != null && !d.ip.isBlank()) {
                    hosts.add(ServerAddress.parseString(d.ip).getHost());
                }
            }
        } catch (Throwable t) {
            LunaryaClient.LOG.debug("A szerverlista nem olvasható: {}", t.toString());
        }
        List<Thread> threads = new ArrayList<>();
        for (String host : hosts) {
            if (host == null || host.isBlank()) {
                continue;
            }
            threads.add(Thread.ofVirtual().name("Lunarya-DNS").start(() -> {
                try {
                    InetAddress.getAllByName(host);
                } catch (Throwable ignored) {
                    // a gyári pingelő úgyis jelzi, ha a cím nem oldható fel
                }
            }));
        }
        for (Thread th : threads) {
            try {
                th.join(5000);
            } catch (InterruptedException e) {
                return;
            }
        }
    }
}
