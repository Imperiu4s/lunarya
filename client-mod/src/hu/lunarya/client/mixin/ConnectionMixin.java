package hu.lunarya.client.mixin;

import hu.lunarya.client.Center;
import net.minecraft.network.Connection;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyVariable;

/**
 * Lunarya-szerverre csatlakozáskor a kézfogás címmezőjébe kerül a Központban igazolt
 * egyszer használatos azonosító (lásd {@link Center#handshakeHost}). Ez a metódus fut a
 * normál csatlakozásnál és a szerverek közti átirányításnál (transfer) is.
 */
@Mixin(Connection.class)
public abstract class ConnectionMixin {
    @ModifyVariable(
            method = "initiateServerboundPlayConnection(Ljava/lang/String;ILnet/minecraft/network/ProtocolInfo;Lnet/minecraft/network/ProtocolInfo;Lnet/minecraft/network/ClientboundPacketListener;Z)V",
            at = @At("HEAD"),
            argsOnly = true,
            ordinal = 0)
    private String lunarya$auth(String host) {
        return Center.handshakeHost(host);
    }
}
