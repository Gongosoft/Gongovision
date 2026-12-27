# Gongo for Android

The stream (Media3) with native Twitch chat, modelled after [DankChat](https://github.com/flex3r/DankChat).

- Chat is read over Twitch IRC without logging in, with recent messages from [recent-messages.robotty.de](https://recent-messages.robotty.de).
- Emotes come from Twitch, 7TV, BetterTTV and FrankerFaceZ. `assets/badges.json` links to the website's list of badges; subscriber and founder badges are hidden.
- Profile pictures and banners come from [IVR](https://api.ivr.fi), as Twitch only gives banners to its own apps.
- Casting uses Google's standard receiver, and needs Google Play services on the phone. Without them there's just no cast button.
- `CHANNEL` in `src/Chat.kt` picks whose chat it is: the stream's, or one for testing.
- Logging in is only for sending. It uses Twitch's device code flow with `CLIENT_ID` in `src/Twitch.kt`, whose app must have the Client Type **Public** for logins to last.

Built with [Kotlin Toolchain](https://kotlin-toolchain.org/latest/); everything is configured in `module.yaml`. The `kotlin` script downloads what it needs, including a JDK. It uses the Android SDK at `ANDROID_HOME`, or `~/Android/Sdk` without it.

```bash
./kotlin build            # debug APK
./kotlin run              # install and start on a connected phone
./kotlin test             # after a build, which it takes the resources from
./lint.sh                 # Android's lint, also after a build
./kotlin build -v release # smaller, for sharing; needs a signing key
```

The APKs are `build/tasks/_android_buildAndroidDebug/gradle-project-debug.apk` and `build/tasks/_android_buildAndroidRelease/gradle-project-release.apk`.

## Releasing

1. Raise `versionCode` and `versionName` in `module.yaml`, and check that `CHANNEL` in `src/Chat.kt` is `STREAM`.
2. Commit that, then push a tag with the same version:

```bash
git tag -as android-vX.X.X -m "Gongo for Android X.X.X"
git push origin main android-vX.X.X
```

[The workflow](../../.github/workflows/publish-android.yml) tests and signs it, and publishes `gongo.apk` as a GitHub release.  
The latest release is available at https://github.com/Gongosoft/Gongovision/releases/latest/download/gongo.apk
