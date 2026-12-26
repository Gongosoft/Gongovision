@file:OptIn(UnstableApi::class)

package tv.gongo.app

import android.app.PendingIntent
import android.content.Intent
import android.os.PowerManager
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.media3.cast.CastPlayer
import androidx.media3.cast.RemoteCastPlayer
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.DeviceInfo
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.hls.HlsMediaSource
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val PING_INTERVAL_MS = 4000L
private const val MIN_RETRY_MS = 2000L
private const val MAX_RETRY_MS = 60_000L

/** a pause longer than this resumes at the live edge instead of where it left off */
private const val STALE_PAUSE_MS = 10_000L

/** owns the player, so audio carries on with the app in the background or the screen off */
class PlaybackService : MediaSessionService() {
	private val scope = MainScope()
	private var session: MediaSession? = null

	override fun onCreate() {
		super.onCreate()
		val audio = AudioAttributes.Builder()
			.setUsage(C.USAGE_MEDIA)
			.setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
			.build()
		val streams = HlsMediaSource.Factory(DefaultDataSource.Factory(this)).setPlaylistParserFactory(LowLatency)
		val phone = ExoPlayer.Builder(this, streams)
			.setAudioAttributes(audio, true)
			.setHandleAudioBecomingNoisy(true)
			.setWakeMode(C.WAKE_MODE_NETWORK)
			.build()
		val tv = RemoteCastPlayer.Builder(this).setMediaItemConverter(CastItems()).build()
		// moves between the two when casting starts and stops
		val player = CastPlayer.Builder(this).setLocalPlayer(phone).setRemotePlayer(tv).build()
		val nowPlaying = NowPlaying(player, getSystemService(PowerManager::class.java))
		player.addListener(LiveListener(player, nowPlaying))

		val open = PendingIntent.getActivity(
			this,
			0,
			Intent(this, MainActivity::class.java),
			PendingIntent.FLAG_IMMUTABLE
		)
		session = MediaSession.Builder(this, player)
			.setSessionActivity(open)
			.setBitmapLoader(nowPlaying.bitmaps)
			.setCallback(Access)
			.build()
		scope.launch { SleepTimer.run(player::pause) }
	}

	override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

	override fun onTaskRemoved(rootIntent: Intent?) {
		// a TV carries on without the app, with the notification to control it
		if (session?.player?.isCasting == true) return
		pauseAllPlayersAndStopSelf()
	}

	override fun onDestroy() {
		scope.cancel()
		SleepTimer.cancel()
		session?.run {
			player.release()
			release()
		}
		session = null
		super.onDestroy()
	}

	/** apps that Android doesn't trust with media can see what's playing, but not change it */
	private object Access : MediaSession.Callback {
		override fun onConnect(
			session: MediaSession,
			controller: MediaSession.ControllerInfo
		): MediaSession.ConnectionResult = MediaSession.ConnectionResult.AcceptedResultBuilder(session, controller).build()
	}

	/** pings and updates the notification while playing, reconnects after errors and keeps resumed playback live */
	private inner class LiveListener(private val player: Player, private val nowPlaying: NowPlaying) : Player.Listener {
		private var whilePlaying: Job? = null
		private var retry: Job? = null
		private var retryDelay = MIN_RETRY_MS
		private var pausedAt: Long? = null

		/** whether what the TV is playing has been brought to live, as it starts with the oldest part */
		private var tvIsLive = false

		override fun onIsPlayingChanged(isPlaying: Boolean) {
			whilePlaying?.cancel()
			if (!isPlaying) return
			retryDelay = MIN_RETRY_MS
			whilePlaying = scope.launch {
				launch { nowPlaying.run() }
				while (true) {
					Owncast.ping()
					delay(PING_INTERVAL_MS)
				}
			}
		}

		override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
			tvIsLive = false
		}

		override fun onDeviceInfoChanged(deviceInfo: DeviceInfo) {
			tvIsLive = false
			bringTvToLive()
		}

		override fun onPlaybackStateChanged(playbackState: Int) = bringTvToLive()

		private fun bringTvToLive() {
			if (tvIsLive || !player.isCasting || player.playbackState != Player.STATE_READY) return
			tvIsLive = true
			player.seekToLive(this@PlaybackService)
		}

		override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
			val now = SystemClock.elapsedRealtime()
			if (!playWhenReady) {
				pausedAt = now
				return
			}
			if (pausedAt?.let { now - it > STALE_PAUSE_MS } == true) player.seekToLive(this@PlaybackService)
			pausedAt = null
		}

		override fun onPlayerError(error: PlaybackException) {
			if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
				player.seekToDefaultPosition()
				player.prepare()
				return
			}
			retry?.cancel()
			retry = scope.launch {
				delay(retryDelay)
				retryDelay = (retryDelay * 2).coerceAtMost(MAX_RETRY_MS)
				if (player.playWhenReady && player.playbackState == Player.STATE_IDLE) {
					player.seekToDefaultPosition()
					player.prepare()
				}
			}
		}
	}
}
