package tv.gongo.app

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject

object Http {
	const val FORM = "application/x-www-form-urlencoded"
	const val JSON = "application/json"

	class Response(val code: Int, val body: ByteArray) {
		val ok: Boolean get() = code in 200..299

		fun text(): String = body.decodeToString()

		/** null when the body isn't a JSON object */
		fun json(): JSONObject? = try {
			JSONObject(text())
		} catch (_: JSONException) {
			null
		}
	}

	/** null when the server couldn't be reached; [cache] allows a stored copy, for images */
	suspend fun request(
		url: String,
		method: String = "GET",
		headers: Map<String, String> = emptyMap(),
		body: String? = null,
		contentType: String = JSON,
		cache: Boolean = false
	): Response? = withContext(Dispatchers.IO) {
		try {
			val connection = URL(url).openConnection() as HttpURLConnection
			try {
				connection.requestMethod = method
				connection.connectTimeout = 10_000
				connection.readTimeout = 10_000
				connection.useCaches = cache
				for ((name, value) in headers) connection.setRequestProperty(name, value)
				if (body != null) {
					connection.doOutput = true
					connection.setRequestProperty("Content-Type", contentType)
					connection.outputStream.use { it.write(body.encodeToByteArray()) }
				}
				val code = connection.responseCode
				val stream = if (code < 400) connection.inputStream else connection.errorStream
				Response(code, stream?.use { it.readBytes() } ?: ByteArray(0))
			} finally {
				connection.disconnect()
			}
		} catch (_: IOException) {
			null
		}
	}

	fun form(vararg fields: Pair<String, String>): String =
		fields.joinToString("&") { (name, value) -> "$name=${URLEncoder.encode(value, "UTF-8")}" }
}
