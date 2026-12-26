package tv.gongo.app

/** what chat apps add to repeat a message, see [Chat.send] */
const val INVISIBLE = "\u034F"

/** the one others still use */
private const val OLD_INVISIBLE = "\uDB40\uDC00"

/** describes the tags of a ROOMSTATE */
fun chatLimits(tags: Map<String, String>): List<String> {
	fun number(tag: String) = tags[tag]?.toIntOrNull()
	val followers = number("followers-only") ?: -1
	val slow = number("slow") ?: 0
	return listOfNotNull(
		"Subscribers only".takeIf { tags["subs-only"] == "1" },
		"Emotes only".takeIf { tags["emote-only"] == "1" },
		"Followers only".takeIf { followers == 0 },
		"Followers of $followers min only".takeIf { followers > 0 },
		"Unique messages".takeIf { tags["r9k"] == "1" },
		"Slow, ${slow}s".takeIf { slow > 0 }
	)
}

sealed interface Part {
	data class Text(val text: String) : Part
	data class Link(val text: String, val url: String) : Part
	data class Mention(val text: String) : Part
	data class EmoteStack(val emote: Emote, val overlays: List<Emote> = emptyList()) : Part
}

data class Reply(
	val name: String,
	val text: String,
	/** id of the message it answers */
	val parent: String,
	/** id of the message that started it all */
	val thread: String
)

data class ChatLine(
	val id: String,
	val time: Long,
	/** kept to parse again once emotes have loaded or the user logs in; null for the app's own notices */
	val source: IrcMessage?,
	/** "X subscribed" and such, shown above the message if there is one */
	val notice: String? = null,
	val login: String = "",
	val name: String = "",
	/** 0xAARRGGBB, null when the user never picked one */
	val color: Int? = null,
	/** image URLs */
	val badges: List<String> = emptyList(),
	val parts: List<Part> = emptyList(),
	val text: String = "",
	val action: Boolean = false,
	val reply: Reply? = null,
	/** mentions or replies to the logged in user */
	val highlighted: Boolean = false,
	val deleted: Boolean = false
)

