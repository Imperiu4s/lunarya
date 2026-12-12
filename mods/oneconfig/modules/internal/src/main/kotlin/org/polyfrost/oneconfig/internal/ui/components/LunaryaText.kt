package org.polyfrost.oneconfig.internal.ui.components

import org.polyfrost.oneconfig.api.config.v1.Node
import org.polyfrost.oneconfig.api.config.v1.Tree
import org.polyfrost.oneconfig.api.platform.v1.Platform
import org.polyfrost.oneconfig.internal.ui.api.ConfigRegistry
import org.polyfrost.oneconfig.internal.ui.api.TreeConfigData
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Lunarya: a kulcs nélküli angol feliratok (a modulok opcióinak címe, leírása, csoportjai, a modok leírása)
 * fordítása.
 *
 * A fordítás a nyelvfájlban van, `lunarya.text.<az angol szöveg SHA-1-ének első 16 hexa jegye>` kulcson, így a
 * Minecraft nyelvválasztása dönti el, melyik nyelven jelenik meg. Az angol nyelvfájlban nincs ilyen kulcs, ott a
 * felirat változatlan marad. A nyelvfájlban a `%` jelet duplázni kell (`%%`), mert a lekérés formáz.
 *
 * A modok, modulok és HUD-elemek neve ([name]) minden nyelven eredeti alakjában marad.
 *
 * Fejlesztéshez: ha a `LUNARYA_TEXT_DUMP` környezeti változó egy fájl útvonala, a még le nem fordított
 * feliratok (és a menü első megnyitásakor az összes beállítás szövege) ebbe a fájlba kerülnek.
 */
object LunaryaText {
    private const val MAX_LENGTH = 4000
    private const val KEY_DIGITS = 16

    private val keys = ConcurrentHashMap<String, String>()
    private val names: MutableSet<String> = ConcurrentHashMap.newKeySet()
    private val dump: TextDump? = System.getenv("LUNARYA_TEXT_DUMP")?.takeIf { it.isNotBlank() }?.let { TextDump(Path.of(it)) }

    fun key(text: String): String = keys.getOrPut(text) {
        val digest = MessageDigest.getInstance("SHA-1").digest(text.toByteArray(Charsets.UTF_8))
        val hex = StringBuilder()
        for (byte in digest) hex.append(Character.forDigit((byte.toInt() shr 4) and 0xF, 16)).append(Character.forDigit(byte.toInt() and 0xF, 16))
        "lunarya.text." + hex.substring(0, KEY_DIGITS)
    }

    /** A felirat a játék nyelvén, ha van hozzá fordítás; különben változatlanul */
    fun of(text: String): String {
        if (text.isBlank() || text.length > MAX_LENGTH || text.none { it.isLetter() }) return text
        if (text in names) return stripPoly(text)
        dump?.start()
        val key = key(text)
        val i18n = Platform.i18n()
        if (i18n.hasTranslation(key)) return i18n.translateString(key)
        dump?.add(text)
        return text
    }

    /** [of] a szövegekre; minden más (pl. kész komponens) változatlan */
    fun ofAny(value: Any?): Any? = if (value is String) of(value) else value

    /**
     * Mod-, modul- vagy HUD-név: nem fordul le, csak a „Poly” előtag kerül le róla (PolySprint → Sprint). A nevet
     * megjegyzi, így a menü más helyein (oldalcím, keresés) is így jelenik meg.
     */
    fun name(value: Any?): Any? {
        if (value !is String || value.isBlank()) return value
        names += value
        return stripPoly(value)
    }

    fun stripPoly(text: String): String =
        if (text.length > 4 && text.startsWith("Poly") && text[4].isUpperCase()) text.substring(4) else text

    private class TextDump(private val file: Path) {
        private val seen: MutableSet<String> = ConcurrentHashMap.newKeySet()

        @Volatile
        private var walked = false

        @Volatile
        private var dirty = false

        init {
            val writer = Thread({
                while (!Thread.currentThread().isInterrupted) {
                    try {
                        Thread.sleep(FLUSH_MS)
                    } catch (_: InterruptedException) {
                        break
                    }
                    if (dirty) flush()
                }
            }, "Lunarya text dump")
            writer.isDaemon = true
            writer.start()
        }

        fun add(text: String) {
            if (seen.add(text)) dirty = true
        }

        /** A menü első használatakor az összes beállítás szövegét is felveszi */
        fun start() {
            if (walked) return
            walked = true
            runCatching {
                for (config in ConfigRegistry.configs.toList()) {
                    (config.title as? String)?.let(::of)
                    config.description?.let(::of)
                    if (config is TreeConfigData) walk(config.tree)
                }
            }
        }

        private fun walk(node: Node) {
            (node.title as? String)?.let(::of)
            (node.description as? String)?.let(::of)
            node.metadata?.values?.forEach { value ->
                when (value) {
                    is String -> of(value)
                    is Array<*> -> value.forEach { (it as? String)?.let(::of) }
                    is Iterable<*> -> value.forEach { (it as? String)?.let(::of) }
                    else -> Unit
                }
            }
            if (node is Tree) node.map.values.forEach(::walk)
        }

        private fun flush() {
            dirty = false
            val sorted = seen.toSortedSet()
            val json = sorted.joinToString(",\n", "[\n", "\n]\n") { text ->
                val escaped = StringBuilder("  \"")
                for (c in text) {
                    when {
                        c == '"' -> escaped.append("\\\"")
                        c == '\\' -> escaped.append("\\\\")
                        c == '\n' -> escaped.append("\\n")
                        c == '\r' -> escaped.append("\\r")
                        c == '\t' -> escaped.append("\\t")
                        c < ' ' -> escaped.append(String.format("\\u%04x", c.code))
                        else -> escaped.append(c)
                    }
                }
                escaped.append('"').toString()
            }
            runCatching { Files.writeString(file, json) }
        }

        companion object {
            private const val FLUSH_MS = 3000L
        }
    }
}
