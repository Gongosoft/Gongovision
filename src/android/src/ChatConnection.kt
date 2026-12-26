package tv.gongo.app

import java.io.IOException
import java.net.InetSocketAddress
import java.security.SecureRandom
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.channels.trySendBlocking
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch

private const val HOST = "irc.chat.twitch.tv"
private const val PORT = 6697
private const val PING_MS = 45_000L

/** nothing for this long, not even the reply to a ping, means the connection is dead */
private const val SILENCE_MS = 60_000

/**
 * A channel's chat, read without logging in (sending goes through [Twitch]).
 * Fails with an [IOException] when the connection is lost.
 */
fun chatMessages(channel: String): Flow<IrcMessage> = callbackFlow {
	val socket = connect()
	val output = socket.outputStream

	fun send(line: String) {
		synchronized(output) {
			output.write("$line\r\n".encodeToByteArray())
			output.flush()
		}
	}

	launch {
		try {
			send("CAP REQ :twitch.tv/tags twitch.tv/commands")
			send("NICK justinfan${10_000 + SecureRandom().nextInt(80_000)}")
			send("JOIN #$channel")
			val reader = socket.inputStream.bufferedReader()
			while (true) {
				val message = IrcMessage.parse(reader.readLine() ?: throw IOException("closed")) ?: continue
				when (message.command) {
					"PING" -> send("PONG :${message.params.lastOrNull().orEmpty()}")
					"RECONNECT" -> throw IOException("asked to reconnect")
					else -> trySendBlocking(message)
				}
			}
		} catch (e: IOException) {
			close(e)
		}
	}
	launch {
		try {
			while (true) {
				delay(PING_MS)
				send("PING :gongo")
			}
		} catch (e: IOException) {
			close(e)
		}
	}
	// also what stops the blocking read above
	awaitClose { closeQuietly(socket) }
}.buffer(Channel.UNLIMITED).flowOn(Dispatchers.IO)

private fun connect(): SSLSocket {
	val socket = SSLSocketFactory.getDefault().createSocket() as SSLSocket
	try {
		socket.soTimeout = SILENCE_MS
		// plain sockets don't check the certificate's name unless told to
		socket.sslParameters = socket.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" }
		socket.connect(InetSocketAddress(HOST, PORT), 10_000)
		socket.startHandshake()
		return socket
	} catch (e: IOException) {
		closeQuietly(socket)
		throw e
	}
}

private fun closeQuietly(socket: SSLSocket) {
	try {
		socket.close()
	} catch (_: IOException) {
		// already gone
	}
}
