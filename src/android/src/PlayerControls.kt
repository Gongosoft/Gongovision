package tv.gongo.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import androidx.core.view.isVisible
import androidx.media3.common.Player

private const val HIDE_AFTER_MS = 3000L
private const val FADE_MS = 150L
private const val TICK_MS = 1000L
private const val BUTTON = 48

/** what's drawn over the video: a tap shows or hides it, a double tap switches fullscreen */
@SuppressLint("ViewConstructor")
class PlayerControls(
	context: Context,
	onSettings: () -> Unit,
	onReload: () -> Unit,
	onVolume: () -> Unit,
	onCast: () -> Unit,
	private val onFullscreen: () -> Unit
) : FrameLayout(context) {
	private val panel = FrameLayout(context)
	private val info = LinearLayout(context)
	private val uptime = context.label(size = 14f)
	private val viewers = context.label(size = 14f)
	private val play: ImageButton = context.iconButton(R.drawable.play, R.string.play) { togglePlaying() }
	private val volumeButton = context.iconButton(R.drawable.volume, R.string.volume) { onVolume() }
	private val fullscreenButton = context.iconButton(R.drawable.fullscreen, R.string.fullscreen) { onFullscreen() }
	private val castButton = context.iconButton(R.drawable.cast, R.string.cast) { onCast() }
	private val spinner = ProgressBar(context)
	private val problem = context.label(size = 15f)

	private val hide = Runnable { if (player?.isPlaying == true) setShown(false) }
	private val tick = object : Runnable {
		override fun run() {
			updateInfo()
			if (shown && isAttachedToWindow) postDelayed(this, TICK_MS)
		}
	}
	private var shown = true

	private val listener = object : Player.Listener {
		override fun onEvents(player: Player, events: Player.Events) = update()

		override fun onIsPlayingChanged(isPlaying: Boolean) {
			if (isPlaying) hideLater()
		}
	}

	var player: Player? = null
		set(value) {
			field?.removeListener(listener)
			field = value
			value?.addListener(listener)
			update()
			hideLater()
		}

	var status: StreamStatus? = null
		set(value) {
			field = value
			updateInfo()
		}

	/** why there's nothing to watch, which replaces the controls for playing */
	var message: CharSequence? = null
		set(value) {
			field = value
			update()
		}

	/** when the picture behind the controls already says it */
	var messageHidden = false
		set(value) {
			field = value
			update()
		}

	/** whether there's something to cast to */
	var canCast = false
		set(value) {
			field = value
			update()
		}

	var fullscreen = false
		set(value) {
			field = value
			fullscreenButton.setImageResource(if (value) R.drawable.fullscreen_exit else R.drawable.fullscreen)
			fullscreenButton.contentDescription =
				context.getString(if (value) R.string.exit_fullscreen else R.string.fullscreen)
		}

	private val gestures = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
		override fun onDown(e: MotionEvent) = true

		override fun onSingleTapConfirmed(e: MotionEvent) = performClick()

		override fun onDoubleTap(e: MotionEvent): Boolean {
			onFullscreen()
			return true
		}
	})

	init {
		panel.background = GradientDrawable(
			GradientDrawable.Orientation.TOP_BOTTOM,
			intArrayOf(0xB3000000.toInt(), 0x40000000, 0x40000000, 0xB3000000.toInt())
		)
		addView(panel, LayoutParams(MATCH_PARENT, MATCH_PARENT))

		for (label in listOf(uptime, viewers)) {
			label.setTypeface(label.typeface, Typeface.BOLD)
			// or the seconds make it wobble
			label.fontFeatureSettings = "tnum"
			label.gravity = Gravity.CENTER_VERTICAL
			info.addView(label, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
		}
		viewers.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.viewers, 0, 0, 0)
		viewers.compoundDrawablePadding = dp(3)
		info.orientation = LinearLayout.VERTICAL
		info.setPadding(dp(14), dp(12), 0, 0)
		panel.addView(info, LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.TOP or Gravity.START))

		val settings = context.iconButton(R.drawable.settings, R.string.settings) { onSettings() }
		val top = LinearLayout(context).apply {
			addView(castButton, dp(BUTTON), dp(BUTTON))
			addView(settings, dp(BUTTON), dp(BUTTON))
		}
		panel.addView(top, LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.TOP or Gravity.END))

		play.background = pressable(rounded(0x73000000, dp(32)))
		play.scaleType = ImageView.ScaleType.FIT_CENTER
		play.setPadding(dp(14), dp(14), dp(14), dp(14))
		panel.addView(play, LayoutParams(dp(64), dp(64), Gravity.CENTER))

		val bottom = LinearLayout(context).apply {
			val reload = context.iconButton(R.drawable.reload, R.string.reload) {
				onReload()
				hideLater()
			}
			addView(reload, dp(BUTTON), dp(BUTTON))
			addView(volumeButton, dp(BUTTON), dp(BUTTON))
		}
		panel.addView(bottom, LayoutParams(WRAP_CONTENT, WRAP_CONTENT, Gravity.BOTTOM or Gravity.START))
		panel.addView(fullscreenButton, LayoutParams(dp(BUTTON), dp(BUTTON), Gravity.BOTTOM or Gravity.END))

		spinner.indeterminateTintList = ColorStateList.valueOf(Color.WHITE)
		addView(spinner, LayoutParams(dp(48), dp(48), Gravity.CENTER))
		problem.gravity = Gravity.CENTER
		addView(problem, LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.CENTER))
		update()
	}

	private fun updateInfo() {
		val status = status
		val time = status?.uptime()
		uptime.text = time
		uptime.isVisible = time != null
		viewers.isVisible = status != null
		if (status == null) return
		viewers.text = "%,d".format(status.viewers)
		viewers.contentDescription = context.getString(R.string.watching, status.viewers)
	}

	@SuppressLint("ClickableViewAccessibility")
	override fun onTouchEvent(event: MotionEvent): Boolean = gestures.onTouchEvent(event) || super.onTouchEvent(event)

	override fun performClick(): Boolean {
		super.performClick()
		// with nothing to watch there's nothing to uncover
		setShown(!shown || message != null)
		return true
	}

	private fun setShown(value: Boolean) {
		shown = value
		panel.animate().cancel()
		if (value) {
			panel.isVisible = true
			panel.animate().alpha(1f).setDuration(FADE_MS).withEndAction(null)
			hideLater()
			removeCallbacks(tick)
			post(tick)
		} else {
			panel.animate().alpha(0f).setDuration(FADE_MS).withEndAction { panel.isVisible = false }
		}
	}

	private fun hideLater() {
		removeCallbacks(hide)
		postDelayed(hide, HIDE_AFTER_MS)
	}

	private fun togglePlaying() {
		val player = player ?: return
		if (player.playWhenReady) {
			player.pause()
		} else {
			player.play()
		}
		hideLater()
	}

	private fun update() {
		val wanted = player?.playWhenReady == true
		val waiting = wanted && player?.playbackState != Player.STATE_READY
		problem.text = message
		problem.isVisible = message != null && !messageHidden
		info.isVisible = message == null
		spinner.isVisible = message == null && waiting
		play.isVisible = message == null && !waiting
		castButton.isVisible = canCast
		volumeButton.isVisible = message == null
		volumeButton.setImageResource(if (player?.volume == 0f) R.drawable.muted else R.drawable.volume)
		play.setImageResource(if (wanted) R.drawable.pause else R.drawable.play)
		play.contentDescription = context.getString(if (wanted) R.string.pause else R.string.play)
		// paused or with nothing on, they stay
		if (!shown && (message != null || !wanted)) setShown(true)
	}

	override fun onAttachedToWindow() {
		super.onAttachedToWindow()
		if (shown) post(tick)
	}

	private fun dp(value: Int) = context.dp(value)
}
