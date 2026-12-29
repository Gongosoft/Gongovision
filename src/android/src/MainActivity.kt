@file:OptIn(UnstableApi::class)

package tv.gongo.app

import android.app.PictureInPictureParams
import android.content.ComponentName
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Rect
import android.net.http.HttpResponseCache
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.isVisible
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.media3.common.C
import androidx.media3.common.DeviceInfo
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.media3.ui.PlayerView
import com.google.common.util.concurrent.ListenableFuture
import java.io.File
import java.io.IOException
import java.util.concurrent.ExecutionException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val POLL_INTERVAL_MS = 15_000L

/** how long the app is hidden before it drops to the smallest video, so quick switches don't rebuffer */
private const val DATA_SAVER_DELAY_MS = 30_000L

private const val MAX_HEIGHT = "maxHeight"
private const val LOW_LATENCY = "lowLatency"
private const val VOLUME = "volume"
private const val IMAGE_CACHE_BYTES = 100L * 1024 * 1024

class MainActivity : ComponentActivity() {
	private lateinit var root: LinearLayout
	private lateinit var video: FrameLayout
	private lateinit var playerView: PlayerView
	private lateinit var offlineArt: ImageView
	private lateinit var controls: PlayerControls
	private lateinit var castBar: CastBar
	private lateinit var chatView: ChatView
	private lateinit var chat: Chat
	private lateinit var twitch: Twitch
	private lateinit var casting: Casting

	private lateinit var controllerFuture: ListenableFuture<MediaController>
	private var controller: MediaController? = null
	private var status: StreamStatus? = null
	private var loaded = false
	private var fullscreen = false
	private var dataSaver: Job? = null

	/** the lifecycle's own state only says so after [onStart] */
	private var started = false

