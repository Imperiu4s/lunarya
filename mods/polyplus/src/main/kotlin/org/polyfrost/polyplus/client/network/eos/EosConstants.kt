package org.polyfrost.polyplus.client.network.eos

import org.polyfrost.polyplus.PolyPlusConstants
import org.polyfrost.polyplus.client.PolyPlusConfig

object EosConstants {
    const val PRODUCT_NAME: String = "PolyPlus"
    const val PRODUCT_VERSION: String = "1.0"
}

enum class EosMode(
    val productId: String,
    val sandboxId: String,
    val deploymentId: String,
    val clientId: String,
    val clientSecret: String,
) {
    PRODUCTION(
        productId = "",
        sandboxId = "",
        deploymentId = "",
        clientId = "",
        clientSecret = "",
    ),
    TESTING(
        productId = "",
        sandboxId = "",
        deploymentId = "",
        clientId = "",
        clientSecret = "",
    );

    companion object {
        private const val STAGING_URL = "https://plus-staging.lunarya.hu"

        val current: EosMode
            get() = when (System.getProperty("polyplus.eosMode")?.trim()?.lowercase()) {
                "production" -> PRODUCTION
                "testing" -> TESTING
                else -> if (PolyPlusConstants.IS_TESTER || PolyPlusConfig.apiUrl.url == STAGING_URL) TESTING else PRODUCTION
            }
    }
}
