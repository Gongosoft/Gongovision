package tv.gongo.app

import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Intent
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import androidx.media3.common.DeviceInfo
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.session.MediaSessionService
import androidx.media3.ui.PlayerView
import androidx.mediarouter.media.MediaRouter
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaMetadata
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.android.controller.ServiceController
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowDialog
import org.robolectric.util.ReflectionHelpers

/** runs the whole app on a simulated Android without a network, so it doesn't matter whether the stream is live */
@RunWith(RobolectricTestRunner::class)
class MainActivityTest {
	private val network = ProxySelector.getDefault()
	private val scope = MainScope()
	private lateinit var service: ServiceController<PlaybackService>
	private lateinit var activity: ActivityController<MainActivity>

	@Before
	fun start() {
		ProxySelector.setDefault(NoNetwork)
		val app = RuntimeEnvironment.getApplication()
		// connecting to services is up to the test
		service = Robolectric.buildService(PlaybackService::class.java).create()
		val binder = service.get().onBind(Intent(MediaSessionService.SERVICE_INTERFACE))
		shadowOf(app).setComponentNameAndServiceForBindService(ComponentName(app, PlaybackService::class.java), binder)
		activity = Robolectric.buildActivity(MainActivity::class.java).setup()
	}

	@After
	fun stop() {
		scope.cancel()
		activity.pause().stop().destroy()
		service.destroy()
		// outlives the simulated Android, which the next test gets a new one of
		shadowOf(Looper.getMainLooper()).idle()
		MediaRouter.resetGlobalRouter()
		ProxySelector.setDefault(network)
	}

	@Test
	@Config(sdk = [35], qualifiers = "w411dp-h850dp-port")
	fun `portrait has chat under the video`() {
		assertEquals(find<PlayerView>().bottomOnScreen(), find<ChatView>().topOnScreen())
	}

	@Test
	@Config(sdk = [35], qualifiers = "w850dp-h411dp-land")
	fun `landscape has chat beside the video`() {
		assertEquals(find<PlayerView>().topOnScreen(), find<ChatView>().topOnScreen())
		assertTrue(find<ChatView>().left > 0)
	}

	@Test
	@Config(sdk = [26, 35])
	fun `says when the stream can't be reached, also after coming back`() {
		waitForText("Can't reach the stream")
		activity.pause().stop().start().resume()
		waitForText("Can't reach the stream")
		waitForText("Connecting...")
	}

	@Test
	@Config(sdk = [26, 35])
	fun `shows the offline art instead of saying so`() {
		waitForText("Can't reach the stream")
		val art = views().first { it is ImageView && it.contentDescription == "Stream is offline" } as ImageView
		assertFalse(art.isShown)

		ReflectionHelpers.setField(activity.get(), "status", StreamStatus(online = false, viewers = 0, startedAt = null))
		ReflectionHelpers.callInstanceMethod<Unit>(activity.get(), "updateOverlay")
		assertTrue(art.isShown)
		assertFalse(views().any { it is TextView && it.isShown && it.text.toString() == "Stream is offline" })
	}

	@Test
	@Config(sdk = [26, 35])
	fun `the video comes back at full quality after leaving the app`() {
		val view = find<PlayerView>()
		waitFor("the video") { view.player != null }
		activity.pause().stop()
		assertNull(view.player)
		activity.start().resume()
		assertNotNull(view.player)
		assertFalse(view.player!!.trackSelectionParameters.forceLowestBitrate)
	}

	@Test
	@Config(sdk = [35])
	fun `settings turn low latency on and off, and set the sleep timer`() {
		choose("Low Latency")
		assertTrue(LowLatency.enabled)
		choose("Low Latency")
		assertFalse(LowLatency.enabled)

		choose("Sleep Timer")
		tapInSheet("30 minutes")
		assertEquals(30, SleepTimer.minutesLeft)
	}

	@Test
	@Config(sdk = [26, 35])
	fun `menus close when leaving the app, or they'd cover the video in PiP`() {
		openSettings()
		val menu = ShadowDialog.getLatestDialog()
		assertTrue(menu.isShowing)
		activity.pause()
		assertFalse(menu.isShowing)
		activity.resume()
	}

	@Test
	@Config(sdk = [35])
	fun `unmuting goes back to the volume from before`() {
		val changes = mutableListOf<Int>()
		val slider = VolumeSlider(activity.get(), 40, changes::add)
		views(slider).first { it.contentDescription == "Mute" }.performClick()
		views(slider).first { it.contentDescription == "Unmute" }.performClick()
		assertEquals(listOf(0, 40), changes)
	}

	@Test
	@Config(sdk = [26, 35])
	fun `tapping a message opens a menu with what else they said`() {
		val view = showChat(message("1", "ann", "first"), message("2", "bob", "hello"), message("3", "ann", "second"))
		waitFor("the messages") { views(view).any { it is TextView && it.text.endsWith("ann: second") } }
		views(view).first { it is TextView && it.text.endsWith("ann: second") }.performClick()

		val menu = ShadowDialog.getLatestDialog()
		fun texts() = views(menu.window!!.decorView).filterIsInstance<TextView>().map { it.text.toString() }.toList()
		waitFor("their messages") { texts().any { it.endsWith("ann: first") } && texts().any { it.endsWith("ann: second") } }
		assertFalse(texts().any { "bob" in it })
		// another one can be picked to copy
		views(menu.window!!.decorView).first { it is TextView && it.text.endsWith("ann: first") }.performClick()
		assertTrue(menu.isShowing)
		tapInSheet("Copy")
		val clipboard = activity.get().getSystemService(ClipboardManager::class.java)
		assertEquals("first", clipboard.primaryClip!!.getItemAt(0).text)
	}

