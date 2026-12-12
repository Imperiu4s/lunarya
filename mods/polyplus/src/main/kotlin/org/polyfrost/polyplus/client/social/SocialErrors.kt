package org.polyfrost.polyplus.client.social

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import org.polyfrost.oneconfig.api.notifications.v1.Notifications
import org.polyfrost.polyplus.client.utils.ClientPlatform
import java.util.concurrent.atomic.AtomicInteger

object SocialErrors {
    private val _events = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val events = _events.asSharedFlow()
    private val hosts = AtomicInteger(0)

    internal fun hostShown() {
        hosts.incrementAndGet()
    }

    internal fun hostHidden() {
        hosts.decrementAndGet()
    }

    private fun hostOnScreen(): Boolean = hosts.get() > 0 && ClientPlatform.currentScreen() != null

    fun emit(message: String) {
        if (hostOnScreen()) {
            _events.tryEmit(message)
        } else {
            runCatching { Notifications.error("Lunarya", message) }
        }
    }

    fun emit(fallback: String, cause: Throwable) {
        emit(cause.toUserMessage(fallback))
    }
}

private val SERVER_TEXT = Regex("Text: \"(.*)\"$", RegexOption.DOT_MATCHES_ALL)

fun Throwable.toUserMessage(fallback: String): String {
    // Lunarya: a Központ {"error": kód, "message": szöveg} választ ad; a szöveg a felhasználónak szól
    if (this is org.polyfrost.polyplus.client.network.http.PartyApiException) {
        val text = message
        if (!text.isNullOrBlank() && text != code && !text.startsWith("HTTP ")) return text
    }
    val extracted = message?.let { SERVER_TEXT.find(it)?.groupValues?.get(1)?.trim() }
    if (extracted.isNullOrBlank()) return fallback
    return serverMessage(extracted) ?: extracted
}

private fun serverMessage(text: String): String? {
    if (!text.startsWith("{")) return null
    return runCatching {
        val body = org.polyfrost.polyplus.client.PolyPlusClient.JSON.parseToJsonElement(text) as? kotlinx.serialization.json.JsonObject
        val field = body?.get("message") ?: body?.get("error")
        (field as? kotlinx.serialization.json.JsonPrimitive)?.takeIf { it.isString }?.content
    }.getOrNull()?.takeIf { it.isNotBlank() }
}
