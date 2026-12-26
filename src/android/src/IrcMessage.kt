package tv.gongo.app

/** one line of Twitch's IRC: `@tags :prefix COMMAND params :last param` */
class IrcMessage(
	val command: String,
	val params: List<String>,
	val tags: Map<String, String>,
	val prefix: String
) {
	/** the tag's value, null when missing or empty */
	fun tag(name: String): String? = tags[name]?.takeIf(String::isNotEmpty)

	companion object {
		fun parse(line: String): IrcMessage? {
			var rest = line.trimEnd('\r', '\n')
			var tags = emptyMap<String, String>()
			var prefix = ""
			if (rest.startsWith('@')) {
				tags = rest.substring(1).substringBefore(' ').split(';').associate {
					it.substringBefore('=') to unescape(it.substringAfter('=', ""))
				}
				rest = rest.substringAfter(' ', "").trimStart()
			}
			if (rest.startsWith(':')) {
				prefix = rest.substring(1).substringBefore(' ')
				rest = rest.substringAfter(' ', "").trimStart()
			}
			// everything after " :" is a single parameter that may contain spaces
			val trailing = rest.indexOf(" :")
			val words = (if (trailing < 0) rest else rest.substring(0, trailing)).split(' ').filter(String::isNotEmpty)
			val command = words.firstOrNull() ?: return null
			val params = words.drop(1) + if (trailing < 0) emptyList() else listOf(rest.substring(trailing + 2))
			return IrcMessage(command, params, tags, prefix)
		}

		private fun unescape(value: String): String {
			if ('\\' !in value) return value
			return buildString {
				var i = 0
				while (i < value.length) {
					val char = value[i++]
					if (char != '\\' || i == value.length) {
						append(char)
						continue
					}
					append(
						when (val escaped = value[i++]) {
							's' -> ' '
							':' -> ';'
							'r' -> '\r'
							'n' -> '\n'
							else -> escaped
						}
					)
				}
			}
		}
	}
}
