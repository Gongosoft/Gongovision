package tv.gongo.app

import android.content.res.Resources
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.drawable.Animatable
import android.graphics.drawable.Drawable
import android.os.Build
import android.text.style.ReplacementSpan
import android.util.LruCache
import androidx.core.graphics.drawable.toDrawable
import androidx.core.graphics.withTranslation
import java.io.IOException
import java.nio.ByteBuffer
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val RETRY_MS = 15_000L

/** emotes and badges, each loaded once and shared by everything showing it; only used from the main thread */
class Images(private val scope: CoroutineScope) {
	class Image(var aspect: Float) {
		var drawable: Drawable? = null
	}

	private val cache = LruCache<String, Image>(600)
	private val _loaded = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

	/** something finished, so text showing images may need laying out again */
	val loaded: SharedFlow<Unit> = _loaded.asSharedFlow()

	fun get(url: String, aspect: Float = 1f): Image {
		cache.get(url)?.let { return it }
		val image = Image(aspect)
		cache.put(url, image)
		scope.launch {
			val drawable = load(url)
			if (drawable == null || drawable.intrinsicHeight <= 0) {
				// forgotten after a while, so it's tried again the next time it's shown
				delay(RETRY_MS)
				cache.remove(url)
				return@launch
			}
			image.aspect = drawable.intrinsicWidth.toFloat() / drawable.intrinsicHeight
			image.drawable = drawable
			(drawable as? Animatable)?.start()
			_loaded.tryEmit(Unit)
		}
		return image
	}

	/** null when that didn't work */
	suspend fun load(url: String): Drawable? {
		val bytes = Http.request(url, cache = true)?.takeIf { it.ok }?.body ?: return null
		return withContext(Dispatchers.Default) { decode(bytes) }
	}

	private fun decode(bytes: ByteArray): Drawable? {
		// Android 8 only shows the first frame
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
			return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.toDrawable(Resources.getSystem())
		}
		return try {
			ImageDecoder.decodeDrawable(ImageDecoder.createSource(ByteBuffer.wrap(bytes)))
		} catch (_: IOException) {
			null
		}
	}
}

/** draws images on top of each other in the middle of a line of text, [height] pixels tall */
class ImageSpan(private val images: List<Images.Image>, private val height: Int) : ReplacementSpan() {
	private fun width(image: Images.Image) = (height * image.aspect).roundToInt()

	override fun getSize(paint: Paint, text: CharSequence, start: Int, end: Int, metrics: Paint.FontMetricsInt?): Int {
		if (metrics != null) {
			val font = paint.fontMetricsInt
			val top = (font.ascent + font.descent - height) / 2
			metrics.ascent = min(font.ascent, top)
			metrics.descent = max(font.descent, top + height)
			metrics.top = metrics.ascent
			metrics.bottom = metrics.descent
		}
		return images.maxOf(::width)
	}

	override fun draw(
		canvas: Canvas,
		text: CharSequence,
		start: Int,
		end: Int,
		x: Float,
		top: Int,
		y: Int,
		bottom: Int,
		paint: Paint
	) {
		val total = images.maxOf(::width)
		val font = paint.fontMetricsInt
		for (image in images) {
			val drawable = image.drawable ?: continue
			val width = width(image)
			// always the same for an image, so sharing the drawable is fine
			drawable.setBounds(0, 0, width, height)
			canvas.withTranslation(x + (total - width) / 2f, y + (font.ascent + font.descent - height) / 2f) {
				drawable.draw(this)
			}
		}
	}
}
