package tv.gongo.app

import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BadgesTest {
	@Test
	fun `subscriber and founder badges are hidden`() {
		val badges = Badges.load(RuntimeEnvironment.getApplication().assets)
		assertNotNull(badges.url("moderator", "1"))
		assertNull(badges.url("subscriber", "0"))
		assertNull(badges.url("founder", "0"))
	}
}
