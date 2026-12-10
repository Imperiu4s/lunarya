package hu.lunarya.client.mixin;

import hu.lunarya.client.CenterSkins;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** A Lunarya szerveren a játékosok a Központban beállított skinjükkel és köpenyükkel látszanak. */
@Mixin(PlayerInfo.class)
public abstract class PlayerInfoMixin {
    @Shadow
    public abstract com.mojang.authlib.GameProfile getProfile();

    @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true)
    private void lunarya$skin(CallbackInfoReturnable<PlayerSkin> cir) {
        PlayerSkin patched = CenterSkins.patch(getProfile().name(), cir.getReturnValue());
        if (patched != cir.getReturnValue()) {
            cir.setReturnValue(patched);
        }
    }
}
