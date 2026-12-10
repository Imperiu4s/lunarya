package hu.lunarya.client.mixin;

import hu.lunarya.client.module.impl.NametagsModule;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Névcímkék modul: a saját névcímke is megjelenik (a gyári kód a kamerát viselő játékosnál elrejti). */
@Mixin(LivingEntityRenderer.class)
public abstract class LivingEntityRendererMixin {
    @Inject(method = "shouldShowName(Lnet/minecraft/world/entity/LivingEntity;D)Z", at = @At("HEAD"),
            cancellable = true)
    private void lunarya$ownNametag(LivingEntity entity, double distanceSq, CallbackInfoReturnable<Boolean> cir) {
        if (NametagsModule.showOwn(entity)) {
            cir.setReturnValue(true);
        }
    }
}
