package tv.gongo.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

data class Emote(
	val name: String,
	val url: String,
	/** width / height, a guess until the image has loaded */
	val aspect: Float = 1f,
	/** drawn on top of the emote before it */
	val overlay: Boolean = false,
	/** changes how a neighbouring emote looks on desktop, hidden here */
	val modifier: Boolean = false
)

fun twitchEmote(id: String, name: String) =
	Emote(name, "https://static-cdn.jtvnw.net/emoticons/v2/$id/default/dark/3.0")

/** the 7TV, BetterTTV and FrankerFaceZ emotes usable in a channel */
object ThirdPartyEmotes {
	/** BetterTTV doesn't say which of its emotes are overlays */
	private val BTTV_OVERLAYS =
		setOf("SoSnowy", "IceCold", "SantaHat", "TopHat", "ReinDeer", "CandyCane", "cvMask", "cvHazmat")

	class Loaded(
		/** channel emotes first, so the first of a name wins */
		val emotes: List<Emote>,
		/** false when a service failed and it's worth trying again */
		val complete: Boolean
	)

	suspend fun load(channelId: String): Loaded = coroutineScope {
		val sources = listOf(
			async { fetch("https://7tv.io/v3/users/twitch/$channelId") { sevenTv(it.optJSONObject("emote_set")) } },
			async { fetch("https://api.betterttv.net/3/cached/users/twitch/$channelId") { bttvChannel(it) } },
			async { fetch("https://api.frankerfacez.com/v1/room/id/$channelId") { ffz(it) } },
			async { fetch("https://7tv.io/v3/emote-sets/global") { sevenTv(it) } },
			async { fetch("https://api.betterttv.net/3/cached/emotes/global", wrap = true) { bttv(it.optJSONArray("list")) } },
			async { fetch("https://api.frankerfacez.com/v1/set/global") { ffz(it) } }
		).awaitAll()
		Loaded(sources.filterNotNull().flatten().distinctBy(Emote::name), sources.none { it == null })
	}

	/** null when the service failed, empty when the channel isn't on it */
	private suspend fun fetch(url: String, wrap: Boolean = false, parse: (JSONObject) -> List<Emote>): List<Emote>? {
		val response = Http.request(url) ?: return null
		if (response.code == 404) return emptyList()
		if (!response.ok) return null
		return withContext(Dispatchers.Default) {
			try {
				val text = response.text()
				parse(JSONObject(if (wrap) """{"list":$text}""" else text))
			} catch (_: JSONException) {
				null
			}
		}
	}

	private fun sevenTv(set: JSONObject?): List<Emote> = set?.optJSONArray("emotes").objects().map { emote ->
		val data = emote.getJSONObject("data")
		val host = data.getJSONObject("host")
		val file = host.optJSONArray("files").objects().firstOrNull()
		Emote(
			name = emote.getString("name"),
			url = "https:${host.getString("url")}/3x.webp",
			aspect = aspect(file),
			overlay = emote.optInt("flags") and 1 != 0 || data.optInt("flags") and 256 != 0
		)
	}

	private fun bttvChannel(user: JSONObject): List<Emote> =
		bttv(user.optJSONArray("channelEmotes")) + bttv(user.optJSONArray("sharedEmotes"))

	private fun bttv(emotes: JSONArray?): List<Emote> = emotes.objects().map {
		val name = it.getString("code")
		Emote(
			name = name,
			url = "https://cdn.betterttv.net/emote/${it.getString("id")}/3x.webp",
			overlay = name in BTTV_OVERLAYS,
			modifier = it.optBoolean("modifier")
		)
	}

	private fun ffz(response: JSONObject): List<Emote> {
		val sets = response.getJSONObject("sets")
		// the global response also has sets only some users get
		val ids = response.optJSONArray("default_sets")?.let { ids -> List(ids.length()) { ids.get(it).toString() } }
			?: sets.keys().asSequence().toList()
		return ids.mapNotNull(sets::optJSONObject).flatMap { it.optJSONArray("emoticons").objects() }.map {
			val urls = it.optJSONObject("animated") ?: it.getJSONObject("urls")
			val url = urls.getString(listOf("4", "2", "1").first { size -> urls.has(size) && !urls.isNull(size) })
			Emote(
				name = it.getString("name"),
				url = if (url.startsWith("//")) "https:$url" else url,
				aspect = aspect(it),
				modifier = it.optBoolean("modifier")
			)
		}
	}

	private fun aspect(image: JSONObject?): Float {
		val width = image?.optInt("width") ?: 0
		val height = image?.optInt("height") ?: 0
		return if (width > 0 && height > 0) width.toFloat() / height else 1f
	}
}

fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else List(length(), ::getJSONObject)
