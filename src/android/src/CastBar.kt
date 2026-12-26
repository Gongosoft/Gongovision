package tv.gongo.app

import android.annotation.SuppressLint
import android.content.Context
import android.text.TextUtils
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import androidx.media3.common.Player

private const val BUTTON = 48

/** takes the video's place above chat while it's on a TV */
@SuppressLint("ViewConstructor")
class CastBar(
	context: Context,
	onVolume: () -> Unit,
	onSettings: () -> Unit,
	onStop: () -> Unit
) : LinearLayout(context) {
	private val label = context.label(size = 15f)
	private val play = context.iconButton(R.drawable.play, R.string.play) { togglePlaying() }
	private val volume = context.iconButton(R.drawable.volume, R.string.volume) { onVolume() }

	private val listener = object : Player.Listener {
		override fun onEvents(player: Player, events: Player.Events) = update()
	}

	var player: Player? = null
		set(value) {
			field?.removeListener(listener)
			field = value
			value?.addListener(listener)
			update()
		}

	/** where it's playing, or why it isn't */
	var title: CharSequence? = null
		set(value) {
			field = value
			label.text = value
		}

	init {
		gravity = Gravity.CENTER_VERTICAL
		setBackgroundColor(SURFACE)
		label.maxLines = 1
		label.ellipsize = TextUtils.TruncateAt.END
		label.gravity = Gravity.CENTER_VERTICAL
		label.setPadding(context.dp(14), 0, context.dp(4), 0)
		label.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.casting, 0, 0, 0)
		label.compoundDrawablePadding = context.dp(10)
		addView(label, LayoutParams(0, WRAP_CONTENT, 1f))
		val settings = context.iconButton(R.drawable.settings, R.string.settings) { onSettings() }
		val stop = context.iconButton(R.drawable.close, R.string.stop_casting) { onStop() }
		for (button in listOf(play, volume, settings, stop)) addView(button, context.dp(BUTTON), context.dp(BUTTON))
		update()
	}

	private fun togglePlaying() {
		val player = player ?: return
		if (player.playWhenReady) player.pause() else player.play()
	}

	private fun update() {
		val playing = player?.playWhenReady == true
		play.setImageResource(if (playing) R.drawable.pause else R.drawable.play)
		play.contentDescription = context.getString(if (playing) R.string.pause else R.string.play)
		volume.setImageResource(if (player?.volume == 0f) R.drawable.muted else R.drawable.volume)
	}
}
