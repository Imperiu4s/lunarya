package hu.lunarya.client.mixin;

import hu.lunarya.client.gui.HudEditorScreen;
import hu.lunarya.client.module.ModuleManager;
import hu.lunarya.client.module.impl.CrosshairModule;
import hu.lunarya.client.module.impl.EffectsModule;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.Hud;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A Lunarya HUD-modulok a gyári HUD-ba rajzolódnak (a chat alá, F1-re eltűnnek). */
@Mixin(Hud.class)
public abstract class HudMixin {
    @Inject(method = "extractRenderState", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/client/gui/Hud;extractScoreboardSidebar(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V"))
    private void lunarya$modules(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        ModuleManager.get().renderHud(g);
    }

    /** A HUD-szerkesztőben a chat ne takarja el az elemeket. */
    @Inject(method = "extractChat", at = @At("HEAD"), cancellable = true)
    private void lunarya$hideChatInEditor(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        if (Minecraft.getInstance().gui.screen() instanceof HudEditorScreen) {
            ci.cancel();
        }
    }

    @Inject(method = "extractEffects", at = @At("HEAD"), cancellable = true)
    private void lunarya$hideEffects(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        if (EffectsModule.hidesVanilla()) {
            ci.cancel();
        }
    }

    @Inject(method = "extractCrosshair", at = @At("HEAD"), cancellable = true)
    private void lunarya$crosshair(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        if (CrosshairModule.draw(g)) {
            ci.cancel();
        }
    }
}
