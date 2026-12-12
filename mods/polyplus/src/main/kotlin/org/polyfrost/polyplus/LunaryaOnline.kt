package org.polyfrost.polyplus

/**
 * Lunarya: a PolyPlus online funkciói közül a barátok, a parti és a csevegés (privát, csoportos és
 * parti-üzenetek) a Lunarya Központon keresztül mennek ([SOCIAL]); a többi (globális chat, kozmetikumok,
 * hang, világmegosztás) a saját Lunarya+ szerverig kikapcsolva marad, és a Polyfrost szolgáltatásait
 * egyáltalán nem hívjuk.
 */
object LunaryaOnline {
    /** A teljes Lunarya+ szerver (még nincs élesben) */
    @JvmField
    val ENABLED: Boolean = System.getProperty("lunarya.plusOnline") == "true"

    /** A saját Lunarya+ szerver címe (a teljes online módhoz) */
    const val PLUS_URL: String = "https://plus.lunarya.hu"

    /** A Központ címe, amelyet a launcher ad át (`-Dlunarya.center`) */
    @JvmField
    val CENTER: String? = System.getProperty("lunarya.center")?.trim()?.trimEnd('/')
        ?.takeIf { it.startsWith("https://") || it.startsWith("http://") }

    /** A launcher-token a Központhoz; a launcher környezeti változóban adja át, nem a parancssorban */
    private val SESSION: String? = System.getenv("LUNARYA_SESSION")?.trim()?.takeIf { it.isNotEmpty() && it.length < 200 }

    /** Barátok, parti és csevegés a Központon keresztül (a Lunarya-fiókkal indított játékban) */
    @JvmField
    val SOCIAL: Boolean = !ENABLED && CENTER != null && SESSION != null

    /** A Központ barát- és parti-API-ja */
    @JvmField
    val SOCIAL_API: String? = if (SOCIAL) "$CENTER/api/plus" else null

    /** A Központ-token, ha a barátok és a parti a Központon mennek */
    @JvmStatic
    fun socialToken(): String? = if (SOCIAL) SESSION else null

    /** A Központ ezeket az útvonalakat szolgálja ki; a többi online funkció kérését el sem küldjük */
    private val SOCIAL_PATHS = listOf(
        "/v1/social/", "/social/", "/players/", "/account/status", "/websocket",
        "/v1/groups", "/groups/", "/special-chat", "/sessions/invites/incoming",
        "/v1/party",
    )

    /** A hang és a közös játék a Központon nem érhető el */
    private val BLOCKED_PARTY_PATHS = listOf("/v1/party/voice/", "/v1/party/sessions/", "/v1/party/join-requests/")

    /** Elmehet-e a kérés a Központ barát- és parti-API-jához ([path] az `/api/plus` utáni rész) */
    @JvmStatic
    fun allowsSocialPath(path: String): Boolean =
        SOCIAL_PATHS.any { path == it.trimEnd('/') || path.startsWith(it) } && BLOCKED_PARTY_PATHS.none { path.startsWith(it) }

    /**
     * A Lunarya saját, nyilvános adatai (kiemelt szerverek, ismert hibás modok,
     * hírek) a GitHubról és a Központból jönnek, fiók és nyomkövetés nélkül,
     * ezért ezekhez nem kell az online funkciók bekapcsolása.
     */
    @JvmStatic
    fun allowsLunaryaData(): Boolean = true
}
