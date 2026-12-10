package hu.lunarya.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.input.InputWithModifiers;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/** A főmenü kiemelt, világító „Csatlakozás” gombja. */
public final class PrimaryButton extends AbstractButton {
    private static final Identifier SPRITE = Identifier.fromNamespaceAndPath("lunarya", "primary_button");
    private static final Identifier SPRITE_HI = Identifier.fromNamespaceAndPath("lunarya", "primary_button_highlighted");
    private static final Identifier GLOW = Identifier.fromNamespaceAndPath("lunarya", "textures/gui/glow.png");

    private final Runnable action;
    private float hover;

    public PrimaryButton(int x, int y, int width, int height, Component message, Runnable action) {
        super(x, y, width, height, message);
        this.action = action;
    }

    @Override
    public void onPress(InputWithModifiers input) {
        action.run();
    }

    @Override
    protected void extractContents(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        boolean hi = active && isHoveredOrFocused();
        hover += ((hi ? 1f : 0f) - hover) * 0.2f;
        int x = getX();
        int y = getY();
        int w = getWidth();
        int h = getHeight();
        float glow = (0.35f + 0.45f * hover) * alpha;
        g.blit(RenderPipelines.GUI_TEXTURED, GLOW, x - 18, y - 14, 0f, 0f, w + 36, h + 28, 128, 128, 128, 128,
                LunaryaTitleScreen.argb(glow, 0xFFFFFF));
        g.blitSprite(RenderPipelines.GUI_TEXTURED, hi ? SPRITE_HI : SPRITE, x, y, w, h,
                LunaryaTitleScreen.argb(alpha, 0xFFFFFF));
        int color = active ? 0xFFFFFF : 0xA8A0C8;
        g.centeredText(Minecraft.getInstance().font, getMessage(), x + w / 2, y + (h - 8) / 2,
                LunaryaTitleScreen.argb(alpha, color));
    }

    @Override
    protected void updateWidgetNarration(NarrationElementOutput output) {
        defaultButtonNarrationText(output);
    }
}
