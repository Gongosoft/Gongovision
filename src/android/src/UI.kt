package tv.gongo.app

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.util.TypedValue
import android.view.View
import android.widget.ImageButton
import android.widget.TextView

/** behind chat */
const val BACKGROUND = 0xFF131316.toInt()

/** what sits on it, such as the message box and sheets */
const val SURFACE = 0xFF212126.toInt()

/** what sits on that */
const val RAISED = 0xFF303038.toInt()
const val MUTED = 0xFFA6A6B2.toInt()
const val ACCENT = 0xFFBF94FF.toInt()
private const val PRESSED = 0x33FFFFFF

fun Context.dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

fun rounded(color: Int, radius: Int, bottom: Boolean = true) = GradientDrawable().apply {
	setColor(color)
	val top = radius.toFloat()
	val end = if (bottom) top else 0f
	cornerRadii = floatArrayOf(top, top, top, top, end, end, end, end)
}

/** [shape] lights up while pressed; without one the whole view does */
fun pressable(shape: Drawable? = null): Drawable =
	RippleDrawable(ColorStateList.valueOf(PRESSED), shape, if (shape == null) rounded(Color.WHITE, 0) else null)

fun Context.label(size: Float = 14f, color: Int = Color.WHITE) = TextView(this).apply {
	setTextColor(color)
	setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
}

/** how chat messages look */
fun Context.chatLabel() = label(size = 15f).apply { setPadding(dp(10), dp(3), dp(10), dp(3)) }

fun Context.iconButton(icon: Int, description: Int, onClick: (View) -> Unit) = ImageButton(this).apply {
	setImageResource(icon)
	// no shape or mask, so the ripple is a circle around the icon
	background = RippleDrawable(ColorStateList.valueOf(PRESSED), null, null)
	contentDescription = context.getString(description)
	setOnClickListener(onClick)
}
