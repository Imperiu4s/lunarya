package org.polyfrost.polyplus.client.gui.news

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.apache.logging.log4j.LogManager
import org.polyfrost.polyplus.client.PolyPlusClient
import org.polyfrost.polyplus.client.PolyPlusMainMenuConfig
import org.polyfrost.polyplus.client.utils.ClientPlatform
import org.polyfrost.polyplus.libs.ktor.client.request.get
import org.polyfrost.polyplus.libs.ktor.client.statement.bodyAsText
import org.polyfrost.polyplus.libs.ktor.http.isSuccess
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.net.URLEncoder

internal class NewsPost(
    val title: String,
    val summary: String,
    val link: String,
    val published: Long,
    val image: String?,
)

internal object NewsFeed {
    // Lunarya: a hírek a Lunarya Központból jönnek (ugyanazok, mint a lunarya.hu/hirek oldalon)
    const val BLOG_URL = "https://lunarya.hu/hirek"
    private const val FEED_URL = "https://kozpont.lunarya.hu/api/news?limit=30"
    private const val REFRESH_MS = 30 * 60 * 1000L
    private const val MAX_POSTS = 30

    private val LOGGER = LogManager.getLogger()

    var posts by mutableStateOf<List<NewsPost>>(emptyList())
        private set
    var loading by mutableStateOf(false)
        private set
    var loaded by mutableStateOf(false)
        private set
    var failed by mutableStateOf(false)
        private set
    private var seen by mutableStateOf(PolyPlusMainMenuConfig.lastSeenNewsMillis)

    private var fetchedAt = 0L
    private var job: Job? = null

    val enabled: Boolean
        get() = true

    val unread: Boolean
        get() = enabled && (posts.firstOrNull()?.published ?: 0L) > seen

    fun refresh(force: Boolean = false) {
        if (!enabled) return
        if (job?.isActive == true) return
        if (!force && loaded && !failed && System.currentTimeMillis() - fetchedAt < REFRESH_MS) return
        loading = true
        job = PolyPlusClient.SCOPE.launch(Dispatchers.IO) {
            val result = runCatching {
                val response = PolyPlusClient.HTTP.get(FEED_URL)
                check(response.status.isSuccess()) { "News feed returned ${response.status}" }
                parse(response.bodyAsText())
            }
            result.exceptionOrNull()?.let { LOGGER.warn("Failed to load news", it) }
            ClientPlatform.runOnMain {
                result.getOrNull()?.let {
                    posts = it
                    fetchedAt = System.currentTimeMillis()
                }
                failed = result.isFailure
                loading = false
                loaded = true
            }
        }
    }

    fun markSeen() {
        val newest = posts.firstOrNull()?.published ?: return
        if (newest <= seen) return
        seen = newest
        PolyPlusMainMenuConfig.lastSeenNewsMillis = newest
        PolyPlusMainMenuConfig.save()
    }

    fun open(post: NewsPost) = ClientPlatform.openUri(post.link)

    fun openBlog() = ClientPlatform.openUri(BLOG_URL)

    private fun parse(text: String): List<NewsPost> {
        val items = PolyPlusClient.JSON.parseToJsonElement(text).jsonObject["news"]?.jsonArray ?: return emptyList()
        return items
            .mapNotNull { element -> (element as? JsonObject)?.let(::post) }
            .sortedByDescending { it.published }
            .take(MAX_POSTS)
    }

    private fun post(item: JsonObject): NewsPost? {
        val id = item["id"]?.jsonPrimitive?.contentOrNull ?: return null
        val title = item["title"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val published = item["publishedAt"]?.jsonPrimitive?.longOrNull ?: 0L
        val summary = item["body"]?.jsonPrimitive?.contentOrNull.orEmpty()
            .replace(MARKDOWN) { it.groupValues[1] }.replace(SPACE, " ").trim().take(SUMMARY_LENGTH)
        val link = "$BLOG_URL/" + URLEncoder.encode(id, Charsets.UTF_8).replace("+", "%20")
        return NewsPost(title, summary, link, published, null)
    }

    private const val SUMMARY_LENGTH = 280
    private val MARKDOWN = Regex("[#*_>`~|]|!?\\[([^\\]]*)\\]\\([^)]*\\)")
    private val SPACE = Regex("\\s+")
}
