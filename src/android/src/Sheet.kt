package tv.gongo.app

import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.Window
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.activity.ComponentActivity
import androidx.core.graphics.drawable.toDrawable
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import kotlin.math.min

private const val MAX_WIDTH = 420

/** a menu that slides up from the bottom, with rows of at least [rowHeight] dp */
class Sheet(private val activity: ComponentActivity, title: CharSequence? = null, private val rowHeight: Int = 52) {
	private val dialog = Dialog(activity, R.style.Theme_Gongo_Sheet)
	private val rows = LinearLayout(activity).apply {
		orientation = LinearLayout.VERTICAL
		setPadding(0, if (title == null) 0 else activity.dp(8), 0, activity.dp(8))
	}

	var onClose: () -> Unit = {}

	init {
		val heading = activity.label(size = 13f, color = MUTED).apply {
			text = title
			maxLines = 2
			ellipsize = TextUtils.TruncateAt.END
			setPadding(activity.dp(20), activity.dp(10), activity.dp(20), activity.dp(10))
		}
		if (title != null) rows.addView(heading)
	}

	/** [value] is the current choice, or an explanation */
	fun add(label: CharSequence, icon: Int? = null, value: CharSequence? = null, checked: Boolean = false, onClick: () -> Unit) {
		val row = LinearLayout(activity).apply {
			gravity = Gravity.CENTER_VERTICAL
			minimumHeight = activity.dp(rowHeight)
			setPadding(activity.dp(20), activity.dp(6), activity.dp(20), activity.dp(6))
			background = pressable()
			isSelected = checked
			setOnClickListener {
				dialog.dismiss()
				onClick()
			}
		}
		if (icon != null) row.addView(icon(icon, Color.WHITE, end = 20))
		val texts = LinearLayout(activity).apply { orientation = LinearLayout.VERTICAL }
		texts.addView(activity.label(size = 16f).apply {
			text = label
			if (checked) setTypeface(typeface, Typeface.BOLD)
		})
		if (value != null) texts.addView(activity.label(size = 13f, color = MUTED).apply { text = value })
		row.addView(texts, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
		if (checked) row.addView(icon(R.drawable.check, ACCENT, end = 0))
		rows.addView(row, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
	}

	fun add(view: View) {
		rows.addView(view, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
	}

	fun show() {
		val scroll = ScrollView(activity).apply {
			background = rounded(SURFACE, activity.dp(24), bottom = false)
			clipToOutline = true
			addView(rows)
		}
		dialog.setContentView(scroll)
		val window = dialog.window ?: return
		window.setBackgroundDrawable(Color.TRANSPARENT.toDrawable())
		window.setGravity(Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL)
		window.setLayout(min(activity.resources.displayMetrics.widthPixels, activity.dp(MAX_WIDTH)), WRAP_CONTENT)
		WindowCompat.setDecorFitsSystemWindows(window, false)
		ViewCompat.setOnApplyWindowInsetsListener(scroll) { view, insets ->
			view.setPadding(0, 0, 0, insets.getInsets(WindowInsetsCompat.Type.navigationBars()).bottom)
			insets
		}
		keepFullscreen(window, scroll)
		dialog.show()
		closeWithApp()
	}

	fun close() = dialog.dismiss()

	/** a dialog would otherwise stay on top of the video in PiP */
	private fun closeWithApp() {
		val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_PAUSE) dialog.dismiss() }
		activity.lifecycle.addObserver(observer)
		dialog.setOnDismissListener {
			activity.lifecycle.removeObserver(observer)
			onClose()
		}
	}

	/** a dialog would otherwise bring the system bars back */
	private fun keepFullscreen(window: Window, view: View) {
		val bars = WindowInsetsCompat.Type.systemBars()
		// not all of them, as that includes a caption bar, which phones never show
		val shown = ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.statusBars())
		if (shown != false) return
		WindowInsetsControllerCompat(window, view).apply {
			systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
			hide(bars)
		}
	}

	private fun icon(image: Int, color: Int, end: Int) = ImageView(activity).apply {
		setImageResource(image)
		imageTintList = ColorStateList.valueOf(color)
		layoutParams = LinearLayout.LayoutParams(activity.dp(24), activity.dp(24)).apply { marginEnd = activity.dp(end) }
	}
}
