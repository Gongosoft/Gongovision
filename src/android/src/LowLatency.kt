@file:OptIn(UnstableApi::class)

package tv.gongo.app

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.hls.playlist.DefaultHlsPlaylistParserFactory
import androidx.media3.exoplayer.hls.playlist.HlsMediaPlaylist
import androidx.media3.exoplayer.hls.playlist.HlsMultivariantPlaylist
import androidx.media3.exoplayer.hls.playlist.HlsPlaylist
import androidx.media3.exoplayer.hls.playlist.HlsPlaylistParserFactory
import androidx.media3.exoplayer.upstream.ParsingLoadable
import java.io.InputStream

/**
 * Plays two of the stream's 3 second pieces behind the newest rather than the usual three.
 *
 * A target in the MediaItem would be simpler, but that's relative to the current time, and the stream's own clock
 * is off by seconds. So this adds what a stream would say itself if it wanted to be played closer to live.
 */
object LowLatency : HlsPlaylistParserFactory {
	private const val SECONDS_BEHIND = 6
	private const val BEFORE = "#EXT-X-TARGETDURATION"

	/** set from the activity, applies to playlists loaded from then on */
	@Volatile
	var enabled = false

	private val default = DefaultHlsPlaylistParserFactory()

	override fun createPlaylistParser() = Parser(default.createPlaylistParser())

	override fun createPlaylistParser(multivariant: HlsMultivariantPlaylist, previous: HlsMediaPlaylist?) =
		Parser(default.createPlaylistParser(multivariant, previous))

	fun edit(playlist: String): String =
		playlist.replaceFirst(BEFORE, "#EXT-X-SERVER-CONTROL:HOLD-BACK=$SECONDS_BEHIND\n$BEFORE")

	class Parser(private val parser: ParsingLoadable.Parser<HlsPlaylist>) : ParsingLoadable.Parser<HlsPlaylist> {
		override fun parse(uri: Uri, input: InputStream): HlsPlaylist {
			if (!enabled) return parser.parse(uri, input)
			return parser.parse(uri, edit(input.readBytes().decodeToString()).byteInputStream())
		}
	}
}