/** turns IRC messages into what chat shows */
class ChatParser(
	private val emotes: Map<String, Emote>,
	/** badge name and version to image URL */
	private val badge: (String, String) -> String?,
	/** login of the logged in user, lowercase */
	private val me: String?
) {
	/** null when there's nothing to show */
	fun parse(message: IrcMessage): ChatLine? = when (message.command) {
		"PRIVMSG" -> chatLine(message)
		"USERNOTICE" -> userNotice(message)
		else -> null
	}

	private fun userNotice(message: IrcMessage): ChatLine? {
		// a batch of gifts has its own notice, which these would repeat for every recipient
		if (message.tag("msg-id") == "subgift" && message.tag("msg-param-community-gift-id") != null) return null
		val fallback = if (message.tag("msg-id") == "announcement") "Announcement" else null
		return chatLine(message).copy(notice = message.tag("system-msg") ?: fallback)
	}

	private fun chatLine(message: IrcMessage): ChatLine {
		var text = message.params.getOrElse(1) { "" }
		val action = text.startsWith(ACTION)
		if (action) text = text.removePrefix(ACTION).removeSuffix("\u0001")
		// always at the end, so emote positions stay right
		text = text.removeSuffix(INVISIBLE).removeSuffix(OLD_INVISIBLE).trimEnd()

		val login = message.tag("login") ?: message.prefix.substringBefore('!')
		val reply = message.tag("reply-parent-msg-id")?.let {
			Reply(
				name = message.tag("reply-parent-display-name").orEmpty(),
				text = message.tag("reply-parent-msg-body").orEmpty(),
				parent = it,
				thread = message.tag("reply-thread-parent-msg-id") ?: it
			)
		}
		val parts = parts(text, message.tag("emotes").orEmpty())
		val repliesToMe = me != null && message.tag("reply-parent-user-login") == me
		return ChatLine(
			id = message.tag("id") ?: "${message.tag("tmi-sent-ts")}-$login",
			time = message.tag("tmi-sent-ts")?.toLongOrNull() ?: 0,
			source = message,
			login = login,
			name = message.tag("display-name") ?: login,
			color = message.tag("color")?.removePrefix("#")?.toIntOrNull(16)?.or(0xFF shl 24),
			badges = message.tag("badges").orEmpty().split(',').mapNotNull {
				badge(it.substringBefore('/'), it.substringAfter('/', ""))
			},
			// Twitch puts the name being replied to in front, which the reply line already shows
			parts = if (reply != null && parts.firstOrNull() is Part.Mention) trimStart(parts.drop(1)) else parts,
			text = text,
			action = action,
			reply = reply,
			highlighted = login != me && (repliesToMe || mentionsMe(text)),
			deleted = message.tag("rm-deleted") == "1"
		)
	}

	private fun mentionsMe(text: String): Boolean =
		me != null && text.split(' ').any { it.trim { char -> !char.isLetterOrDigit() && char != '_' }.equals(me, true) }

	private fun trimStart(parts: List<Part>): List<Part> {
		val first = parts.firstOrNull() as? Part.Text ?: return parts
		val trimmed = first.text.trimStart()
		return if (trimmed.isEmpty()) parts.drop(1) else listOf(Part.Text(trimmed)) + parts.drop(1)
	}

	private fun parts(text: String, emoteTag: String): List<Part> {
		val builder = PartsBuilder()
		var position = 0
		for ((range, emote) in twitchEmotes(text, emoteTag)) {
			if (range.first < position) continue
			addWords(builder, text.substring(position, range.first))
			builder.add(emote)
			position = range.last + 1
		}
		addWords(builder, text.substring(position))
		return builder.build()
	}

	/** the tag looks like `id:0-4,12-16/id:6-10`, counting code points rather than UTF-16 units */
	private fun twitchEmotes(text: String, tag: String): List<Pair<IntRange, Emote>> {
		val length = text.codePointCount(0, text.length)
		return tag.split('/').filter(String::isNotEmpty).flatMap { entry ->
			val id = entry.substringBefore(':')
			entry.substringAfter(':', "").split(',').mapNotNull { range ->
				val start = range.substringBefore('-').toIntOrNull() ?: return@mapNotNull null
				val end = range.substringAfter('-').toIntOrNull() ?: return@mapNotNull null
				if (start > end || end >= length) return@mapNotNull null
				val from = text.offsetByCodePoints(0, start)
				val to = text.offsetByCodePoints(from, end - start + 1)
				(from until to) to twitchEmote(id, text.substring(from, to))
			}
		}.sortedBy { it.first.first }
	}

	private fun addWords(builder: PartsBuilder, text: String) {
		for ((index, word) in text.split(' ').withIndex()) {
			if (index > 0) builder.add(" ")
			if (word.isEmpty()) continue
			val emote = emotes[word]
			val mention = MENTION.matchEntire(word)
			when {
				emote != null -> builder.add(emote)
				mention != null -> {
					builder.add(Part.Mention(mention.groupValues[1]))
					builder.add(mention.groupValues[2])
				}
				LINK.matches(word) -> {
					val url = if (word.startsWith("http://") || word.startsWith("https://")) word else "https://$word"
					builder.add(Part.Link(word, url))
				}
				else -> builder.add(word)
			}
		}
	}

	private class PartsBuilder {
		private val parts = mutableListOf<Part>()
		private val pending = StringBuilder()
		private val modifiers = mutableListOf<String>()

		fun add(text: String) {
			pending.append(text)
		}

		fun add(part: Part) {
			flush()
			parts += part
		}

		fun add(emote: Emote) {
			if (emote.modifier) {
				modifiers += emote.name
				return
			}
			val last = parts.lastOrNull()
			if (emote.overlay && last is Part.EmoteStack && pending.isBlank()) {
				parts[parts.lastIndex] = last.copy(overlays = last.overlays + emote)
			} else {
				add(Part.EmoteStack(emote))
			}
		}

		fun build(): List<Part> {
			// with no emote to change they're just words
			if (modifiers.isNotEmpty() && parts.none { it is Part.EmoteStack }) {
				if (pending.isNotBlank()) pending.append(' ')
				pending.append(modifiers.joinToString(" "))
			}
			flush()
			return parts
		}

		private fun flush() {
			if (pending.isNotEmpty()) parts += Part.Text(pending.toString())
			pending.clear()
		}
	}

	private companion object {
		const val ACTION = "\u0001ACTION "
		val MENTION = Regex("""(@\w{1,25})(\W*)""")

		/** without a scheme only common endings count, or a missing space after a full stop would make a link */
		val LINK = Regex(
			"""https?://\S+|(?:[a-z0-9-]+\.)+(?:com|net|org|tv|gg|io|be|co|uk|dev|me|app|xyz|ly|de|fm|it|to)(?:[/?#]\S*)?""",
			RegexOption.IGNORE_CASE
		)
	}
}
