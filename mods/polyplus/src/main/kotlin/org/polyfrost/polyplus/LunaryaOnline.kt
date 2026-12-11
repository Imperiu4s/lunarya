package org.polyfrost.polyplus

/**
 * Lunarya: a PolyPlus online funkciói (barátok, parti, chat, kozmetikumok,
 * világmegosztás) a saját Lunarya+ szerverig kikapcsolva maradnak, és a
 * Polyfrost szolgáltatásait egyáltalán nem hívjuk.
 */
object LunaryaOnline {
    @JvmField
    val ENABLED: Boolean = System.getProperty("lunarya.plusOnline") == "true"

    /** A saját Lunarya+ szerver címe (a 3. fázisban kerül élesbe) */
    const val PLUS_URL: String = "https://plus.lunarya.hu"

    /**
     * A Lunarya saját, nyilvános adatai (kiemelt szerverek, ismert hibás modok,
     * hírek) a GitHubról és a Központból jönnek, fiók és nyomkövetés nélkül,
     * ezért ezekhez nem kell az online funkciók bekapcsolása.
     */
    @JvmStatic
    fun allowsLunaryaData(): Boolean = true
}
