package hu.lunarya.client.mixin;

import hu.lunarya.client.Keybinds;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Options;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** A Lunarya billentyűi bekerülnek az Irányítás menübe és az options.txt-be. */
@Mixin(Options.class)
public abstract class OptionsMixin {
    @Shadow @Final @Mutable public KeyMapping[] keyMappings;

    @Inject(method = "load", at = @At("HEAD"))
    private void lunarya$keys(CallbackInfo ci) {
        keyMappings = Keybinds.append(keyMappings);
    }

    /** „Háttér elmosása a menükben” kikapcsolva: a menük mögött nincs elmosás. */
    @Inject(method = "getMenuBackgroundBlurriness", at = @At("HEAD"), cancellable = true)
    private void lunarya$blur(CallbackInfoReturnable<Integer> cir) {
        if (hu.lunarya.client.module.ModuleManager.ready()
                && !hu.lunarya.client.module.ClientSettings.get().blur.on()) {
            cir.setReturnValue(0);
        }
    }
}
