package hu.lunarya.client.mixin;

import hu.lunarya.client.LunaryaClient;
import net.minecraft.client.gui.screens.LoadingOverlay;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Constant;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyConstant;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Betöltőképernyő: éjkék-lila háttér a Mojang-piros helyett (a feliratot a textúra adja),
 * és rövidebb kivárás a végén.
 *
 * <p>A gyári képernyő a betöltés befejezése után még 1 másodpercig állva marad, majd
 * további 1 másodperc alatt tűnik el, vagyis indításkor 2 másodpercig várunk feleslegesen.
 * Nálunk ez összesen kb. 0,4 másodperc.
 */
@Mixin(LoadingOverlay.class)
public abstract class LoadingOverlayMixin {
    /** A kivárás és az eltűnés hossza (ms; gyárilag 1000). */
    private static final float FADE_OUT_MS = 200f;
    /** Erőforráscsomag-váltáskor a beúszás hossza (ms; gyárilag 500). */
    private static final float FADE_IN_MS = 250f;

    @Inject(method = "lambda$static$0", at = @At("HEAD"), cancellable = true)
    private static void lunarya$background(CallbackInfoReturnable<Integer> cir) {
        cir.setReturnValue(LunaryaClient.LOADING_BACKGROUND);
    }

    @ModifyConstant(method = "extractRenderState", constant = @Constant(floatValue = 1000.0f))
    private float lunarya$fadeOut(float original) {
        return FADE_OUT_MS;
    }

    @ModifyConstant(method = "extractRenderState", constant = @Constant(floatValue = 500.0f))
    private float lunarya$fadeIn(float original) {
        return FADE_IN_MS;
    }
}
