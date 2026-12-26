package tv.gongo.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatParserTest {
	private val clap = Emote("Clap", "clap")
	private val rain = Emote("RainTime", "rain", overlay = true)
	private val wide = Emote("ffzW", "wide", modifier = true)
	private val parser = ChatParser(
		emotes = listOf(clap, rain, wide).associateBy(Emote::name),
		badge = { id, version -> "$id-$version" },
		me = "gongo"
	)

	private fun parse(text: String, tags: String = ""): ChatLine {
		val line = "@id=1;display-name=Someone;tmi-sent-ts=5;$tags :someone!someone@someone.tmi.twitch.tv PRIVMSG #chan :$text"
		return parser.parse(IrcMessage.parse(line)!!)!!
	}

	@Test
	fun `reads who said it`() {
		val line = parse("hello", "color=#6421A7;badges=subscriber/12,turbo/1")
		assertEquals("someone", line.login)
		assertEquals("Someone", line.name)
		assertEquals(0xFF6421A7.toInt(), line.color)
		assertEquals(listOf("subscriber-12", "turbo-1"), line.badges)
		assertEquals(listOf(Part.Text("hello")), line.parts)
	}

	@Test
	fun `tag values are unescaped`() {
		assertEquals("a b;c\\", IrcMessage.parse("@x=a\\sb\\:c\\\\ PING")!!.tag("x"))
	}

	@Test
	fun `Twitch emotes are found after an emoji`() {
		// positions count the emoji as one, it's two UTF-16 units
		val line = parse("😀 Kappa yes", "emotes=25:2-6")
		assertEquals(
			listOf(Part.Text("😀 "), Part.EmoteStack(twitchEmote("25", "Kappa")), Part.Text(" yes")),
			line.parts
		)
	}

	@Test
	fun `emote positions outside the message are ignored`() {
		assertEquals(listOf(Part.Text("hi")), parse("hi", "emotes=25:0-9/26:x-y").parts)
	}

	@Test
	fun `overlays go on the emote before them`() {
		assertEquals(listOf(Part.EmoteStack(clap, listOf(rain))), parse("Clap RainTime").parts.filter { it != Part.Text(" ") })
		assertEquals(listOf(Part.EmoteStack(rain)), parse("RainTime").parts)
		assertEquals(
			listOf(Part.EmoteStack(clap), Part.Text(" and "), Part.EmoteStack(rain)),
			parse("Clap and RainTime").parts
		)
	}

	@Test
	fun `modifiers are hidden next to emotes and words otherwise`() {
		assertFalse(parse("Clap ffzW").parts.any { it is Part.Text && "ffzW" in it.text })
		assertEquals("just ffzW", (parse("just ffzW").parts.single() as Part.Text).text.replace("  ", " "))
	}

	@Test
	fun `replies drop the repeated name`() {
		val tags = "reply-thread-parent-msg-id=1;reply-parent-msg-id=2;reply-parent-display-name=Other;reply-parent-msg-body=what\\sis;reply-parent-user-login=other"
		val line = parse("@Other it is", tags)
		assertEquals(Reply("Other", "what is", parent = "2", thread = "1"), line.reply)
		assertEquals(listOf(Part.Text("it is")), line.parts)
		assertFalse(line.highlighted)
	}

	@Test
	fun `mentions of the user are highlighted`() {
		assertTrue(parse("hey @Gongo, hi").highlighted)
		assertTrue(parse("hey", "reply-parent-msg-id=2;reply-parent-user-login=gongo").highlighted)
		assertFalse(parse("gongos").highlighted)
	}

	@Test
	fun `links need a scheme or a known ending`() {
		assertEquals(Part.Link("gongo.tv/vods", "https://gongo.tv/vods"), parse("gongo.tv/vods").parts.single())
		assertEquals(Part.Link("https://a.example/x", "https://a.example/x"), parse("https://a.example/x").parts.single())
		assertEquals(Part.Text("ok.then"), parse("ok.then").parts.single())
	}

	@Test
	fun `the character for repeating a message isn't shown`() {
		assertEquals(parse("Clap").parts, parse("Clap $INVISIBLE").parts)
	}

	@Test
	fun `chat limits are described`() {
		val open = mapOf("subs-only" to "0", "emote-only" to "0", "followers-only" to "-1", "r9k" to "0", "slow" to "0")
		assertEquals(emptyList<String>(), chatLimits(open))
		assertEquals(emptyList<String>(), chatLimits(emptyMap()))
		assertEquals(
			listOf("Subscribers only", "Followers of 10 min only", "Slow, 30s"),
			chatLimits(open + mapOf("subs-only" to "1", "followers-only" to "10", "slow" to "30"))
		)
	}

	@Test
	fun `actions lose their wrapper`() {
		val line = parse("\u0001ACTION waves Kappa\u0001", "emotes=25:6-10")
		assertTrue(line.action)
		assertEquals(listOf(Part.Text("waves "), Part.EmoteStack(twitchEmote("25", "Kappa"))), line.parts)
	}

	@Test
	fun `subscriptions show their notice, single gifts of a batch don't`() {
		val sub = IrcMessage.parse("@id=3;login=someone;msg-id=resub;system-msg=Someone\\ssubscribed :tmi.twitch.tv USERNOTICE #chan :Clap")!!
		assertEquals("Someone subscribed", parser.parse(sub)!!.notice)
		assertEquals(listOf(Part.EmoteStack(clap)), parser.parse(sub)!!.parts)
		val gift = IrcMessage.parse("@id=4;msg-id=subgift;msg-param-community-gift-id=9 :tmi.twitch.tv USERNOTICE #chan")!!
		assertNull(parser.parse(gift))
	}
}