	/** phones with little memory don't have PiP, and some crash when it's set up anyway */
	private val hasPip by lazy { packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) }

	/** tallest video to play, null for automatic */
	private var maxHeight: Int?
		get() = getPreferences(MODE_PRIVATE).getInt(MAX_HEIGHT, 0).takeIf { it > 0 }
		set(value) = getPreferences(MODE_PRIVATE).edit { putInt(MAX_HEIGHT, value ?: 0) }

	/** the app's own volume in percent, on top of the phone's */
	private var volume: Int
		get() = getPreferences(MODE_PRIVATE).getInt(VOLUME, 100)
		set(value) {
			controller?.volume = value / 100f
			getPreferences(MODE_PRIVATE).edit { putInt(VOLUME, value) }
		}

	private var lowLatency: Boolean
		get() = LowLatency.enabled
		set(value) {
			LowLatency.enabled = value
			getPreferences(MODE_PRIVATE).edit { putBoolean(LOW_LATENCY, value) }
		}

	private val playerListener = object : Player.Listener {
		override fun onIsPlayingChanged(isPlaying: Boolean) {
			if (isPlaying && controller?.isCasting != true) {
				window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
			} else {
				window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
			}
			updatePip()
			updateOverlay()
		}

		override fun onDeviceInfoChanged(deviceInfo: DeviceInfo) = updateDevice()
	}

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		WindowCompat.setDecorFitsSystemWindows(window, false)
		LowLatency.enabled = getPreferences(MODE_PRIVATE).getBoolean(LOW_LATENCY, false)
		installImageCache()
		twitch = Twitch(this)
		chat = Chat(twitch, assets)
		casting = Casting(this, ::updateOverlay)
		createViews()

		onBackPressedDispatcher.addCallback(this) {
			when {
				fullscreen -> setFullscreen(false)
				chatView.goBack() -> Unit
				else -> moveTaskToBack(true)
			}
		}

		connect()
		lifecycleScope.launch {
			repeatOnLifecycle(Lifecycle.State.STARTED) {
				launch { chat.run() }
				while (true) {
					refresh()
					delay(POLL_INTERVAL_MS)
				}
			}
		}
	}

	private fun createViews() {
		playerView = PlayerView(this).apply {
			useController = false
			// PiP animates out of wherever the picture is
			videoSurfaceView?.addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> updatePip() }
		}
		offlineArt = ImageView(this).apply {
			setImageResource(R.drawable.offline)
			contentDescription = getString(R.string.offline)
			// see-through in places, and the last frame may still be behind it
			setBackgroundColor(Color.BLACK)
		}
		controls = PlayerControls(this, ::showSettings, ::reload, ::showVolume, ::showCasting) { setFullscreen(!fullscreen) }
		video = FrameLayout(this).apply {
			addView(playerView, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
			addView(offlineArt, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
			addView(controls, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
		}
		castBar = CastBar(this, ::showVolume, ::showSettings, casting::end)
		chatView = ChatView(this, lifecycleScope, chat, twitch, Images(lifecycleScope))
		root = LinearLayout(this).apply {
			setBackgroundColor(Color.BLACK)
			addView(castBar, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT))
			addView(video)
			addView(chatView)
		}
		setContentView(root)

		// keeps the chat input above the keyboard and everything clear of the system bars
		ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
			val bars = insets.getInsets(
				WindowInsetsCompat.Type.systemBars() or
					WindowInsetsCompat.Type.displayCutout() or
					WindowInsetsCompat.Type.ime()
			)
			view.setPadding(bars.left, bars.top, bars.right, 0)
			chatView.setBottomInset(bars.bottom)
			WindowInsetsCompat.CONSUMED
		}

		applyLayout()
		updateOverlay()
	}

	/** stays connected while stopped: closing the PiP window stops the activity before saying so */
	private fun connect() {
		val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
		controllerFuture = MediaController.Builder(this, token).buildAsync()
		controllerFuture.addListener({
			// destroyed before it connected
			if (controllerFuture.isCancelled) return@addListener
			val connected = try {
				controllerFuture.get()
			} catch (_: ExecutionException) {
				return@addListener
			}
			controller = connected
			controls.player = connected
			castBar.player = connected
			connected.addListener(playerListener)
			updateDevice()
			playIfLive()
		}, ContextCompat.getMainExecutor(this))
	}

	override fun onStart() {
		super.onStart()
		started = true
		dataSaver?.cancel()
		casting.start()
		updateDevice()
	}

	override fun onStop() {
		started = false
		casting.stop()
		playerView.player = null
		dataSaver = lifecycleScope.launch {
			delay(DATA_SAVER_DELAY_MS)
			applyQuality(hidden = true)
		}
		super.onStop()
	}

	override fun onDestroy() {
		controls.player = null
		castBar.player = null
		controller?.removeListener(playerListener)
		controller = null
		MediaController.releaseFuture(controllerFuture)
		super.onDestroy()
	}

	/** after switching between this phone and a TV, which each have their own settings */
	private fun updateDevice() {
		val player = controller ?: return
		// set again even if it's the same, as the video has to be connected again
		playerView.player = null
		if (started && !player.isCasting) playerView.player = player
		player.volume = volume / 100f
		applyQuality(hidden = !started)
		playerListener.onIsPlayingChanged(player.isPlaying)
		// there's no video to fill the screen with
		if (player.isCasting) setFullscreen(false)
		applyLayout()
	}

	private fun showCasting() = casting.choose(Sheet(this, getString(R.string.cast)))

	/** emotes and badges never change, so they're only downloaded once */
	private fun installImageCache() {
		if (HttpResponseCache.getInstalled() != null) return
		try {
			HttpResponseCache.install(File(cacheDir, "images"), IMAGE_CACHE_BYTES)
		} catch (_: IOException) {
			// works without, only slower
		}
	}

	private suspend fun refresh() {
		val latest = Owncast.status()
		status = latest
		loaded = true
		if (latest != null) controls.status = latest
		updateOverlay()
		playIfLive()
	}

	/** starts a player that has nothing to play, or whose stream ended; a pause is left alone */
	private fun playIfLive() {
		val player = controller ?: return
		val live = status?.takeIf { it.online } ?: return
		val fresh = player.mediaItemCount == 0
		val stopped = player.playbackState == Player.STATE_IDLE || player.playbackState == Player.STATE_ENDED
		if (!fresh && !(stopped && player.playWhenReady)) return
		load(player, live)
		player.play()
	}

	/** starts over from live, for when it's stuck or behind */
	private fun reload() {
		val player = controller
		val live = status?.takeIf { it.online }
		if (player != null && live != null) {
			load(player, live)
			player.play()
		}
		lifecycleScope.launch { refresh() }
	}

	private fun load(player: Player, live: StreamStatus) {
		// speeds up slightly to get back to live after buffering
		val catchUp = MediaItem.LiveConfiguration.Builder().setMaxPlaybackSpeed(1.05f).build()
		val item = MediaItem.Builder()
			.setUri(Owncast.STREAM)
			// TVs don't work it out themselves
			.setMimeType(MimeTypes.APPLICATION_M3U8)
			.setMediaMetadata(NowPlaying.metadata(live).build())
			.setLiveConfiguration(catchUp)
			.build()
		player.setMediaItem(item)
		player.prepare()
	}

	private fun applyQuality(hidden: Boolean) {
		val player = controller ?: return
		player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
			.setMaxVideoSize(Int.MAX_VALUE, maxHeight ?: Int.MAX_VALUE)
			.setForceLowestBitrate(hidden)
			.build()
	}

	private fun videoHeights(): List<Int> {
		val groups = controller?.currentTracks?.groups.orEmpty().filter { it.type == C.TRACK_TYPE_VIDEO }
		return groups
			.flatMap { group -> List(group.length) { group.getTrackFormat(it).height } }
			.filter { it > 0 }
			.distinct()
			.sortedDescending()
	}

	private fun showSettings() {
		val sheet = Sheet(this, getString(R.string.settings))
		if (videoHeights().isNotEmpty()) {
			sheet.add(getString(R.string.quality), R.drawable.quality, qualityName(maxHeight)) { showQualities() }
		}
		if (controller?.isCasting != true) sheet.add(
			getString(R.string.low_latency),
			R.drawable.low_latency,
			getString(if (lowLatency) R.string.on else R.string.off),
			checked = lowLatency
		) {
			lowLatency = !lowLatency
			val live = status?.takeIf { it.online }
			val player = controller
			if (live != null && player != null) load(player, live)
		}
		val sleep = SleepTimer.minutesLeft?.let { getString(R.string.sleep_left, it) } ?: getString(R.string.off)
		sheet.add(getString(R.string.sleep_timer), R.drawable.sleep, sleep) { showSleepTimes() }
		twitch.account.value?.let { account ->
			sheet.add(getString(R.string.log_out), R.drawable.log_out, account.login) {
				lifecycleScope.launch { twitch.logOut() }
			}
		}
		sheet.show()
	}

	private fun showVolume() {
		val sheet = Sheet(this, getString(R.string.volume))
		sheet.add(VolumeSlider(this, volume) { volume = it })
		sheet.show()
	}

	private fun qualityName(height: Int?): String =
		height?.let { getString(R.string.quality_height, it) } ?: getString(R.string.quality_auto)

	private fun showQualities() {
		val sheet = Sheet(this, getString(R.string.quality))
		for (height in listOf<Int?>(null) + videoHeights()) {
			sheet.add(qualityName(height), checked = height == maxHeight) {
				maxHeight = height
				applyQuality(hidden = false)
			}
		}
		sheet.show()
	}

	private fun showSleepTimes() {
		val sheet = Sheet(this, getString(R.string.sleep_timer))
		sheet.add(getString(R.string.off), checked = SleepTimer.minutesLeft == null) { SleepTimer.cancel() }
		for (minutes in SleepTimer.MINUTES) {
			sheet.add(getString(R.string.sleep_minutes, minutes)) { SleepTimer.start(minutes) }
		}
		sheet.show()
	}

	private val playsHere: Boolean
		get() = controller?.let { it.isPlaying && !it.isCasting } == true

	private fun pipParams(): PictureInPictureParams {
		val params = PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9))
		val bounds = Rect()
		if (playerView.videoSurfaceView?.getGlobalVisibleRect(bounds) == true) params.setSourceRectHint(bounds)
		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
			params.setAutoEnterEnabled(playsHere)
		}
		return params.build()
	}

	private fun updatePip() {
		if (hasPip && !isInPictureInPictureMode) setPictureInPictureParams(pipParams())
	}

	override fun onUserLeaveHint() {
		super.onUserLeaveHint()
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && hasPip && playsHere) {
			enterPictureInPictureMode(pipParams())
		}
	}

	override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
		super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
		// closing the PiP window (rather than expanding it) should stop the sound
		if (!isInPictureInPictureMode && !started) controller?.pause()
		applyLayout()
		updateOverlay()
		updatePip()
	}

	override fun onConfigurationChanged(newConfig: Configuration) {
		super.onConfigurationChanged(newConfig)
		applyLayout()
	}

	/** fullscreen hides chat, and turns a phone held upright */
	private fun setFullscreen(enabled: Boolean) {
		if (fullscreen == enabled) return
		fullscreen = enabled
		controls.fullscreen = enabled
		requestedOrientation = if (enabled) {
			ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
		} else {
			ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
		}
		applyLayout()
	}

	/** controls over the video, or why there's nothing playing */
	private fun updateOverlay() {
		val pip = isInPictureInPictureMode
		val nothingOn = status?.online != true && controller?.isPlaying != true
		val offline = nothingOn && loaded && status != null
		offlineArt.isVisible = offline
		controls.isVisible = !pip
		controls.messageHidden = offline
		controls.message = when {
			!nothingOn -> null
			!loaded -> getString(R.string.connecting)
			status == null -> getString(R.string.unreachable)
			else -> getString(R.string.offline)
		}
		controls.canCast = casting.available
		if (controller?.isCasting == true) {
			castBar.title = controls.message ?: casting.device ?: "TV"
		}
	}

	/** portrait stacks chat under the video, landscape puts it alongside, PiP and fullscreen hide it, and casting leaves only chat */
	private fun applyLayout() {
		val videoOnly = isInPictureInPictureMode || fullscreen
		val landscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
		val chatOnly = controller?.isCasting == true && !videoOnly
		chatView.isVisible = !videoOnly
		video.isVisible = !chatOnly
		castBar.isVisible = chatOnly

		val bars = WindowInsetsControllerCompat(window, root)
		bars.isAppearanceLightStatusBars = false
		bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
		if (landscape || fullscreen) {
			bars.hide(WindowInsetsCompat.Type.systemBars())
		} else {
			bars.show(WindowInsetsCompat.Type.systemBars())
		}

		root.orientation = if (landscape && !chatOnly) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
		if (videoOnly) {
			video.layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT)
		} else if (landscape && !chatOnly) {
			video.layoutParams = LinearLayout.LayoutParams(0, MATCH_PARENT, 7f)
			chatView.layoutParams = LinearLayout.LayoutParams(0, MATCH_PARENT, 3f)
		} else {
			val height = resources.displayMetrics.widthPixels * 9 / 16
			video.layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, height)
			chatView.layoutParams = LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f)
		}
	}
}
