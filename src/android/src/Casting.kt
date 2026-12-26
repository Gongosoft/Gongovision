@file:OptIn(UnstableApi::class)

package tv.gongo.app

import android.app.Application
import android.content.Context
import android.os.Build
import androidx.annotation.OptIn
import androidx.media3.cast.Cast
import androidx.media3.cast.DefaultCastOptionsProvider
import androidx.media3.cast.DefaultMediaItemConverter
import androidx.media3.cast.MediaItemConverter
import androidx.media3.common.DeviceInfo
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.mediarouter.app.SystemOutputSwitcherDialogController
import androidx.mediarouter.media.MediaRouteSelector
import androidx.mediarouter.media.MediaRouter
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.MediaQueueItem
import com.google.android.gms.cast.MediaSeekOptions

class GongoApp : Application() {
	override fun onCreate() {
		super.onCreate()
		// without Google Play services this fails quietly, and there's nothing to cast to
		Cast.getSingletonInstance(this).initialize()
	}
}

/** on a TV rather than this phone */
val Player.isCasting: Boolean
	get() = deviceInfo.playbackType == DeviceInfo.PLAYBACK_TYPE_REMOTE

/** finds TVs to play on, between [start] and [stop] */
class Casting(private val context: Context, private val onChange: () -> Unit) {
	private val router = MediaRouter.getInstance(context)
	private val selector = MediaRouteSelector.Builder()
		.addControlCategory(
			CastMediaControlIntent.categoryForCast(DefaultCastOptionsProvider.APP_ID_DEFAULT_RECEIVER_WITH_DRM)
		)
		.build()

	private val callback = object : MediaRouter.Callback() {
		override fun onRouteAdded(router: MediaRouter, route: MediaRouter.RouteInfo) = onChange()
		override fun onRouteChanged(router: MediaRouter, route: MediaRouter.RouteInfo) = onChange()
		override fun onRouteRemoved(router: MediaRouter, route: MediaRouter.RouteInfo) = onChange()
	}

	private val devices: List<MediaRouter.RouteInfo>
		get() = router.routes.filter { !it.isDefault && it.isEnabled && it.matchesSelector(selector) }

	/** since Android 17 apps can't look for devices themselves without asking, but the system has a menu with them */
	private val systemMenu = Build.VERSION.SDK_INT >= 37

	val available: Boolean
		get() = systemMenu || devices.isNotEmpty()

	/** what it's playing on, null for this phone */
	val device: String?
		get() = Cast.getSingletonInstance(context).currentCastSession?.castDevice?.friendlyName

	fun start() = router.addCallback(selector, callback, MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY)

	fun stop() = router.removeCallback(callback)

	fun end() = Cast.getSingletonInstance(context).endCurrentSession(true)

	/** adds what can be picked to [list] and shows it, or the system's menu instead */
	fun choose(list: Sheet) {
		if (systemMenu && SystemOutputSwitcherDialogController.showDialog(context)) return
		for (route in devices) list.add(route.name, R.drawable.cast) { route.select() }
		list.show()
	}
}

/** the time in the title can't be updated on a TV, so it doesn't get one */
class CastItems : MediaItemConverter {
	private val default = DefaultMediaItemConverter()

	override fun toMediaQueueItem(mediaItem: MediaItem): MediaQueueItem {
		val metadata = mediaItem.mediaMetadata.buildUpon().setTitle("Gongo").build()
		return default.toMediaQueueItem(mediaItem.buildUpon().setMediaMetadata(metadata).build())
	}

	override fun toMediaItem(mediaQueueItem: MediaQueueItem): MediaItem = default.toMediaItem(mediaQueueItem)
}

/** the player takes "live" to mean the oldest part when casting */
fun Player.seekToLive(context: Context) {
	if (!isCasting) return seekToDefaultPosition()
	val live = MediaSeekOptions.Builder().setIsSeekToInfinite(true).build()
	Cast.getSingletonInstance(context).currentCastSession?.remoteMediaClient?.seek(live)
}
