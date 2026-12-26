# Feeds and IPTV

## RSS

- [Stream status](https://gongo.tv/stream/rss), for when streams start and stop
- [Everything](https://gongo.tv/rss/xml) posted on Bluesky, Patreon, Internet Archive etc. also as [a web page](https://gongo.tv/rss/html) or [OPML](https://gongo.tv/rss/opml)

:::{note}
[FreshRSS](https://www.freshrss.org) and [ReadYou](https://github.com/ReadYouApp/ReadYou) are both great!
:::

## IPTV

| URL                             |                                            |
| ------------------------------- | ------------------------------------------ |
| `https://gongo.tv/stream/m3u8`  | Stream                                     |
| `https://gongo.tv/stream/m3u`   | Playlist                                   |
| `https://gongo.tv/stream/xmltv` | [TV program listing](./stream.md#tv-guide) |

Media players like VLC or mpv can open the first one directly.  
IPTV apps usually want the other two.

## Calendar

[Subscribe](webcal://gongo.tv/schedule.ics), or add `https://gongo.tv/schedule.ics` to your calendar app.  
It's a mirror of the old [Twitch schedule endpoint](https://api.twitch.tv/helix/schedule/icalendar?broadcaster_id=46531815).

## Bluesky

[Gongsky](https://bsky.app/profile/did:plc:ibqk5xejzve3ujnel46z5snh/feed/gongo) is a custom feed you can pin.
