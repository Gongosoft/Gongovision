package tv.gongo.app

import android.content.Context
import androidx.core.content.edit
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject

/** https://dev.twitch.tv/console/apps */
private const val CLIENT_ID = "y56ufpr7qpxazk1bv1nokedpzsrd8q"
private const val SCOPES = "user:write:chat user:read:emotes"
private const val AUTH = "https://id.twitch.tv/oauth2"
private const val API = "https://api.twitch.tv/helix"
private const val VALIDATE_MS = 60 * 60_000L

/** the logged in Twitch account, and what chat needs one for */
class Twitch(context: Context) {
	data class Account(val id: String, val login: String)

	/** the user approves this at [url], [code] is for checking it's the same one */
	class DeviceLogin(val url: String, val code: String, val deviceCode: String, val intervalMs: Long, val expiresMs: Long)

	private val prefs = context.getSharedPreferences("twitch", Context.MODE_PRIVATE)
	private val refreshing = Mutex()

	private val _account = MutableStateFlow(
		prefs.getString("id", null)?.let { Account(it, prefs.getString("login", null).orEmpty()) }
	)
	val account: StateFlow<Account?> = _account.asStateFlow()

	/** null when Twitch can't be reached */
	suspend fun startLogin(): DeviceLogin? {
		val body = Http.form("client_id" to CLIENT_ID, "scopes" to SCOPES)
		val json = Http.request("$AUTH/device", "POST", body = body, contentType = Http.FORM)
			?.takeIf { it.ok }?.json() ?: return null
		return DeviceLogin(
			url = json.getString("verification_uri"),
			code = json.getString("user_code"),
			deviceCode = json.getString("device_code"),
			intervalMs = json.optLong("interval", 5) * 1000,
			expiresMs = json.optLong("expires_in", 1800) * 1000
		)
	}

	/** waits for the user to approve it, false if they didn't */
	suspend fun finishLogin(login: DeviceLogin): Boolean {
		val body = Http.form(
			"client_id" to CLIENT_ID,
			"scopes" to SCOPES,
			"device_code" to login.deviceCode,
			"grant_type" to "urn:ietf:params:oauth:grant-type:device_code"
		)
		repeat((login.expiresMs / login.intervalMs).toInt()) {
			delay(login.intervalMs)
			// offline for a moment, such as while switching apps
			val response = Http.request("$AUTH/token", "POST", body = body, contentType = Http.FORM) ?: return@repeat
			val json = response.json()
			if (response.ok && json != null) {
				saveTokens(json)
				return validate()
			}
			// Twitch being down or busy doesn't mean it was refused
			if (response.code == 400 && json?.optString("message") != "authorization_pending") return false
		}
		return false
	}

	suspend fun logOut() {
		// not while getting a new token, which would log in again
		val token = refreshing.withLock { prefs.getString("access", null).also { forget() } }
		if (token != null) {
			val body = Http.form("client_id" to CLIENT_ID, "token" to token)
			Http.request("$AUTH/revoke", "POST", body = body, contentType = Http.FORM)
		}
	}

	/** Twitch requires checking logins when starting and every hour */
	suspend fun keepValid() {
		while (true) {
			if (prefs.contains("access")) validate()
			delay(VALIDATE_MS)
		}
	}

	/** null when sent, otherwise why it wasn't */
	suspend fun send(text: String, replyTo: String?): String? {
		val sender = account.value ?: return "Log in first"
		val body = JSONObject()
			.put("broadcaster_id", CHANNEL.id)
			.put("sender_id", sender.id)
			.put("message", text)
		if (replyTo != null) body.put("reply_parent_message_id", replyTo)
		val response = api("/chat/messages", "POST", body.toString()) ?: return "Can't reach Twitch"
		val json = response.json()
		if (!response.ok) return json?.optString("message")?.ifEmpty { null } ?: "Twitch error ${response.code}"
		val result = json?.optJSONArray("data").objects().firstOrNull()
		if (result?.optBoolean("is_sent") == true) return null
		return result?.optJSONObject("drop_reason")?.optString("message")?.ifEmpty { null } ?: "Twitch dropped the message"
	}

	/** the Twitch emotes the account can use in the channel, null when they couldn't be loaded */
	suspend fun emotes(): List<Emote>? {
		val user = account.value ?: return null
		val emotes = mutableListOf<Emote>()
		var cursor = ""
		do {
			val after = if (cursor.isEmpty()) "" else "&after=$cursor"
			val path = "/chat/emotes/user?user_id=${user.id}&broadcaster_id=${CHANNEL.id}$after"
			val json = api(path)?.takeIf { it.ok }?.json() ?: return null
			json.optJSONArray("data").objects().mapTo(emotes) { twitchEmote(it.getString("id"), it.getString("name")) }
			cursor = json.optJSONObject("pagination")?.optString("cursor").orEmpty()
		} while (cursor.isNotEmpty())
		return emotes
	}

	private suspend fun api(path: String, method: String = "GET", body: String? = null): Http.Response? =
		authorized { token ->
			val headers = mapOf("Authorization" to "Bearer $token", "Client-Id" to CLIENT_ID)
			Http.request(API + path, method, headers, body)
		}

	private suspend fun validate(): Boolean {
		val response = authorized { Http.request("$AUTH/validate", headers = mapOf("Authorization" to "OAuth $it")) }
		val json = response?.takeIf { it.ok }?.json() ?: return false
		// logged out in the meantime
		if (!prefs.contains("access")) return false
		val account = Account(json.getString("user_id"), json.getString("login"))
		prefs.edit {
			putString("id", account.id)
			putString("login", account.login)
		}
		_account.value = account
		return true
	}

	/** runs [request], once more with a new token if Twitch no longer accepts the old one */
	private suspend fun authorized(request: suspend (String) -> Http.Response?): Http.Response? {
		val token = prefs.getString("access", null) ?: return null
		val response = request(token)
		if (response?.code != 401) return response
		return request(refresh(token) ?: return response)
	}

	private suspend fun refresh(expired: String): String? = refreshing.withLock {
		val current = prefs.getString("access", null)
		// another request already did
		if (current != expired) return current
		val body = Http.form(
			"client_id" to CLIENT_ID,
			"grant_type" to "refresh_token",
			"refresh_token" to prefs.getString("refresh", null).orEmpty()
		)
		val response = Http.request("$AUTH/token", "POST", body = body, contentType = Http.FORM) ?: return null
		val json = response.json()
		if (response.ok && json != null) {
			saveTokens(json)
			return json.getString("access_token")
		}
		// Twitch being down or busy isn't a reason to log out
		if (response.code == 400 || response.code == 401) forget()
		return null
	}

	private fun saveTokens(json: JSONObject) {
		prefs.edit {
			putString("access", json.getString("access_token"))
			putString("refresh", json.optString("refresh_token"))
		}
	}

	private fun forget() {
		prefs.edit { clear() }
		_account.value = null
	}
}
