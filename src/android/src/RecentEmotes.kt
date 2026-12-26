package tv.gongo.app

import android.content.Context
import androidx.core.content.edit

private const val KEY = "recent"
private const val MAX = 24

/** names of the emotes last sent, newest first */
class RecentEmotes(context: Context) {
	private val prefs = context.getSharedPreferences("emotes", Context.MODE_PRIVATE)

	// emote names can't have spaces
	val names: List<String>
		get() = prefs.getString(KEY, null).orEmpty().split(' ').filter(String::isNotEmpty)

	fun add(used: List<String>) {
		if (used.isEmpty()) return
		prefs.edit { putString(KEY, (used + names).distinct().take(MAX).joinToString(" ")) }
	}
}
