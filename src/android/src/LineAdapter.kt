package tv.gongo.app

import android.annotation.SuppressLint
import android.graphics.Color
import android.text.Spanned
import android.text.style.URLSpan
import android.view.MotionEvent
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow

private const val HIGHLIGHT = 0xFF44222A.toInt()
private const val NOTICE = 0xFF2A2338.toInt()

/** updates at most this often, so a busy chat doesn't slow down */
const val FRAME_MS = 80L

class TextHolder(val view: TextView) : RecyclerView.ViewHolder(view)

/** chat messages; [onReply] is for tapping what one replies to. Holding one does the same as tapping it, which a link would otherwise be in the way of */
class LineAdapter(
	private val text: ChatText,
	private val onLink: (String) -> Unit,
	private val onTap: (ChatLine) -> Unit,
	private val onReply: (ChatLine) -> Unit = onTap
) : ListAdapter<ChatLine, TextHolder>(LineDiff) {
	/** id of the one that stands out, if any */
	var selected: String? = null
		set(value) {
			val changed = setOf(field, value)
			field = value
			currentList.forEachIndexed { index, line -> if (line.id in changed) notifyItemChanged(index, Unit) }
		}

	@SuppressLint("ClickableViewAccessibility")
	override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): TextHolder {
		val view = parent.context.chatLabel()
		view.layoutParams = RecyclerView.LayoutParams(MATCH_PARENT, WRAP_CONTENT)
		val holder = TextHolder(view)
		fun line() = currentList.getOrNull(holder.bindingAdapterPosition)
		// only remembers where, for finding the link that was tapped
		var x = 0f
		var y = 0f
		view.setOnTouchListener { _, event ->
			if (event.actionMasked == MotionEvent.ACTION_DOWN) {
				x = event.x
				y = event.y
			}
			false
		}
		view.setOnClickListener {
			val link = linkAt(view, x, y)
			when {
				link != null -> onLink(link)
				isReplyAt(view, y) -> line()?.let(onReply)
				else -> line()?.let(onTap)
			}
		}
		view.setOnLongClickListener {
			line()?.let(onTap)
			true
		}
		return holder
	}

	override fun onBindViewHolder(holder: TextHolder, position: Int) {
		val line = getItem(position)
		holder.view.text = text.line(line)
		holder.view.setBackgroundColor(
			when {
				line.id == selected -> RAISED
				line.highlighted -> HIGHLIGHT
				line.notice != null -> NOTICE
				else -> Color.TRANSPARENT
			}
		)
	}

	/** anywhere on its lines, as they're small */
	private fun isReplyAt(view: TextView, y: Float): Boolean {
		val spanned = view.text as? Spanned ?: return false
		val layout = view.layout ?: return false
		val start = layout.getLineStart(layout.getLineForVertical(y.toInt() - view.totalPaddingTop))
		return spanned.getSpans(start, start, ReplySpan::class.java).any { spanned.getSpanEnd(it) > start }
	}

	private fun linkAt(view: TextView, x: Float, y: Float): String? {
		val spanned = view.text as? Spanned ?: return null
		val layout = view.layout ?: return null
		val line = layout.getLineForVertical(y.toInt() - view.totalPaddingTop)
		// next to the text isn't on the link it ends with
		if (x - view.totalPaddingLeft > layout.getLineRight(line)) return null
		val offset = view.getOffsetForPosition(x, y)
		return spanned.getSpans(offset, offset, URLSpan::class.java).firstOrNull()?.url
	}

	private object LineDiff : DiffUtil.ItemCallback<ChatLine>() {
		override fun areItemsTheSame(old: ChatLine, new: ChatLine) = old.id == new.id
		override fun areContentsTheSame(old: ChatLine, new: ChatLine) = old == new
	}
}

/** keeps showing [lines], at first where [id] is and then at the newest unless scrolled away from it */
suspend fun RecyclerView.show(lines: Flow<List<ChatLine>>, adapter: LineAdapter, id: String) {
	var opened = false
	lines.collect { latest ->
		val follow = !canScrollVertically(1)
		adapter.submitList(latest) {
			if (!opened) {
				opened = true
				scrollToPosition(latest.indexOfFirst { it.id == id }.coerceAtLeast(0))
			} else if (follow && latest.isNotEmpty()) {
				scrollToPosition(latest.lastIndex)
			}
		}
		delay(FRAME_MS)
	}
}

suspend fun RecyclerView.redrawFor(images: Images) {
	images.loaded.collect {
		redraw()
		delay(FRAME_MS)
	}
}

/** binds what's on screen again, as images take up space once they've loaded */
fun RecyclerView.redraw(then: () -> Unit = {}) {
	post {
		val manager = layoutManager as LinearLayoutManager
		val first = manager.findFirstVisibleItemPosition()
		if (first == RecyclerView.NO_POSITION) return@post
		adapter?.notifyItemRangeChanged(first, manager.findLastVisibleItemPosition() - first + 1, Unit)
		then()
	}
}
