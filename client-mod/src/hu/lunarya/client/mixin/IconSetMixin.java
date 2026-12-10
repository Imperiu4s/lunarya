package hu.lunarya.client.mixin;

import com.mojang.blaze3d.platform.IconSet;
import hu.lunarya.client.LunaryaClient;
import java.io.InputStream;
import java.util.List;
import net.minecraft.server.packs.PackMetadataResources;
import net.minecraft.server.packs.resources.IoSupplier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Ablakikon: a Lunarya logó a Minecraft-fű helyett. */
@Mixin(IconSet.class)
public abstract class IconSetMixin {
    @Inject(method = "getStandardIcons", at = @At("HEAD"), cancellable = true)
    private void lunarya$icons(PackMetadataResources resources, CallbackInfoReturnable<List<IoSupplier<InputStream>>> cir) {
        List<IoSupplier<InputStream>> icons = LunaryaClient.icons();
        if (icons != null) {
            cir.setReturnValue(icons);
        }
    }
}
