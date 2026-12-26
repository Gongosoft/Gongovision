package tv.gongo.app

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class ProfileTest {
	@Test
	fun `reads profiles, also of people without a banner`() {
		val json = """[{"logo":"https://a/logo.png","banner":null,"createdAt":"2024-01-01T11:14:02.294995Z"}]"""
		assertEquals(Profile("https://a/logo.png", null, Instant.parse("2024-01-01T11:14:02.294995Z")), Profiles.parse(json))
	}

	@Test
	fun `someone who doesn't exist has none`() {
		assertNull(Profiles.parse("[]"))
		assertNull(Profiles.parse("oops"))
	}
}
