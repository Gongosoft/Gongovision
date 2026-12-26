package tv.gongo.app

import java.time.DateTimeException
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.util.Locale
import org.json.JSONException

data class StreamStatus(
	val online: Boolean,
	val viewers: Int,
	val startedAt: Instant?
) {
	/** like "2:05:09", null when the start isn't known */
	fun uptime(now: Instant = Instant.now()): String? {
		val seconds = Duration.between(startedAt ?: return null, now).seconds.coerceAtLeast(0)
		return "%d:%02d:%02d".format(Locale.ROOT, seconds / 3600, seconds / 60 % 60, seconds % 60)
	}
}

object Owncast {
	private const val HOST = "https://live.gongo.tv"
	const val STREAM = "$HOST/hls/stream.m3u8"
	const val THUMBNAIL = "$HOST/thumbnail.jpg"

	/** null when Owncast could not be reached */
	suspend fun status(): StreamStatus? {
		val json = get("/api/status")?.json() ?: return null
		return try {
			StreamStatus(
				online = json.getBoolean("online"),
				viewers = json.optInt("viewerCount"),
				startedAt = parseTime(json.optString("lastConnectTime"))
			)
		} catch (_: JSONException) {
			null
		}
	}

	/** counts this device as a viewer, like the web player does */
	suspend fun ping() {
		get("/api/ping")
	}

	private fun parseTime(time: String): Instant? = try {
		OffsetDateTime.parse(time).toInstant()
	} catch (_: DateTimeException) {
		null
	}

	private suspend fun get(path: String): Http.Response? = Http.request(HOST + path)?.takeIf { it.ok }
}
