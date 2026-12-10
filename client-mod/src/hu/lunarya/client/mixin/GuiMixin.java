package hu.lunarya.client.mixin;

import hu.lunarya.client.LunaryaClient;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/** Minden gyári főmenüt a Lunarya főmenüre cserél. */
@Mixin(Gui.class)
public abstract class GuiMixin {
    @ModifyVariable(method = "setScreen", at = @At("HEAD"), argsOnly = true)
    private Screen lunarya$customTitle(Screen screen) {
        return LunaryaClient.replaceTitle(screen);
    }
}
