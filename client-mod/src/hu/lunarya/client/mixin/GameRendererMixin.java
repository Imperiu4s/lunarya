package hu.lunarya.client.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import hu.lunarya.client.module.impl.NoHurtCamModule;
import net.minecraft.client.renderer.GameRenderer;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Nyugodt kamera: sebzéskor nem billen meg a kép. */
@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {
    @Inject(method = "bobHurt", at = @At("HEAD"), cancellable = true)
    private void lunarya$noHurtCam(CameraRenderState camera, PoseStack pose, CallbackInfo ci) {
        if (NoHurtCamModule.active()) {
            ci.cancel();
        }
    }
}
