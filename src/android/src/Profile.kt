package tv.gongo.app

import java.time.Instant
import java.time.format.DateTimeParseException
import org.json.JSONArray
import org.json.JSONException

/** who someone is on Twitch; the images are URLs, null without one */
data class Profile(val picture: String?, val banner: String?, val createdAt: Instant?)

/** from IVR, as Twitch's own API doesn't have banners and needs a login */
object Profiles {
	private const val USERS = "https://api.ivr.fi/v2/twitch/user"

	private val loaded = HashMap<String, Profile>()

	/** null when it couldn't be loaded; only used from the main thread */
	suspend fun get(login: String): Profile? {
		loaded[login]?.let { return it }
		val response = Http.request("$USERS?${Http.form("login" to login)}")?.takeIf { it.ok } ?: return null
		return parse(response.text())?.also { loaded[login] = it }
	}

	fun parse(json: String): Profile? = try {
		JSONArray(json).optJSONObject(0)?.let { user ->
			fun text(name: String) = if (user.isNull(name)) null else user.optString(name).ifEmpty { null }
			Profile(text("logo"), text("banner"), text("createdAt")?.let(Instant::parse))
		}
	} catch (_: JSONException) {
		null
	} catch (_: DateTimeParseException) {
		null
	}
}
