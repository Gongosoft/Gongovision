package tv.gongo.app

import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.Drawable
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.text.style.ScaleXSpan
import android.text.style.StrikethroughSpan
import android.text.style.StyleSpan
import android.text.style.TypefaceSpan
import android.text.style.URLSpan
import androidx.core.graphics.ColorUtils
import androidx.core.text.inSpans
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private const val MIN_CONTRAST = 4.5
private const val REPLY_LENGTH = 80

/** what Twitch gives people who never picked a colour */
private val DEFAULT_COLORS = listOf(
	0xFF0000, 0x0000FF, 0x008000, 0xB22222, 0xFF7F50, 0x9ACD32, 0xFF4500, 0x2E8B57,
	0xDAA520, 0xD2691E, 0x5F9EA0, 0x1E90FF, 0xFF69B4, 0x8A2BE2, 0x00FF7F
).map { it or (0xFF shl 24) }

/** marks what a message replies to, which can be tapped */
class ReplySpan

/** draws chat lines as text with images in it */
class ChatText(
	private val images: Images,
	replyIcon: Drawable?,
	private val emoteHeight: Int,
	private val badgeHeight: Int,
	private val replyHeight: Int
) {
	private val reply = Images.Image(aspect = 1f).apply { drawable = replyIcon?.mutate()?.apply { setTint(MUTED) } }
	private val readable = HashMap<Int, Int>()
	private val clock = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.systemDefault())

	fun line(line: ChatLine): CharSequence = SpannableStringBuilder().apply {
		if (line.notice != null) {
			inSpans(ForegroundColorSpan(MUTED), StyleSpan(Typeface.BOLD)) { append(line.notice) }
			if (line.parts.isEmpty()) return@apply
			append('\n')
		}
		if (line.reply != null) {
			val quote = line.reply.text.replace('\n', ' ')
			val short = if (quote.length > REPLY_LENGTH) quote.take(REPLY_LENGTH) + "..." else quote
			inSpans(ReplySpan(), ForegroundColorSpan(MUTED), RelativeSizeSpan(0.85f)) {
				image(listOf(reply), replyHeight, "")
				append(" ${line.reply.name}: $short\n")
			}
		}
		if (line.time > 0) {
			inSpans(TypefaceSpan("monospace"), StyleSpan(Typeface.BOLD), RelativeSizeSpan(0.95f), ScaleXSpan(0.95f)) {
				append(clock.format(Instant.ofEpochMilli(line.time)))
			}
			append(' ')
		}
		for (url in line.badges) {
			image(listOf(images.get(url)), badgeHeight, "")
			append(' ')
		}
		val color = readable(line.color ?: DEFAULT_COLORS[Math.floorMod(line.login.hashCode(), DEFAULT_COLORS.size)])
		inSpans(ForegroundColorSpan(color), StyleSpan(Typeface.BOLD)) { append(line.name) }
		append(if (line.action) " " else ": ")
		val body = length
		for (part in line.parts) add(part)
		if (line.action) setSpan(ForegroundColorSpan(color), body, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
		if (line.deleted) {
			setSpan(ForegroundColorSpan(MUTED), body, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
			setSpan(StrikethroughSpan(), body, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
		}
	}

	fun emote(emote: Emote, withName: Boolean = false): CharSequence = SpannableStringBuilder().apply {
		add(Part.EmoteStack(emote))
		if (withName) append(" ${emote.name}")
	}

	private fun SpannableStringBuilder.add(part: Part) {
		when (part) {
			is Part.Text -> append(part.text)
			is Part.Mention -> inSpans(StyleSpan(Typeface.BOLD)) { append(part.text) }
			is Part.Link -> inSpans(URLSpan(part.url), ForegroundColorSpan(ACCENT)) { append(part.text) }
			is Part.EmoteStack -> image(
				(listOf(part.emote) + part.overlays).map { images.get(it.url, it.aspect) },
				emoteHeight,
				part.emote.name
			)
		}
	}

	/** [name] is what screen readers say */
	private fun SpannableStringBuilder.image(stack: List<Images.Image>, height: Int, name: String) {
		inSpans(ImageSpan(stack, height)) { append(name.ifEmpty { "\uFFFC" }) }
	}

	/** dark colours are lightened until they can be read on the background */
	private fun readable(color: Int): Int = readable.getOrPut(color) {
		val hsl = FloatArray(3)
		ColorUtils.colorToHSL(color, hsl)
		var result = color
		while (ColorUtils.calculateContrast(result, BACKGROUND) < MIN_CONTRAST && hsl[2] < 1f) {
			hsl[2] = (hsl[2] + 0.02f).coerceAtMost(1f)
			result = ColorUtils.HSLToColor(hsl)
		}
		if (Color.alpha(result) == 0) Color.WHITE else result
	}
}
