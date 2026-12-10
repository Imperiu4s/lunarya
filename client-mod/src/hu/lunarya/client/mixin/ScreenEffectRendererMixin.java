package hu.lunarya.client.mixin;

import hu.lunarya.client.module.impl.LowFireModule;
import net.minecraft.client.renderer.ScreenEffectRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.Constant;
import org.spongepowered.asm.mixin.injection.ModifyConstant;

/**
 * Alacsony tűz: égéskor a lángok lejjebb kerülnek a képernyőn. A tűz-effekt később,
 * egy elhalasztott rajzolásban készül, ezért a lángok saját függőleges eltolását
 * (−0,3) módosítjuk magában a rajzoló függvényben.
 */
@Mixin(ScreenEffectRenderer.class)
public abstract class ScreenEffectRendererMixin {
    @ModifyConstant(method = "lambda$submitFire$0", constant = @Constant(floatValue = -0.3f))
    private static float lunarya$lowFire(float y) {
        return y - LowFireModule.offset();
    }
}
