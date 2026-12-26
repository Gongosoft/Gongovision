package tv.gongo.app

import android.content.res.AssetManager
import android.os.SystemClock
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject

enum class Channel(val login: String, val id: String) {
	STREAM("fakesphynx", "1012097798"),
	TEST("bergbok", "162005080")
}

/** the chat that's shown and written in; STREAM for anything other people get */
val CHANNEL = Channel.STREAM

private const val HISTORY = "https://recent-messages.robotty.de/api/v2/recent-messages"
private const val HISTORY_LINES = 200
private const val MAX_LINES = 500
private const val MIN_RETRY_MS = 1000L
private const val MAX_RETRY_MS = 30_000L
private const val EMOTES_MAX_AGE_MS = 30 * 60_000L

/** what's in chat; only used from the main thread */
class Chat(private val twitch: Twitch, private val assets: AssetManager) {
	private val _lines = MutableStateFlow<List<ChatLine>>(emptyList())
	val lines: StateFlow<List<ChatLine>> = _lines.asStateFlow()

	private val _connected = MutableStateFlow(false)
	val connected: StateFlow<Boolean> = _connected.asStateFlow()

	private val roomState = MutableStateFlow<Map<String, String>>(emptyMap())

	/** who can chat and how, such as "Subscribers only", empty when there are no limits */
	val limits: Flow<List<String>> = roomState.map(::chatLimits).distinctUntilChanged()

	/** everything that can be typed, best matches for this channel first */
	val emotes: List<Emote> get() = thirdParty + own

	private var thirdParty = emptyList<Emote>()
	private var own = emptyList<Emote>()
	private var emotesLoadedAt: Long? = null
	private var badges: Badges? = null
	private var parser = ChatParser(emptyMap(), { _, _ -> null }, null)
	private var notices = 0
	private var lastSent = ""

	/** stays connected until cancelled; can be run again to catch up on what was missed */
	suspend fun run(): Unit = coroutineScope {
		if (badges == null) badges = withContext(Dispatchers.IO) { Badges.load(assets) }
		launch { loadEmotes() }
		launch { twitch.keepValid() }
		launch {
			twitch.account.collect {
				updateParser()
				// Twitch being down shouldn't take away emotes that already loaded
				own = if (it == null) emptyList() else twitch.emotes() ?: own
			}
		}
		try {
			stayConnected()
		} finally {
			_connected.value = false
		}
	}

	private suspend fun CoroutineScope.stayConnected() {
		var retry = MIN_RETRY_MS
		while (true) {
			try {
				chatMessages(CHANNEL.login).collect { message ->
					// the first has every setting, later ones only what changed
					if (message.command == "ROOMSTATE") roomState.value += message.tags
					if (message.command == "ROOMSTATE" && !_connected.value) {
						_connected.value = true
						retry = MIN_RETRY_MS
						launch { loadHistory() }
					}
					receive(listOf(message))
				}
			} catch (_: IOException) {
				// lost it, or never got through
			}
			_connected.value = false
			delay(retry)
			retry = (retry * 2).coerceAtMost(MAX_RETRY_MS)
		}
	}

	/** false when it couldn't be sent, which chat then says */
	suspend fun send(text: String, replyTo: String?): Boolean {
		// Twitch refuses the same message twice in a row, an invisible character makes it different
		val message = if (text == lastSent) "$text $INVISIBLE" else text
		val problem = twitch.send(message, replyTo)
		if (problem != null) {
			addNotice(problem)
			return false
		}
		lastSent = message
		return true
	}

	fun addNotice(text: String) {
		val line = ChatLine("notice-${notices++}", System.currentTimeMillis(), source = null, notice = text)
		_lines.value = (_lines.value + line).takeLast(MAX_LINES)
	}

	/** a message and every reply to it, which stay when they're too old for chat */
	fun thread(root: String): Flow<List<ChatLine>> {
		val known = HashMap<String, ChatLine>()
		return _lines.map { lines ->
			for (line in lines) {
				if (line.id == root || line.reply?.thread == root) known[line.id] = line
			}
			if (root !in known) known.values.firstNotNullOfOrNull { original(it, root) }?.let { known[root] = it }
			// what everything replies to is at the top already
			known.values.sortedBy { it.time }.map { if (it.reply?.parent == root) it.copy(reply = null) else it }
		}.distinctUntilChanged()
	}

