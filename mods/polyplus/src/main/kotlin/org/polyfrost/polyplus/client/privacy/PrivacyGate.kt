package org.polyfrost.polyplus.client.privacy

import org.polyfrost.polyplus.libs.ktor.client.plugins.api.createClientPlugin
import org.polyfrost.polyplus.libs.ktor.http.Url
import org.polyfrost.polyplus.client.PolyPlusConfig
import org.polyfrost.polyplus.privacy.PrivacyConsent

class OnlineServicesDisabledException(url: String) : IllegalStateException(
    "Lunarya online features are disabled (Terms of Service / Privacy Policy not accepted): $url",
) {
    override fun fillInStackTrace(): Throwable = this
}

// Lunarya: csak a közösségi szolgáltatások szervere kér hozzájárulást; a Központ
// nyilvános adatai (hírek, szerverlista) enélkül is elérhetők
private const val POLYFROST_DOMAIN = "plus.lunarya.hu"

fun isPolyfrostHost(host: String, backendHost: String?): Boolean {
    val normalized = host.lowercase().trimEnd('.')
    if (normalized == backendHost?.lowercase()?.trimEnd('.')) return true
    return normalized == POLYFROST_DOMAIN || normalized.endsWith(".$POLYFROST_DOMAIN")
}

private fun backendHost(): String? =
    runCatching { Url(PolyPlusConfig.apiUrl.url).host }.getOrNull()

val PrivacyGate = createClientPlugin("PolyPlusPrivacyGate") {
    onRequest { request, _ ->
        if (!isPolyfrostHost(request.url.host, backendHost())) return@onRequest
        if (org.polyfrost.polyplus.LunaryaOnline.SOCIAL) {
            // Lunarya: barát/party módban csak a Központ által kiszolgált útvonalak mennek ki
            val encoded = request.url.build().encodedPath
            if (!encoded.startsWith("/api/plus/")) return@onRequest
            if (!org.polyfrost.polyplus.LunaryaOnline.allowsSocialPath(encoded.removePrefix("/api/plus"))) {
                throw OnlineServicesDisabledException(request.url.buildString())
            }
            return@onRequest
        }
        if (!PrivacyConsent.allowsOnlineServices()) {
            throw OnlineServicesDisabledException(request.url.buildString())
        }
    }
}
