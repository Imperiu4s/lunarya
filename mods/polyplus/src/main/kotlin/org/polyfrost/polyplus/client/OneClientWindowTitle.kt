package org.polyfrost.polyplus.client

import net.fabricmc.loader.api.FabricLoader
//? if > 1.8.9 {
import net.minecraft.client.Minecraft
//?} else {
/*import org.lwjgl.opengl.Display
*///?}

object OneClientWindowTitle {
    // Lunarya: az ablakcímben a kliens neve áll, verziószám nélkül
    private const val CLIENT_NAME = "LunaryaClient"

    private val title: String? by lazy {
        runCatching { build() }.getOrNull()
    }

    @Volatile
    private var enabled = true
    private var vanillaTitle: String? = null

    @JvmStatic
    fun apply(vanilla: String): String {
        vanillaTitle = vanilla
        return if (enabled) title ?: vanilla else vanilla
    }

    fun refresh() {
        enabled = PolyPlusConfig.oneClientWindowTitle
        runCatching {
            //? if > 1.8.9 {
            Minecraft.getInstance()?.takeIf { it.window != null }?.updateTitle()
            //?} else {
            /*val vanilla = vanillaTitle
            if (vanilla != null && Display.isCreated()) Display.setTitle(apply(vanilla))
            *///?}
        }
    }

    private fun build(): String {
        val client = CLIENT_NAME
        val minecraft = FabricLoader.getInstance().getModContainer("minecraft")
            .map { it.metadata.version.friendlyString }
            .orElse("")
        return if (minecraft.isBlank()) client else "$client - Minecraft $minecraft"
    }
}
