package tv.gongo.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import android.widget.SeekBar

private const val MAX = 100

/** a mute button, a slider and its value in percent */
@SuppressLint("ViewConstructor")
class VolumeSlider(context: Context, volume: Int, private val onChange: (Int) -> Unit) : LinearLayout(context) {
	/** what unmuting goes back to */
	private var audible = if (volume > 0) volume else MAX

	private val mute = context.iconButton(R.drawable.volume, R.string.mute) { set(if (slider.progress > 0) 0 else audible) }
	private val slider = SeekBar(context)
	private val percent = context.label(size = 16f)

	init {
		gravity = Gravity.CENTER_VERTICAL
		setPadding(context.dp(8), context.dp(4), context.dp(20), context.dp(12))
		slider.max = MAX
		slider.progress = volume
		slider.progressTintList = ColorStateList.valueOf(ACCENT)
		slider.thumbTintList = ColorStateList.valueOf(ACCENT)
		slider.contentDescription = context.getString(R.string.volume)
		slider.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
			override fun onProgressChanged(bar: SeekBar, value: Int, fromUser: Boolean) = set(value)

			override fun onStartTrackingTouch(bar: SeekBar) = Unit

			// sliding to 0 passes everything in between, which isn't what to go back to
			override fun onStopTrackingTouch(bar: SeekBar) {
				if (bar.progress > 0) audible = bar.progress
			}
		})
		percent.gravity = Gravity.END
		percent.fontFeatureSettings = "tnum"
		addView(mute, context.dp(48), context.dp(48))
		addView(slider, LayoutParams(0, context.dp(48), 1f))
		addView(percent, LayoutParams(context.dp(36), WRAP_CONTENT))
		show(volume)
	}

	private fun set(value: Int) {
		// comes back here through the listener when it's different
		if (slider.progress != value) {
			slider.progress = value
			return
		}
		show(value)
		onChange(value)
	}

	private fun show(value: Int) {
		percent.text = "%d".format(value)
		mute.setImageResource(if (value == 0) R.drawable.muted else R.drawable.volume)
		mute.contentDescription = context.getString(if (value == 0) R.string.unmute else R.string.mute)
	}
}
