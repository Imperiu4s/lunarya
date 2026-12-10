package hu.lunarya.client.mixin;

import hu.lunarya.client.module.ModuleManager;
import net.minecraft.client.KeyboardHandler;
import net.minecraft.client.input.KeyEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** A modulok gyorsbillentyűi (lenyomáskor, csak játék közben, nyitott menü nélkül). */
@Mixin(KeyboardHandler.class)
public abstract class KeyboardHandlerMixin {
    @Inject(method = "keyPress", at = @At("HEAD"))
    private void lunarya$moduleKeys(long window, int action, KeyEvent event, CallbackInfo ci) {
        if (action == 1 && ModuleManager.ready()) {
            ModuleManager.get().onKey(event.key());
        }
    }
}
