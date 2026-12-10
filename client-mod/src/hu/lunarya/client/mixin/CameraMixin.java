package hu.lunarya.client.mixin;

import hu.lunarya.client.module.impl.FreelookModule;
import hu.lunarya.client.module.impl.ZoomModule;
import net.minecraft.client.Camera;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Nagyítás (a látószöget a Zoom modul szűkíti) és szabad nézelődés (a kamera iránya). */
@Mixin(Camera.class)
public abstract class CameraMixin {
    @Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
    private void lunarya$zoom(float partialTick, CallbackInfoReturnable<Float> cir) {
        cir.setReturnValue(ZoomModule.applyFov(cir.getReturnValueF()));
    }

    @Redirect(method = "alignWithEntity",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/Entity;getViewYRot(F)F"))
    private float lunarya$freelookYaw(Entity entity, float partialTick) {
        return FreelookModule.active() ? FreelookModule.yaw(0f) : entity.getViewYRot(partialTick);
    }

    @Redirect(method = "alignWithEntity",
            at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/Entity;getViewXRot(F)F"))
    private float lunarya$freelookPitch(Entity entity, float partialTick) {
        return FreelookModule.active() ? FreelookModule.pitch(0f) : entity.getViewXRot(partialTick);
    }
}
