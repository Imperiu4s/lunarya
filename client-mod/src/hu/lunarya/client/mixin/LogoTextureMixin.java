package hu.lunarya.client.mixin;

import hu.lunarya.client.LunaryaClient;
import net.minecraft.client.renderer.texture.TextureContents;
import net.minecraft.server.packs.resources.ResourceManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * A betöltőképernyő logóját a játék a beépített csomagból olvassa (nem az
 * erőforráscsomagokból), ezért itt cseréljük a LUNARYA feliratra.
 */
@Mixin(targets = "net.minecraft.client.gui.screens.LoadingOverlay$LogoTexture")
public abstract class LogoTextureMixin {
    @Inject(method = "loadContents", at = @At("HEAD"), cancellable = true)
    private void lunarya$loadingLogo(ResourceManager manager, CallbackInfoReturnable<TextureContents> cir) {
        TextureContents logo = LunaryaClient.loadingLogo();
        if (logo != null) {
            cir.setReturnValue(logo);
        }
    }
}