	@Test
	@Config(sdk = [26, 35])
	fun `tapping what a message replies to opens the thread, over chat only`() {
		fun reply(id: String, login: String, text: String, parent: String) = message(
			id, login, text,
			"reply-parent-msg-id=$parent;reply-thread-parent-msg-id=1;reply-parent-user-login=ann;reply-parent-display-name=Ann;reply-parent-msg-body=start"
		)
		// the first message is from before chat was opened
		val view = showChat(reply("2", "bob", "@Ann yes", "1"), message("3", "cat", "other"), reply("4", "dan", "@bob no", "2"))
		waitFor("the messages") { views(view).any { it is TextView && it.text.endsWith("dan: no") } }
		views(view).first { it is TextView && it.text.endsWith("dan: no") }.performClick()

		val thread = views(view).filterIsInstance<ThreadView>().first()
		fun texts() = views(thread).filterIsInstance<TextView>().map { it.text.toString() }.filter { ": " in it }.toList()
		waitFor("the thread") { texts().size == 3 }
		assertEquals("Ann: start", texts()[0])
		assertTrue(texts()[1].endsWith("bob: yes"))
		assertTrue(texts()[2].endsWith("dan: no"))
		assertTrue(view.goBack())
		assertFalse(thread.isShown)
		assertFalse(view.goBack())
	}

	private fun message(id: String, login: String, text: String, tags: String = "") =
		IrcMessage.parse("@id=$id;tmi-sent-ts=$id;$tags :$login!$login@$login PRIVMSG #gongo :$text")!!

	private fun showChat(vararg messages: IrcMessage): ChatView {
		val twitch = Twitch(activity.get())
		val chat = Chat(twitch, activity.get().assets)
		val view = ChatView(activity.get(), scope, chat, twitch, Images(scope))
		activity.get().setContentView(view)
		chat.receive(messages.toList())
		return view
	}

	@Test
	@Config(sdk = [35], qualifiers = "w411dp-h850dp-port")
	fun `casting leaves a bar above chat, until it stops`() = castingLeavesOnlyChat()

	@Test
	@Config(sdk = [35], qualifiers = "w850dp-h411dp-land")
	fun `casting leaves a bar above chat in landscape too`() = castingLeavesOnlyChat()

	private fun castingLeavesOnlyChat() {
		val session = service.get().sessions.first()
		val phone = session.player
		waitForText("Can't reach the stream")
		assertFalse(find<CastBar>().isShown)

		session.player = object : ForwardingPlayer(phone) {
			override fun getDeviceInfo() = DeviceInfo.Builder(DeviceInfo.PLAYBACK_TYPE_REMOTE).build()
		}
		waitFor("the bar") { find<CastBar>().let { it.isShown && it.width > 0 && it.bottomOnScreen() == find<ChatView>().topOnScreen() } }
		assertFalse(find<PlayerControls>().isShown)
		assertEquals(find<CastBar>().width, find<ChatView>().width)

		session.player = phone
		waitFor("the video") { find<PlayerControls>().isShown }
		assertFalse(find<CastBar>().isShown)
	}

	@Test
	@Config(sdk = [35])
	fun `a TV gets the stream without a time that would stand still`() {
		val metadata = NowPlaying.metadata(StreamStatus(true, 1, Instant.now())).build()
		val item = MediaItem.Builder().setUri(Owncast.STREAM).setMimeType(MimeTypes.APPLICATION_M3U8)
			.setLiveConfiguration(MediaItem.LiveConfiguration.Builder().setMaxPlaybackSpeed(1.05f).build())
			.setMediaMetadata(metadata).build()
		val media = CastItems().toMediaQueueItem(item).media!!
		assertEquals(Owncast.STREAM, media.contentUrl)
		assertEquals(MediaInfo.STREAM_TYPE_LIVE, media.streamType)
		assertEquals("Gongo", media.metadata!!.getString(MediaMetadata.KEY_TITLE))
	}

	private fun choose(setting: String) {
		openSettings()
		tapInSheet(setting)
	}

	private fun openSettings() {
		// the player that comes with Media3 has a hidden settings button too
		views(find<PlayerControls>()).first { it.contentDescription == "Settings" }.performClick()
	}

	private fun tapInSheet(text: String) {
		val label = views(ShadowDialog.getLatestDialog().window!!.decorView).first { it is TextView && it.text.toString() == text }
		generateSequence(label) { it.parent as? View }.first(View::hasOnClickListeners).performClick()
	}

	private fun waitForText(text: String) =
		waitFor("\"$text\"") { views().any { it is TextView && it.isShown && it.text.toString() == text } }

	private fun waitFor(what: String, shown: () -> Boolean) {
		repeat(200) {
			shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(20))
			if (shown()) return
			Thread.sleep(20)
		}
		throw AssertionError("$what isn't shown")
	}

	private inline fun <reified T : View> find(): T {
		val view = views().filterIsInstance<T>().firstOrNull()
		assertNotNull(view)
		return view!!
	}

	private fun views(root: View = activity.get().window.decorView): Sequence<View> = sequence {
		yield(root)
		if (root is ViewGroup) for (i in 0 until root.childCount) yieldAll(views(root.getChildAt(i)))
	}

	private fun View.topOnScreen() = IntArray(2).also(::getLocationOnScreen)[1]
	private fun View.bottomOnScreen() = topOnScreen() + height

	private object NoNetwork : ProxySelector() {
		override fun select(uri: URI): List<Proxy> {
			val type = if (uri.scheme == "socket") Proxy.Type.SOCKS else Proxy.Type.HTTP
			// nothing listens there
			return listOf(Proxy(type, InetSocketAddress("127.0.0.1", 9)))
		}

		override fun connectFailed(uri: URI, address: SocketAddress, error: IOException) = Unit
	}
}
