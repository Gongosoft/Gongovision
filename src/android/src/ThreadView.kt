package tv.gongo.app

import android.annotation.SuppressLint
import android.graphics.Typeface
import android.view.Gravity
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.core.view.isVisible
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** a message with every reply to it, over the rest of chat */
@SuppressLint("ViewConstructor")
class ThreadView(
	activity: ComponentActivity,
	private val scope: CoroutineScope,
	private val chat: Chat,
	private val images: Images,
	text: ChatText,
	onLink: (String) -> Unit,
	onTap: (ChatLine) -> Unit
) : LinearLayout(activity) {
	private val adapter = LineAdapter(text, onLink, onTap)
	private val list = RecyclerView(context)
	private var showing: Job? = null

	private val _root = MutableStateFlow<String?>(null)

	/** id of the message the thread is about, null when closed */
	val root: StateFlow<String?> = _root.asStateFlow()

	init {
		orientation = VERTICAL
		setBackgroundColor(BACKGROUND)
		// or taps end up on the chat behind it
		isClickable = true
		isVisible = false

		val title = context.label(size = 15f, color = ACCENT)
		title.setText(R.string.thread)
		title.setTypeface(title.typeface, Typeface.BOLD)
		val header = LinearLayout(context).apply {
			gravity = Gravity.CENTER_VERTICAL
			setBackgroundColor(SURFACE)
			setPadding(context.dp(16), 0, context.dp(4), 0)
			addView(title, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
			addView(context.iconButton(R.drawable.close, R.string.close_thread) { close() }, context.dp(44), context.dp(44))
		}
		addView(header, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))

		list.layoutManager = LinearLayoutManager(context)
		list.adapter = adapter
		list.itemAnimator = null
		list.clipToPadding = false
		list.setPadding(0, context.dp(4), 0, context.dp(6))
		addView(list, LayoutParams(LayoutParams.MATCH_PARENT, 0, 1f))
	}

	/** shows the thread that [line] is a reply in */
	fun open(line: ChatLine) {
		val root = line.reply?.thread ?: return
		showing?.cancel()
		adapter.submitList(null)
		adapter.selected = line.id
		_root.value = root
		isVisible = true
		showing = scope.launch {
			launch { list.redrawFor(images) }
			list.show(chat.thread(root), adapter, line.id)
		}
	}

	fun close() {
		showing?.cancel()
		_root.value = null
		isVisible = false
	}
}
