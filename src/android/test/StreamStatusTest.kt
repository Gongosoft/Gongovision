package tv.gongo.app

import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Test

class StreamStatusTest {
	@Test
	fun `uptime looks like the website's`() {
		val status = StreamStatus(online = true, viewers = 1, startedAt = Instant.ofEpochSecond(1000))
		assertEquals("0:00:09", status.uptime(Instant.ofEpochSecond(1009)))
		assertEquals("26:01:05", status.uptime(Instant.ofEpochSecond(1000 + 26 * 3600 + 65)))
		// a phone whose clock is behind
		assertEquals("0:00:00", status.uptime(Instant.ofEpochSecond(990)))
	}
}
