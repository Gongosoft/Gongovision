package tv.gongo.app

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.text.InputFilter
import android.text.InputType
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.ImageButton
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.core.net.toUri
import androidx.core.view.isNotEmpty
import androidx.core.view.isVisible
import androidx.core.widget.doAfterTextChanged
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

private const val MESSAGE_LENGTH = 500
private const val MAX_SUGGESTIONS = 20
private const val COPIED_MS = 5000L

/** the messages, with a box to write one below */
@SuppressLint("ViewConstructor")
class ChatView(
	private val activity: ComponentActivity,
	private val scope: CoroutineScope,
	private val chat: Chat,
	private val twitch: Twitch,
	private val images: Images
) : LinearLayout(activity) {
	private val text = ChatText(
		images,
		context.getDrawable(R.drawable.reply),
		emoteHeight = dp(28),
		badgeHeight = dp(18),
		replyHeight = dp(16)
	)

	private val recent = RecentEmotes(context)

	private val adapter = LineAdapter(text, ::openLink, ::showMenu, onReply = ::openThread)
	private val layout = LinearLayoutManager(context).apply { stackFromEnd = true }
	private val list = RecyclerView(context)
	private val thread = ThreadView(activity, scope, chat, images, text, ::openLink, ::showMenu)
	private val latest = context.label()

	private val emoteAdapter = EmoteAdapter()
	private val picker = RecyclerView(context)
	private val suggestions = LinearLayout(context)
	private val suggestionScroll = HorizontalScrollView(context)

	/** the message box and what belongs to it */
	private val panel = LinearLayout(context)
	private val replyBar = LinearLayout(context)
	private val replyName = context.label(size = 13f, color = ACCENT)
	private val replyText = context.label(size = 13f, color = MUTED)
	private val inputRow = LinearLayout(context)
	private val input = EditText(context)
	private val sendButton: ImageButton = context.iconButton(R.drawable.send, R.string.send) { send() }
	private val logIn = context.label(size = 15f)

	private val copiedBar = LinearLayout(context)
	private val pasteButton = context.label(size = 15f, color = ACCENT)
	private val hideCopiedBar = Runnable { copiedBar.isVisible = false }

	/** whether new messages scroll into view, until the user scrolls up */
	private var following = true
	private var replyTo: ChatLine? = null
	private var loggingIn: Job? = null

	init {
		orientation = VERTICAL
		setBackgroundColor(BACKGROUND)
		addView(createMessages(), LayoutParams(MATCH_PARENT, 0, 1f))
		addView(createSuggestions(), LayoutParams(MATCH_PARENT, WRAP_CONTENT))
		panel.orientation = VERTICAL
		panel.background = rounded(SURFACE, dp(24), bottom = false)
		panel.addView(createReplyBar(), LayoutParams(MATCH_PARENT, WRAP_CONTENT))
		panel.addView(createInput(), LayoutParams(MATCH_PARENT, WRAP_CONTENT))
		panel.addView(createPicker(), LayoutParams(MATCH_PARENT, dp(240)))
		panel.addView(createLogIn(), LayoutParams(MATCH_PARENT, dp(44)).apply { setMargins(dp(12), dp(10), dp(12), dp(10)) })
		addView(panel, LayoutParams(MATCH_PARENT, WRAP_CONTENT))

		scope.launch {
			chat.lines.collect { lines ->
				adapter.submitList(lines) { if (following) scrollToLatest() }
				delay(FRAME_MS)
			}
		}
		scope.launch {
			combine(chat.connected, chat.limits, thread.root, ::hint).collect { input.hint = it }
		}
		scope.launch {
			// without a message box, it's this that says so
			chat.connected.collect { connected ->
				logIn.setText(if (connected) R.string.log_in else R.string.connecting)
				logIn.isEnabled = connected
				logIn.alpha = if (connected) 1f else 0.5f
			}
		}
		scope.launch {
			twitch.account.collect { account ->
				inputRow.isVisible = account != null
				logIn.isVisible = account == null
				if (account == null) {
					input.text.clear()
					closePanels()
				}
			}
		}
		scope.launch {
			images.loaded.collect {
				list.redraw { if (following) scrollToLatest() }
				if (picker.isVisible) picker.redraw()
				if (suggestionScroll.isVisible) suggest()
				delay(FRAME_MS)
			}
		}
	}

	/** keeps the message box above the keyboard and the system's buttons, which it's drawn behind */
	fun setBottomInset(height: Int) {
		panel.setPadding(0, 0, 0, height)
	}

	/** closes whatever is open, false if nothing was */
	fun goBack(): Boolean {
		when {
			picker.isVisible || replyTo != null -> closePanels()
			thread.isVisible -> thread.close()
			else -> return false
		}
		return true
	}

	private fun hint(connected: Boolean, limits: List<String>, thread: String?): String = when {
		!connected -> context.getString(R.string.connecting)
		thread != null -> context.getString(R.string.thread_hint)
		limits.isNotEmpty() -> limits.joinToString(" · ")
		else -> context.getString(R.string.message_hint)
	}

	private fun closePanels() {
		picker.isVisible = false
		reply(null)
	}

	private fun createMessages(): View {
		list.layoutManager = layout
		list.adapter = adapter
		list.itemAnimator = null
		list.setPadding(0, dp(4), 0, dp(6))
		list.clipToPadding = false
		list.addOnScrollListener(object : RecyclerView.OnScrollListener() {
			override fun onScrolled(view: RecyclerView, dx: Int, dy: Int) {
				val atEnd = !view.canScrollVertically(1)
				// growing messages also move the end away, only a drag means the user left it
				if (atEnd) following = true else if (view.scrollState != RecyclerView.SCROLL_STATE_IDLE) following = false
				latest.isVisible = !following
			}
		})
		// such as when the keyboard opens
		list.addOnLayoutChangeListener { _, _, top, _, bottom, _, oldTop, _, oldBottom ->
			if (following && bottom - top != oldBottom - oldTop) list.post(::scrollToLatest)
		}
		latest.setText(R.string.chat_paused)
		latest.setPadding(dp(10), dp(8), dp(16), dp(8))
		latest.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.down, 0, 0, 0)
		latest.gravity = Gravity.CENTER_VERTICAL
		latest.background = pressable(rounded(RAISED, dp(20)))
		latest.elevation = dp(4).toFloat()
		latest.isVisible = false
		latest.setOnClickListener {
			following = true
			latest.isVisible = false
			scrollToLatest()
		}
		return FrameLayout(context).apply {
			addView(list, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
			addView(
				latest,
				FrameLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
					.apply { bottomMargin = dp(10) }
			)
			// above the button, below the bar
			thread.elevation = dp(5).toFloat()
			addView(thread, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
			addView(
				createCopiedBar(),
				FrameLayout.LayoutParams(MATCH_PARENT, dp(48), Gravity.BOTTOM)
					.apply { setMargins(dp(10), 0, dp(10), dp(8)) }
			)
		}
	}

	private fun createSuggestions(): View {
		suggestionScroll.addView(suggestions)
		suggestionScroll.isHorizontalScrollBarEnabled = false
		suggestionScroll.clipToPadding = false
		suggestionScroll.setPadding(dp(8), dp(4), dp(2), dp(8))
		suggestionScroll.isVisible = false
		return suggestionScroll
	}

	private fun createReplyBar(): View {
		val texts = LinearLayout(context).apply { orientation = VERTICAL }
		replyName.setTypeface(replyName.typeface, Typeface.BOLD)
		for (label in listOf(replyName, replyText)) {
			label.maxLines = 1
			label.ellipsize = TextUtils.TruncateAt.END
			texts.addView(label)
		}
		replyBar.gravity = Gravity.CENTER_VERTICAL
		replyBar.setPadding(dp(18), dp(8), dp(6), 0)
		replyBar.addView(texts, LayoutParams(0, WRAP_CONTENT, 1f))
		replyBar.addView(context.iconButton(R.drawable.close, R.string.cancel_reply) { reply(null) }, LayoutParams(dp(44), dp(40)))
		replyBar.isVisible = false
		return replyBar
	}

	private fun createInput(): View {
		input.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
		input.setTextColor(Color.WHITE)
		input.setHintTextColor(MUTED)
		input.background = null
		input.setPadding(dp(4), dp(12), dp(4), dp(12))
		// the keyboard takes its place
		input.setOnClickListener { picker.isVisible = false }
		input.filters = arrayOf(InputFilter.LengthFilter(MESSAGE_LENGTH))
		input.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_AUTO_CORRECT
		// otherwise the keyboard covers the whole screen in landscape
		input.imeOptions = EditorInfo.IME_ACTION_SEND or EditorInfo.IME_FLAG_NO_EXTRACT_UI
		input.setOnEditorActionListener { _, action, _ ->
			if (action == EditorInfo.IME_ACTION_SEND) send()
			true
		}
		// posted because the cursor may only move after the text has changed
		input.doAfterTextChanged {
			updateSendButton()
			input.post(::suggest)
		}
		updateSendButton()
		inputRow.gravity = Gravity.CENTER_VERTICAL
		inputRow.setPadding(dp(6), dp(4), dp(6), dp(4))
		inputRow.addView(context.iconButton(R.drawable.emotes, R.string.emotes) { togglePicker() }, LayoutParams(dp(46), dp(48)))
		inputRow.addView(input, LayoutParams(0, WRAP_CONTENT, 1f))
		inputRow.addView(sendButton, LayoutParams(dp(46), dp(48)))
		return inputRow
	}

	/** coloured once there's something to send */
	private fun updateSendButton() {
		val ready = sendButton.isEnabled && input.text.isNotBlank()
		sendButton.imageTintList = ColorStateList.valueOf(if (ready) ACCENT else MUTED)
	}

	private fun createLogIn(): View {
		logIn.setTypeface(logIn.typeface, Typeface.BOLD)
		logIn.setTextColor(BACKGROUND)
		logIn.gravity = Gravity.CENTER
		logIn.background = pressable(rounded(ACCENT, dp(22)))
		logIn.setOnClickListener { logIn() }
		return logIn
	}

	private fun createPicker(): View {
		val grid = GridLayoutManager(context, 4)
		picker.layoutManager = grid
		picker.adapter = emoteAdapter
		picker.itemAnimator = null
		picker.isVisible = false
		picker.addOnLayoutChangeListener { _, left, _, right, _, oldLeft, _, oldRight, _ ->
			if (right - left != oldRight - oldLeft) {
				picker.post { grid.spanCount = ((right - left) / dp(64)).coerceAtLeast(1) }
			}
		}
		return picker
	}

	private fun togglePicker() {
		picker.isVisible = !picker.isVisible
		if (picker.isVisible) {
			val usable = chat.emotes.filterNot(Emote::modifier)
			val byName = usable.asReversed().associateBy(Emote::name)
			emoteAdapter.submitList((recent.names.mapNotNull(byName::get) + usable).distinct())
			picker.scrollToPosition(0)
			context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0)
		}
	}

	private fun send() {
		val message = input.text.toString().trim()
		if (message.isEmpty() || !sendButton.isEnabled) return
		sendButton.isEnabled = false
		updateSendButton()
		scope.launch {
			try {
				if (chat.send(message, replyTo?.id ?: thread.root.value)) {
					val names = chat.emotes.mapTo(HashSet(), Emote::name)
					recent.add(message.split(' ').filter(names::contains))
					// unless they've started on the next one
					if (input.text.toString().trim() == message) input.text.clear()
					reply(null)
				}
			} finally {
				sendButton.isEnabled = true
				updateSendButton()
			}
		}
	}

	private fun logIn() {
		loggingIn?.cancel()
		loggingIn = scope.launch {
			val login = twitch.startLogin()
			if (login == null) {
				chat.addNotice(context.getString(R.string.login_failed))
				return@launch
			}
			chat.addNotice(context.getString(R.string.approve_login, login.code))
			openLink(login.url)
			val account = if (twitch.finishLogin(login)) twitch.account.value else null
			chat.addNotice(
				account?.let { context.getString(R.string.logged_in, it.login) } ?: context.getString(R.string.login_failed)
			)
		}
	}

	private fun reply(line: ChatLine?) {
		replyTo = line
		replyBar.isVisible = line != null
		if (line != null) {
			replyName.text = context.getString(R.string.replying_to, line.name)
			replyText.text = line.text
			focusInput()
		}
	}

	private fun focusInput() {
		picker.isVisible = false
		input.requestFocus()
		context.getSystemService(InputMethodManager::class.java).showSoftInput(input, 0)
	}

	/** the word being typed, as a range of the input */
	private fun currentWord(): IntRange {
		val end = input.selectionStart.coerceAtLeast(0)
		return input.text.lastIndexOf(' ', end - 1) + 1 until end
	}

	private fun suggest() {
		val word = input.text.substring(currentWord())
		suggestions.removeAllViews()
		if (word.startsWith('@')) {
			for (name in chatters(word.drop(1))) addSuggestion(name, "@$name")
		} else if (word.length >= 2) {
			for (emote in matchingEmotes(word.removePrefix(":"))) addSuggestion(text.emote(emote, withName = true), emote.name)
		}
		suggestionScroll.isVisible = suggestions.isNotEmpty()
	}

	private fun addSuggestion(label: CharSequence, value: String) {
		val view = context.chatLabel()
		view.text = label
		view.gravity = Gravity.CENTER
		view.setPadding(dp(12), 0, dp(12), 0)
		view.background = pressable(rounded(RAISED, dp(20)))
		view.setOnClickListener {
			val word = currentWord()
			input.text.replace(word.first, word.last + 1, "$value ")
		}
		suggestions.addView(view, LayoutParams(WRAP_CONTENT, dp(40)).apply { marginEnd = dp(6) })
	}

	/** most recent first */
	private fun chatters(start: String): List<String> = chat.lines.value.asReversed().asSequence()
		.map(ChatLine::name)
		.filter { it.isNotEmpty() && it.startsWith(start, ignoreCase = true) }
		.distinct()
		.take(MAX_SUGGESTIONS)
		.toList()

	private fun matchingEmotes(query: String): List<Emote> {
		if (query.isEmpty()) return emptyList()
		return chat.emotes
			.filter { !it.modifier && it.name.contains(query, ignoreCase = true) }
			.sortedWith(
				compareBy({ !it.name.startsWith(query) }, { !it.name.startsWith(query, ignoreCase = true) }, { it.name.length })
			)
			.take(MAX_SUGGESTIONS)
	}

	private fun scrollToLatest() {
		if (adapter.itemCount > 0) list.scrollToPosition(adapter.itemCount - 1)
	}

	private fun openThread(line: ChatLine) = thread.open(line)

	private fun showMenu(line: ChatLine) {
		if (line.source == null) return
		val menu = MessageMenu(activity, scope, chat, images, text, line, ::openLink, ::openThread)
		val loggedIn = twitch.account.value != null
		if (loggedIn) menu.add(R.string.reply, R.drawable.reply, ::reply)
		menu.add(R.string.copy_message, R.drawable.copy_message) {
			val said = it.text.ifEmpty { it.notice.orEmpty() }
			context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(it.name, said))
			offerPaste(said)
		}
		if (loggedIn) {
			menu.add(R.string.mention, R.drawable.mention) {
				input.text.insert(input.selectionStart.coerceAtLeast(0), "@${it.name} ")
				focusInput()
			}
		}
		menu.show()
	}

	private fun createCopiedBar(): View {
		val message = context.label(size = 15f)
		message.setText(R.string.message_copied)
		pasteButton.setText(R.string.paste)
		pasteButton.setTypeface(pasteButton.typeface, Typeface.BOLD)
		pasteButton.gravity = Gravity.CENTER
		pasteButton.setPadding(dp(16), 0, dp(16), 0)
		pasteButton.background = pressable(rounded(Color.TRANSPARENT, dp(12)))
		copiedBar.gravity = Gravity.CENTER_VERTICAL
		copiedBar.setPadding(dp(16), 0, dp(4), 0)
		copiedBar.background = rounded(RAISED, dp(12))
		copiedBar.elevation = dp(6).toFloat()
		copiedBar.addView(message, LayoutParams(0, WRAP_CONTENT, 1f))
		copiedBar.addView(pasteButton, LayoutParams(WRAP_CONTENT, dp(40)))
		copiedBar.isVisible = false
		return copiedBar
	}

	/** says it's copied for a moment, with a button to put it in the message box */
	private fun offerPaste(copied: String) {
		pasteButton.isVisible = twitch.account.value != null
		pasteButton.setOnClickListener {
			copiedBar.isVisible = false
			val at = input.selectionStart.coerceAtLeast(0)
			input.text.replace(at, input.selectionEnd.coerceAtLeast(at), copied)
			focusInput()
		}
		copiedBar.isVisible = true
		copiedBar.removeCallbacks(hideCopiedBar)
		copiedBar.postDelayed(hideCopiedBar, COPIED_MS)
	}

	private fun openLink(url: String) {
		try {
			context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
		} catch (_: ActivityNotFoundException) {
			// nothing installed can open it
		}
	}

	private fun dp(value: Int) = context.dp(value)

	private inner class EmoteAdapter : ListAdapter<Emote, TextHolder>(EmoteDiff) {
		override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): TextHolder {
			val view = context.chatLabel()
			view.layoutParams = RecyclerView.LayoutParams(MATCH_PARENT, dp(44))
			view.gravity = Gravity.CENTER
			view.maxLines = 1
			val holder = TextHolder(view)
			view.setOnClickListener {
				val emote = currentList.getOrNull(holder.bindingAdapterPosition) ?: return@setOnClickListener
				val at = input.selectionStart.coerceAtLeast(0)
				val space = if (at > 0 && input.text[at - 1] != ' ') " " else ""
				input.text.insert(at, "$space${emote.name} ")
			}
			return holder
		}

		override fun onBindViewHolder(holder: TextHolder, position: Int) {
			val emote = getItem(position)
			holder.view.text = text.emote(emote)
			holder.view.contentDescription = emote.name
		}
	}

	private object EmoteDiff : DiffUtil.ItemCallback<Emote>() {
		override fun areItemsTheSame(old: Emote, new: Emote) = old.url == new.url && old.name == new.name
		override fun areContentsTheSame(old: Emote, new: Emote) = old == new
	}
}
