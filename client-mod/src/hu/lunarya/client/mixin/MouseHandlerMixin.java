package hu.lunarya.client.mixin;

import com.mojang.blaze3d.platform.InputConstants;
import hu.lunarya.client.module.impl.CpsModule;
import hu.lunarya.client.module.impl.FreelookModule;
import hu.lunarya.client.module.impl.ZoomModule;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import net.minecraft.client.player.LocalPlayer;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Kattintásszámlálás (CPS), görgetés nagyításkor, lassabb egér nagyítás közben és szabad nézelődés. */
@Mixin(MouseHandler.class)
public abstract class MouseHandlerMixin {
    @Shadow @Final private Minecraft minecraft;
    @Shadow private double accumulatedDX;
    @Shadow private double accumulatedDY;

    @Inject(method = "onButton", at = @At("HEAD"))
    private void lunarya$cps(long window, MouseButtonInfo info, int action, CallbackInfo ci) {
        if (action == InputConstants.PRESS && minecraft.gui.screen() == null) {
            CpsModule.click(info.button());
        }
    }

    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void lunarya$zoomScroll(long window, double xOffset, double yOffset, CallbackInfo ci) {
        if (minecraft.gui.screen() == null && ZoomModule.onScroll(yOffset)) {
            ci.cancel();
        }
    }

    @Inject(method = "turnPlayer", at = @At("HEAD"))
    private void lunarya$zoomMouse(double movementTime, CallbackInfo ci) {
        double f = ZoomModule.mouseFactor();
        if (f != 1.0) {
            accumulatedDX *= f;
            accumulatedDY *= f;
        }
    }

    @Redirect(method = "turnPlayer",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/client/player/LocalPlayer;turn(DD)V"))
    private void lunarya$freelook(LocalPlayer player, double dx, double dy) {
        if (!FreelookModule.turn(dx, dy)) {
            player.turn(dx, dy);
        }
    }
}
