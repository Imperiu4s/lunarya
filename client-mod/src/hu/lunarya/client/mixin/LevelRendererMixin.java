package hu.lunarya.client.mixin;

import hu.lunarya.client.module.impl.BlockHighlightModule;
import net.minecraft.client.renderer.LevelRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Blokk-kiemelés: a nézett blokk körvonalának színe és vastagsága. */
@Mixin(LevelRenderer.class)
public abstract class LevelRendererMixin {
    @ModifyVariable(method = "submitHitOutline", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private int lunarya$outlineColor(int color) {
        return BlockHighlightModule.color(color);
    }

    @ModifyVariable(method = "submitHitOutline", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private float lunarya$outlineWidth(float width) {
        return BlockHighlightModule.width(width);
    }
}
