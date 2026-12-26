package tv.gongo.app

import org.junit.Assert.assertEquals
import org.junit.Test

class LowLatencyTest {
	@Test
	fun `only playlists of pieces say how far behind to play`() {
		val pieces = "#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-TARGETDURATION:3\n#EXTINF:3.000000,\na.ts\n"
		assertEquals(
			"#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-SERVER-CONTROL:HOLD-BACK=6\n#EXT-X-TARGETDURATION:3\n#EXTINF:3.000000,\na.ts\n",
			LowLatency.edit(pieces)
		)
		val qualities = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=409024\na.m3u8\n"
		assertEquals(qualities, LowLatency.edit(qualities))
	}
}
