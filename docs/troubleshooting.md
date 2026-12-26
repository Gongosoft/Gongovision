# Troubleshooting

Check [status.gongo.tv](https://status.gongo.tv) first, then try a private window. If it works there, one of your extensions is the problem.

## Stream

### Audio desync / buffering

Turn off **Low Latency** in the player's settings. Or try a lower **Quality**.

### It says OFFLINE but the stream is on

Refresh.

## Chat

### Can't login / have to login constantly

Your browser is blocking Twitch's cookies on gongo.tv. Either use [chat in its own window](https://gongo.tv/stream/chat), or allow third-party cookies for gongo.tv by adding a tracking protection override. Use the shield icon in your address bar.

![Firefox Enhanced Tracking Protection](/_static/images/enhanced-tracking-protection.avif)

### Chat disappeared

You dragged the divider to the edge. Click the edge of the video to bring it back, or refresh.

## Notifications

### Push

#### Notifications blocked

Click the icon left of the address, allow notifications and refresh.

#### Notifications unsupported

Private windows often can't do notifications. On iOS, [install the website](apps/website.md) first.

#### Fails in Brave

Turn on **Use Google services for push messaging** in `brave://settings/privacy` and restart Brave.

### Emails

Look in spam for [notifications@gongo.tv](mailto:notifications@gongo.tv). Nothing is sent until you've clicked the ![picBust](/_static/images/emotes/picBust.webp){.emote} in the confirmation email. Enter your address again to get a new one.
