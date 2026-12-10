package hu.lunarya.client;

import hu.lunarya.client.gui.ModMenuScreen;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.CommonButtons;
import net.minecraft.client.gui.components.PlainTextButton;
import net.minecraft.client.gui.components.SpriteIconButton;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.CreditsAndAttributionScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.multiplayer.SafetyScreen;
import net.minecraft.client.gui.screens.options.AccessibilityOptionsScreen;
import net.minecraft.client.gui.screens.options.LanguageSelectScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Mth;
import net.minecraft.util.Util;

/**
 * A Lunarya főmenü: éjszakai panoráma, embléma, egy kattintásos csatlakozás a
 * szerverhez élő állapotjelzéssel, alatta a megszokott menüpontok.
 */
public final class LunaryaTitleScreen extends Screen {
    private static final Identifier EMBLEM = Identifier.fromNamespaceAndPath("lunarya", "textures/gui/emblem.png");
    private static final Identifier GLOW = Identifier.fromNamespaceAndPath("lunarya", "textures/gui/glow.png");
    private static final Identifier PANEL = Identifier.fromNamespaceAndPath("lunarya", "panel");

    private static final int LAVENDER = 0xC9C4FF;
    private static final int DIM = 0x968CDC;

    /** Csak az első megjelenéskor (a betöltőképernyő után) úszik be. */
    private static boolean firstShow = true;

    private final boolean fadeIn;
    private long fadeStart = -1;

    private int emblemSize;
    private int emblemY;
    private int welcomeY;
    private int statusY;
    private int panelX;
    private int panelY;
    private int panelW;
    private int panelH;

    public LunaryaTitleScreen() {
        super(Component.translatable("narrator.screen.title"));
        this.fadeIn = firstShow;
        firstShow = false;
        try {
            net.minecraft.client.Minecraft.getInstance().gameRenderer.panorama().startSpin();
        } catch (Throwable ignored) {
            // régebbi/újabb verzióban hiányozhat
        }
    }

    static int argb(float alpha, int rgb) {
        int a = Math.round(Mth.clamp(alpha, 0f, 1f) * 255f);
        return (a << 24) | (rgb & 0xFFFFFF);
    }

    @Override
    protected void init() {
        try {
            build();
        } catch (Throwable t) {
            LunaryaClient.disableCustomTitle(t);
        }
    }

    private void build() {
        ServerStatus.refreshIfStale();

        int cx = width / 2;
        int bw = Math.min(224, width - 64);
        int half = (bw - 4) / 2;
        int grid = 20 + 4 + 20;
        emblemSize = Mth.clamp(height - 166, 40, 128);
        int block = emblemSize + 4 + 9 + 10 + 24 + 6 + 9 + 12 + grid;
        int top = Math.max(4, (height - 24 - block) / 2);
        emblemY = top;
        welcomeY = top + emblemSize + 4;
        int joinY = welcomeY + 9 + 10;
        statusY = joinY + 24 + 6;
        int gridY = statusY + 9 + 12;

        panelX = cx - bw / 2 - 10;
        panelY = joinY - 8;
        panelW = bw + 20;
        panelH = gridY + grid + 10 - panelY;

        boolean mpAllowed = minecraft.allowsMultiplayer();
        PrimaryButton join = addRenderableWidget(new PrimaryButton(cx - bw / 2, joinY, bw, 24,
                Component.translatable("lunarya.menu.join", LunaryaClient.SERVER_NAME), this::joinServer));
        join.active = mpAllowed;

        int left = cx - bw / 2;
        int right = left + half + 4;
        addRenderableWidget(Button.builder(Component.translatable("menu.singleplayer"),
                b -> minecraft.gui.setScreen(new SelectWorldScreen(this))).bounds(left, gridY, half, 20).build());
        Button mp = addRenderableWidget(Button.builder(Component.translatable("menu.multiplayer"),
                b -> openMultiplayer()).bounds(right, gridY, half, 20).build());
        mp.active = mpAllowed;
        addRenderableWidget(Button.builder(Component.translatable("menu.options"),
                b -> minecraft.gui.setScreen(new OptionsScreen(this, minecraft.options)))
                .bounds(left, gridY + 24, half, 20).build());
        addRenderableWidget(Button.builder(Component.translatable("menu.quit"), b -> minecraft.stop())
                .bounds(right, gridY + 24, half, 20).build());

        SpriteIconButton lang = addRenderableWidget(CommonButtons.language(20,
                b -> minecraft.gui.setScreen(new LanguageSelectScreen(this, minecraft.options,
                        minecraft.getLanguageManager())), true));
        lang.setPosition(left + bw + 6, gridY);
        SpriteIconButton access = addRenderableWidget(CommonButtons.accessibility(20,
                b -> minecraft.gui.setScreen(new AccessibilityOptionsScreen(this, minecraft.options)), true));
        access.setPosition(left + bw + 6, gridY + 24);

        Component credits = Component.translatable("title.credits");
        int cw = font.width(credits);
        addRenderableWidget(new PlainTextButton(width - cw - 3, height - 11, cw, 10, credits,
                b -> minecraft.gui.setScreen(new CreditsAndAttributionScreen(this)), font));
    }

    private void openMultiplayer() {
        Screen next = minecraft.options.skipMultiplayerWarning ? new JoinMultiplayerScreen(this) : new SafetyScreen(this);
        minecraft.gui.setScreen(next);
    }

