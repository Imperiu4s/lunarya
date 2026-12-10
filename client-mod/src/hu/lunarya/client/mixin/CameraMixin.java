package hu.lunarya.client.mixin;

import hu.lunarya.client.module.impl.ZoomModule;
import net.minecraft.client.Camera;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Nagyítás: a látószöget a Zoom modul szűkíti. */
@Mixin(Camera.class)
public abstract class CameraMixin {
    @Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
    private void lunarya$zoom(float partialTick, CallbackInfoReturnable<Float> cir) {
        cir.setReturnValue(ZoomModule.applyFov(cir.getReturnValueF()));
    }
}
