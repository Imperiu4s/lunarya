package hu.lunarya.client.mixin;

import hu.lunarya.client.DiscordPresence;
import hu.lunarya.client.LunaryaClient;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Tickenként: a Discord-állapot és a launchernek szóló „kész” jelzés. */
@Mixin(Minecraft.class)
public abstract class MinecraftMixin {
    @Inject(method = "tick", at = @At("HEAD"))
    private void lunarya$tick(CallbackInfo ci) {
        DiscordPresence.tick((Minecraft) (Object) this, true);
        LunaryaClient.announceReady();
    }
}
