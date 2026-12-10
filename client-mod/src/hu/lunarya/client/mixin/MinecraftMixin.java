package hu.lunarya.client.mixin;

import hu.lunarya.client.LunaryaClient;
import hu.lunarya.client.module.ModuleManager;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Ablakcím („Lunarya Kliens · Minecraft …”) és a modulok tickje. */
@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
    @Inject(method = "createTitle", at = @At("HEAD"), cancellable = true)
    private void lunarya$windowTitle(CallbackInfoReturnable<String> cir) {
        cir.setReturnValue(LunaryaClient.windowTitle());
    }

    @Inject(method = "tick", at = @At("HEAD"))
    private void lunarya$tick(CallbackInfo ci) {
        ModuleManager.get().tick();
        LunaryaClient.announceReady();
    }

    @Inject(method = "stop", at = @At("HEAD"))
    private void lunarya$save(CallbackInfo ci) {
        if (ModuleManager.ready()) {
            ModuleManager.get().saveIfDirty();
        }
    }
}
