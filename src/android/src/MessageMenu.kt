package tv.gongo.app

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Outline
import android.graphics.Typeface
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.ViewOutlineProvider
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.core.graphics.drawable.toDrawable
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

private const val HEADER = 96
private const val PICTURE = 60
private const val HISTORY = 200

/** who wrote a message, what else they said, and what to do with it; tapping another message picks that one instead */
class MessageMenu(
	private val activity: ComponentActivity,
	private val scope: CoroutineScope,
	private val chat: Chat,
	private val images: Images,
	text: ChatText,
	private var line: ChatLine,
	onLink: (String) -> Unit,
	onReply: (ChatLine) -> Unit
) {
	private val sheet = Sheet(activity, rowHeight = 60)
	private val adapter = LineAdapter(text, onLink, ::select, onReply = {
		sheet.close()
		onReply(it)
	})
	private val history = History(activity)

	init {
		sheet.add(createHeader())
		history.layoutManager = LinearLayoutManager(activity).apply { stackFromEnd = true }
		history.adapter = adapter
		history.itemAnimator = null
		history.clipToPadding = false
		history.setPadding(dp(8), dp(6), dp(8), dp(6))
		sheet.add(history)
		adapter.selected = line.id
	}

	/** [onClick] gets the message that's picked by then */
	fun add(label: Int, icon: Int, onClick: (ChatLine) -> Unit) {
		sheet.add(activity.getString(label), icon) { onClick(line) }
	}

	fun show() {
		val said = chat.lines.map { lines -> lines.filter { it.source != null && it.login == line.login } }
		val showing = scope.launch {
			launch { history.redrawFor(images) }
			history.show(said, adapter, line.id)
		}
		sheet.onClose = { showing.cancel() }
		sheet.show()
	}

	private fun select(other: ChatLine) {
		line = other
		adapter.selected = other.id
	}

	/** always the same height, so nothing moves once the profile has loaded */
	private fun createHeader(): View {
		val banner = ImageView(activity).apply {
			scaleType = ImageView.ScaleType.CENTER_CROP
			// or white text can't be read on a bright one
			foreground = 0x80000000.toInt().toDrawable()
		}
		val picture = ImageView(activity).apply {
			scaleType = ImageView.ScaleType.CENTER_CROP
			setBackgroundColor(SURFACE)
			clipToOutline = true
			outlineProvider = object : ViewOutlineProvider() {
				override fun getOutline(view: View, outline: Outline) = outline.setOval(0, 0, view.width, view.height)
			}
		}
		val name = headerLabel(size = 18f).apply {
			// names in other alphabets have a different one underneath
			text = if (line.name.equals(line.login, ignoreCase = true)) line.name else "${line.name} (${line.login})"
			setTypeface(typeface, Typeface.BOLD)
		}
		val created = headerLabel(size = 13f)
		val texts = LinearLayout(activity).apply {
			orientation = LinearLayout.VERTICAL
			addView(name)
			addView(created)
		}
		val row = LinearLayout(activity).apply {
			gravity = Gravity.CENTER_VERTICAL
			setPadding(dp(18), 0, dp(18), 0)
			addView(picture, LinearLayout.LayoutParams(dp(PICTURE), dp(PICTURE)).apply { marginEnd = dp(14) })
			addView(texts, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
		}
		scope.launch {
			val profile = Profiles.get(line.login) ?: return@launch
			profile.createdAt?.let {
				val date = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withZone(ZoneId.systemDefault()).format(it)
				created.text = activity.getString(R.string.account_created, date)
			}
			launch { picture.load(profile.picture) }
			launch { banner.load(profile.banner) }
		}
		return FrameLayout(activity).apply {
			setBackgroundColor(RAISED)
			addView(banner, FrameLayout.LayoutParams(MATCH_PARENT, dp(HEADER)))
			addView(row, FrameLayout.LayoutParams(MATCH_PARENT, dp(HEADER)))
			banner.alpha = 0f
			picture.alpha = 0f
		}
	}

	private suspend fun ImageView.load(url: String?) {
		setImageDrawable(images.load(url ?: return) ?: return)
		animate().alpha(1f)
	}

	private fun headerLabel(size: Float) = activity.label(size).apply {
		maxLines = 1
		ellipsize = TextUtils.TruncateAt.END
		setShadowLayer(4f, 0f, 0f, Color.BLACK)
	}

	private fun dp(value: Int) = activity.dp(value)

	/** as tall as what's in it, up to a limit */
	@SuppressLint("ViewConstructor")
	private class History(context: Context) : RecyclerView(context) {
		override fun onMeasure(widthSpec: Int, heightSpec: Int) {
			super.onMeasure(widthSpec, MeasureSpec.makeMeasureSpec(context.dp(HISTORY), MeasureSpec.AT_MOST))
		}
	}
}
