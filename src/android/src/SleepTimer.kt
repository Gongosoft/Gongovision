package tv.gongo.app

import android.os.SystemClock
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest

/** set from the activity, run by the service so it still fires with the app in the background */
object SleepTimer {
	val MINUTES = listOf(5, 10, 15, 20, 30, 45, 60, 90)

	/** elapsedRealtime at which playback pauses, null when off */
	private val endsAt = MutableStateFlow<Long?>(null)

	/** rounded up, null when off */
	val minutesLeft: Int?
		get() = endsAt.value?.let { (((it - SystemClock.elapsedRealtime()).coerceAtLeast(0) + 59_999) / 60_000).toInt() }

	fun start(minutes: Int) {
		endsAt.value = SystemClock.elapsedRealtime() + minutes * 60_000L
	}

	fun cancel() {
		endsAt.value = null
	}

	suspend fun run(onExpire: () -> Unit) {
		endsAt.collectLatest { end ->
			if (end == null) return@collectLatest
			delay(end - SystemClock.elapsedRealtime())
			onExpire()
			cancel()
		}
	}
}
