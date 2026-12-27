> [!IMPORTANT]
> Gongo is a 2D side-scrolling platformer where the player goes through levels killing enemies and saving the princess. Each level has amazing hand-picked worlds. On each of the levels, a princess is hidden, which must be rescued and delivered to your castle, cleaning up enemies along the way.

### Features

- [AzuraCast Radio](https://gongo.tv/radio)
- [Bluesky feed](https://github.com/Gongosoft/Gongsky)
- [Clips](https://gongo.tv/clips) and [VODs](https://gongo.tv/vods) (with chat replay, chapters and a searchable show library via [AI Search](https://developers.cloudflare.com/ai-search/)) via [B2](https://backblaze.com/cloud-storage)
- [Congo Bongo](https://gongo.tv/congobongo)
- [Custom stream player](https://gongo.tv/stream) using video.js v10 & hls.js
- daxMug
- [Emote Wall](https://gongo.tv/emotewall) via WebSockets
- [Emotes](https://gongo.tv/emotes) and stream via [R2](https://www.cloudflare.com/products/r2)
- [Documentation](https://docs.gongo.tv) built with [Sphinx](https://en.wikipedia.org/wiki/Sphinx_%28documentation_generator%29)
- [Fingal](https://gongo.tv/fingal)
- [Gongo](https://gongo.tv/gongo)
- [Holomatch](https://gongo.tv/holomatch)
- [M3U](https://gongo.tv/stream/m3u) / [M3U8](https://gongo.tv/stream/m3u8) / [XMLTV](https://gongo.tv/stream/xmltv)
- [Neo Turf Masters](https://gongo.tv/neoturfmasters)
- [Notifications](https://gongo.tv/notifications) via browser / Discord webhooks / email / [RSS](https://gongo.tv/stream/rss)
- [Osmo](https://gongo.tv/osmo)
- [PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps) support
- RSS via [HTML](https://gongo.tv/rss/html) / [OPML](https://gongo.tv/rss/opml) / [XML](https://gongo.tv/rss/xml)
- [Userscript for Twitch](https://gongo.tv/userscripts/gongo-twitch.user.js)
- [Webcal](webcal://gongo.tv/schedule.ics)
- [WebGL background](https://gongo.tv/gongoizer)

### Running Locally

```bash
git clone https://github.com/Gongosoft/Gongovision.git && cd Gongovision
vp install
vp run typegen
vp exec wrangler d1 execute gongo --file src/server/schema.sql
cp .dev.vars.example .dev.vars
sed -ie 's/\/\/ remoteBindings/remoteBindings/g' vite.config.ts
vp run dev
```

<div align='center'>
	<picture>
		<img src='./src/assets/images/emotes/7tv/WatchingStream.avif' alt='WatchingStream' width=42 />
	</picture>
</div>
