# Emotes

Chatting with emotes from [7TV](https://7tv.app) and [BetterTTV](https://betterttv.com) requires some additional setup.

## Desktop

### Browser

Use [FrankerFaceZ (FFZ)](https://www.frankerfacez.com). It can load 7TV and BTTV emotes too, so remove those extensions if you have them. They all modify the same chat and [break each other](https://github.com/FrankerFaceZ/FrankerFaceZ/issues/1349).

1. Install FFZ, if you have a userscript manager like [Violentmonkey](https://violentmonkey.github.io), then install the [userscript](https://cdn2.frankerfacez.com/script/ffz_injector.user.js). Otherwise use the [Firefox](https://addons.mozilla.org/firefox/addon/frankerfacez) or [Chromium](https://chromewebstore.google.com/detail/frankerfacez/fadndhdgpmmaapbmfcknlfgcflmmmieb) extensions.
2. Open [FFZ's add-on settings](https://www.twitch.tv/popout/frankerfacez/chat?ffz-settings=add_ons).

    :::{dropdown} Screenshot
    ![FFZ's add-on settings with 7TV Emotes and BetterTTV Emotes enabled](/_static/images/emotes/ffz-addons.avif)
    :::

3. Enable **7TV Emotes** and **BetterTTV Emotes**.
4. Refresh gongo.tv

If some 7TV emotes are still missing, tick **Show unlisted emotes** under [**Add-Ons → 7TV Emotes**](https://www.twitch.tv/popout/frankerfacez/chat?ffz-settings=add_ons.7tv_emotes)

:::{dropdown} Screenshot
![Show unlisted emotes ticked under Emote Visibility](/_static/images/emotes/ffz-emote-visibility.avif)
:::

If emotes work on Twitch but not on gongo.tv, your browser is keeping FFZ's settings separate for each site. Back them up in [**Data Management → Backup and Restore**](https://www.twitch.tv/popout/frankerfacez/chat?ffz-settings=data_management.backup_and_restore), then switch [**Data Management → Storage**](https://www.twitch.tv/popout/frankerfacez/chat?ffz-settings=data_management.storage) **→ Provider** to **Browser Extension Storage** or **User-Script Storage**.

### Chatterino

[Chatterino](https://chatterino.com) is a separate chat app for Windows, macOS and Linux. Log in with Twitch and add the channel `fakesphynx`.

- 7TV, BetterTTV and FFZ emotes work out of the box.
- It's very efficient and lighter than having Twitch chat open in a browser.
- It loads recent messages from [recent-messages.robotty.de](https://recent-messages.robotty.de).
- You can have several chats side by side.
- [etc.](https://wiki.chatterino.com)

If some 7TV emotes are missing, tick **Show unlisted 7TV emotes** in its settings.

## Android

### Gongo for Android

For the best experience install the [native Gongo app](/apps/android.md).

[![Get it on Obtainium](/_static/images/obtainium.avif){w=200px}](https://apps.obtainium.imranr.dev/redirect.html?r=obtainium://add/https://github.com/Gongosoft/Gongovision)

### DankChat

[DankChat](https://github.com/flex3r/DankChat) is a great Twitch chat client. Get it from [F-Droid](https://f-droid.org/packages/com.flxrs.dankchat) or [Google Play](https://play.google.com/store/apps/details?id=com.flxrs.dankchat) and add the channel `fakesphynx`.

### FFZ in a mobile browser

Firefox-based browsers like [IronFox](https://ironfoxoss.org) can run extensions, so FFZ works on gongo.tv itself.

1. In IronFox, turn on **IronFox → IronFox settings → Security → Allow installation of add-ons**. Regular Firefox doesn't need this.
2. Install [Violentmonkey](https://addons.mozilla.org/android/addon/violentmonkey), then the [userscript](https://cdn2.frankerfacez.com/script/ffz_injector.user.js).
3. Enable the 7TV and BTTV add-ons [as on desktop](#desktop). If Twitch sends you to its mobile site, switch the browser to **Desktop site**.

## iOS

Install [Chatsen](https://apps.apple.com/app/chatsen/id1574037007), log in with Twitch and join `fakesphynx`.

## Download

[gongo.tv/emotes](https://gongo.tv/emotes) is a zip of every channel emote.