    /** Közvetlen csatlakozás; a Többjátékos listában tárolt bejegyzést használja, ha van. */
    private void joinServer() {
        String address = LunaryaClient.SERVER_ADDRESS;
        ServerData data = null;
        try {
            ServerList list = new ServerList(minecraft);
            list.load();
            data = list.get(address);
        } catch (Throwable t) {
            LunaryaClient.LOG.warn("A szerverlista nem olvasható", t);
        }
        if (data == null) {
            data = new ServerData(LunaryaClient.SERVER_NAME, address, ServerData.Type.OTHER);
        }
        ConnectScreen.startConnecting(this, minecraft, ServerAddress.parseString(address), data, false, null);
    }

    @Override
    public void tick() {
        ServerStatus.refreshIfStale();
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public boolean shouldCloseOnEsc() {
        return false;
    }

    /** Jobb Shift: a modulmenü a főmenüből is elérhető. */
    @Override
    public boolean keyPressed(KeyEvent event) {
        if (Keybinds.MENU.matches(event)) {
            minecraft.gui.setScreen(new ModMenuScreen(this));
            return true;
        }
        return super.keyPressed(event);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        // A panorámát az extractRenderState rajzolja (mint a gyári főmenü).
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        try {
            draw(g, mouseX, mouseY, partialTick);
        } catch (Throwable t) {
            LunaryaClient.disableCustomTitle(t);
        }
    }

    private void draw(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        long now = Util.getMillis();
        if (fadeStart < 0) {
            fadeStart = now;
        }
        float bg = fadeIn ? Mth.clamp((now - fadeStart) / 1000f, 0f, 1f) : 1f;
        float ui = fadeIn ? Mth.clamp((now - fadeStart - 350) / 900f, 0f, 1f) : 1f;
        float time = (now % 600_000L) / 1000f;
        int cx = width / 2;

        extractPanorama(g, partialTick);
        // Alul sötétebb, hogy a gombok jól olvashatók legyenek
        g.fillGradient(0, height / 3, width, height, 0x00000000, 0x80160F3C);
        if (bg < 1f) {
            g.fill(0, 0, width, height, argb(1f - bg, LunaryaClient.LOADING_BACKGROUND));
        }

        fadeWidgets(ui);

        // Embléma lüktető fénnyel
        float pulse = 0.8f + 0.2f * Mth.sin(time * 1.7);
        int gs = Math.round(emblemSize * 1.9f);
        int ecy = emblemY + emblemSize / 2;
        g.blit(RenderPipelines.GUI_TEXTURED, GLOW, cx - gs / 2, ecy - gs / 2, 0f, 0f, gs, gs, 128, 128, 128, 128,
                argb(ui * pulse * 0.85f, 0xFFFFFF));
        int bob = Math.round(Mth.sin(time * 1.1) * 1.5f);
        g.blit(RenderPipelines.GUI_TEXTURED, EMBLEM, cx - emblemSize / 2, emblemY + bob, 0f, 0f, emblemSize,
                emblemSize, 512, 512, 512, 512, argb(ui, 0xFFFFFF));

        g.centeredText(font, Component.translatable("lunarya.menu.welcome", minecraft.getUser().getName()), cx,
                welcomeY, argb(ui, LAVENDER));

        // Üveghatású panel a gombok mögött
        g.blitSprite(RenderPipelines.GUI_TEXTURED, PANEL, panelX, panelY, panelW, panelH, argb(ui * 0.9f, 0xFFFFFF));

        super.extractRenderState(g, mouseX, mouseY, partialTick);

        drawStatus(g, cx, statusY, ui, time);

        // Lábléc: verzió, alatta a készítő és a modulmenü billentyűje
        String version = LunaryaClient.gameVersion();
        g.text(font, Component.translatable("lunarya.footer", LunaryaClient.VERSION, version), 3, height - 20,
                argb(ui, DIM));
        Component credit = Component.translatable("lunarya.credit",
                Component.literal(LunaryaClient.AUTHORS[0]).withColor(LAVENDER),
                Component.literal(LunaryaClient.AUTHORS[1]).withColor(LAVENDER));
        int creditW = font.width(credit);
        g.text(font, credit, 3, height - 10, argb(ui, DIM));
        // a billentyű-tipp csak akkor, ha elfér a jobb alsó Mojang-felirat mellett
        Component hint = Component.translatable("lunarya.menu.hint");
        int hintX = 3 + creditW + 8;
        int copyrightX = width - font.width(Component.translatable("title.credits")) - 3;
        if (hintX + font.width(hint) + 8 <= copyrightX) {
            g.text(font, hint, hintX, height - 10, argb(ui * 0.8f, DIM));
        }
    }

    private void drawStatus(GuiGraphicsExtractor g, int cx, int y, float ui, float time) {
        Component text;
        int dot;
        switch (ServerStatus.state) {
            case ONLINE -> {
                text = Component.translatable("lunarya.status.online", ServerStatus.online, ServerStatus.max,
                        ServerStatus.ping);
                dot = 0x5BE38B;
            }
            case OFFLINE -> {
                text = Component.translatable("lunarya.status.offline");
                dot = 0xF06A7A;
            }
            default -> {
                text = Component.translatable("lunarya.status.checking");
                dot = 0xB0A8E0;
            }
        }
        int tw = font.width(text);
        int x = cx - (tw + 9) / 2;
        float blink = ServerStatus.state == ServerStatus.State.ONLINE ? 0.65f + 0.35f * Mth.sin(time * 3.0) : 1f;
        g.fill(x, y + 1, x + 5, y + 6, argb(ui * blink, dot));
        g.fill(x + 1, y, x + 4, y + 7, argb(ui * blink, dot));
        g.text(font, text, x + 9, y, argb(ui, LAVENDER));
    }
}