	/** a message from before chat was opened, out of the copy that comes with a reply to it */
	private fun original(answer: ChatLine, id: String): ChatLine? {
		val reply = answer.reply?.takeIf { it.parent == id } ?: return null
		val login = answer.source?.tag("reply-parent-user-login") ?: return null
		val tags = mapOf("id" to id, "login" to login, "display-name" to reply.name)
		return parser.parse(IrcMessage("PRIVMSG", listOf("", reply.text), tags, login))
	}

	private suspend fun loadEmotes() {
		val now = SystemClock.elapsedRealtime()
		if (emotesLoadedAt?.let { now - it < EMOTES_MAX_AGE_MS } == true) return
		val loaded = ThirdPartyEmotes.load(CHANNEL.id)
		if (loaded.complete) emotesLoadedAt = now
		// a service being down shouldn't take away emotes that already loaded
		thirdParty = if (loaded.complete) loaded.emotes else (loaded.emotes + thirdParty).distinctBy(Emote::name)
		updateParser()
	}

	private suspend fun loadHistory() {
		val json = Http.request("$HISTORY/${CHANNEL.login}?limit=$HISTORY_LINES")?.takeIf { it.ok }?.json() ?: return
		val messages = withContext(Dispatchers.Default) {
			val raw = json.optJSONArray("messages")
			List(raw?.length() ?: 0) { raw?.optString(it).orEmpty() }.mapNotNull(IrcMessage::parse)
		}
		receive(messages)
	}

	private fun updateParser() {
		val badges = badges
		parser = ChatParser(
			emotes = thirdParty.associateBy(Emote::name),
			badge = { id, version -> badges?.url(id, version) },
			me = twitch.account.value?.login
		)
		_lines.value = _lines.value.map { line ->
			line.source?.let(parser::parse)?.copy(deleted = line.deleted) ?: line
		}
	}

	fun receive(messages: List<IrcMessage>) {
		var lines = _lines.value
		val known = lines.mapTo(HashSet()) { it.id }
		val added = messages.mapNotNull(parser::parse).filter { known.add(it.id) }
		if (added.isNotEmpty()) {
			val inOrder = added.first().time >= (lines.lastOrNull()?.time ?: 0)
			lines = lines + added
			if (!inOrder) lines = lines.sortedBy { it.time }
			lines = lines.takeLast(MAX_LINES)
		}
		for (message in messages) lines = applyModeration(lines, message)
		_lines.value = lines
	}

	private fun applyModeration(lines: List<ChatLine>, message: IrcMessage): List<ChatLine> = when (message.command) {
		"CLEARMSG" -> lines.delete { it.id == message.tag("target-msg-id") }
		"CLEARCHAT" -> {
			// history brings these back, and shouldn't remove what was said since
			val until = message.tag("tmi-sent-ts")?.toLongOrNull() ?: Long.MAX_VALUE
			// no user means all of chat was cleared
			val login = message.params.getOrNull(1)
			lines.delete { it.source != null && it.time <= until && (login == null || it.login == login) }
		}
		else -> lines
	}

	private fun List<ChatLine>.delete(which: (ChatLine) -> Boolean): List<ChatLine> =
		map { if (!it.deleted && which(it)) it.copy(deleted = true) else it }
}

/** the website's list: Twitch only gives it to apps that are logged in */
class Badges private constructor(private val list: JSONObject) {
	fun url(id: String, version: String): String? {
		if (id in HIDDEN) return null
		return list.optJSONObject(id)?.optJSONObject(version)?.optString("url")?.ifEmpty { null }
	}

	companion object {
		/** supporting the channel on Twitch isn't something to draw attention to */
		private val HIDDEN = setOf("subscriber", "founder")

		fun load(assets: AssetManager): Badges = try {
			Badges(JSONObject(assets.open("badges.json").use { it.readBytes().decodeToString() }))
		} catch (_: IOException) {
			Badges(JSONObject())
		} catch (_: JSONException) {
			Badges(JSONObject())
		}
	}
}
