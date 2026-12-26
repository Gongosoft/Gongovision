@file:OptIn(UnstableApi::class)

package tv.gongo.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.PowerManager
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.util.BitmapLoader
import androidx.media3.common.util.UnstableApi
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val TICK_MS = 1000L
private const val THUMBNAIL_MS = 20_000L

/** while the app is hidden and plays the smallest video to save data */
private const val SAVING_THUMBNAIL_MS = 60_000L

/** what the notification says, like the website's: how long the stream has been on, over a picture of it */
class NowPlaying(private val player: Player, private val power: PowerManager) {
	private var status: StreamStatus? = null
	private var thumbnail: Bitmap? = null
	private var thumbnailUri: Uri? = null

	/** hands over the thumbnail that's already here, as loading it by its address would leave a gap each time */
	val bitmaps = object : BitmapLoader {
		override fun supportsMimeType(mimeType: String) = false

		override fun decodeBitmap(data: ByteArray): ListenableFuture<Bitmap> =
			Futures.immediateFailedFuture(UnsupportedOperationException())

		override fun loadBitmap(uri: Uri): ListenableFuture<Bitmap> =
			thumbnail?.let { Futures.immediateFuture(it) } ?: Futures.immediateFailedFuture(IllegalStateException())
	}

	/** a TV would start over with every change */
	private val wanted get() = power.isInteractive && !player.isCasting

	/** run while playing; does nothing with the screen off, as nobody sees it */
	suspend fun run(): Unit = coroutineScope {
		launch {
			while (true) {
				if (wanted) {
					status = Owncast.status() ?: status
					loadThumbnail()
					if (wanted) update()
				}
				delay(if (player.trackSelectionParameters.forceLowestBitrate) SAVING_THUMBNAIL_MS else THUMBNAIL_MS)
			}
		}
		while (true) {
			if (wanted) update()
			delay(TICK_MS)
		}
	}

	private suspend fun loadThumbnail() {
		// cached for a month without a changing query
		val url = "${Owncast.THUMBNAIL}?${System.currentTimeMillis()}"
		val bytes = Http.request(url)?.takeIf { it.ok }?.body ?: return
		// half of 1920x1080 is plenty
		val half = BitmapFactory.Options().apply { inSampleSize = 2 }
		thumbnail = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, half) } ?: return
		thumbnailUri = url.toUri()
	}

	/** only the metadata changes, so this doesn't interrupt playback */
	private fun update() {
		val item = player.currentMediaItem ?: return
		val metadata = metadata(status ?: return).setArtworkUri(thumbnailUri).build()
		if (item.mediaMetadata == metadata) return
		player.replaceMediaItem(player.currentMediaItemIndex, item.buildUpon().setMediaMetadata(metadata).build())
	}

	companion object {
		fun metadata(status: StreamStatus): MediaMetadata.Builder = MediaMetadata.Builder()
			.setTitle(status.uptime() ?: "Gongo")
			.setArtist("GreatSphynx")
			.setAlbumTitle("gongo")
	}
}
