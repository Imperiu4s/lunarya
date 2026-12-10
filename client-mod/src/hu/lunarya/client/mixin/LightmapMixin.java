package hu.lunarya.client.mixin;

import hu.lunarya.client.module.impl.FullbrightModule;
import net.minecraft.client.renderer.LightmapRenderStateExtractor;
import net.minecraft.client.renderer.state.LightmapRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Teljes fényerő: a fénytérkép éjjellátással készül (csak a kliensen). */
@Mixin(LightmapRenderStateExtractor.class)
public abstract class LightmapMixin {
    @Inject(method = "extract", at = @At("TAIL"))
    private void lunarya$fullbright(LightmapRenderState state, float partialTick, CallbackInfo ci) {
        if (FullbrightModule.active()) {
            state.nightVisionEffectIntensity = 1f;
        }
    }
}
