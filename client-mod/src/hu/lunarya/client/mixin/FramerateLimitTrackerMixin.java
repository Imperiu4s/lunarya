package hu.lunarya.client.mixin;

import com.mojang.blaze3d.platform.FramerateLimitTracker;
import hu.lunarya.client.module.ClientSettings;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** FPS-korlát a háttérben: ha a játékablak nincs előtérben, kíméljük a gépet. */
@Mixin(FramerateLimitTracker.class)
public abstract class FramerateLimitTrackerMixin {
    @Inject(method = "getFramerateLimit", at = @At("RETURN"), cancellable = true)
    private void lunarya$background(CallbackInfoReturnable<Integer> cir) {
        int cap = ClientSettings.get().backgroundFps();
        if (cap <= 0 || cir.getReturnValueI() <= cap) {
            return;
        }
        Minecraft mc = Minecraft.getInstance();
        if (mc != null && mc.getWindow() != null && !mc.getWindow().isFocused()) {
            cir.setReturnValue(cap);
        }
    }
}
