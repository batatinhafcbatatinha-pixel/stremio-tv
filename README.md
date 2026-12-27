**English** | [Português (Brasil)](README.pt-BR.md)

# Stremio TV

A Stremio app made only for TVs (Samsung Tizen and LG webOS). It's built around the remote and light enough for old sets; LG webOS 5 runs Chrome 68. It uses the same core and the same account as Stremio, and takes features from the [web fork](https://github.com/batatinhafcbatatinha-pixel/stremio-web) only when they make sense on a TV and don't slow it down.

## X-Ray

![X-Ray on a TV: who is in the scene when you pause](docs/img/xray-tv.jpg)

Pause and you see who is on screen, with photo and character. The faces are compared to the cast photos (TVmaze for series, Wikidata for films), and someone is only named when it's sure. In animation, where there are no faces, it lists the characters mentioned in the recent subtitles and who voices them, with the Brazilian dub when the audio is dubbed.

A recent TV on its own server finds the faces by itself (see [What the TV does alone](#what-the-tv-does-alone)). With the PC server, [stremio-subgen](https://github.com/batatinhafcbatatinha-pixel/stremio-subgen) does it on the PC.

## Watch party

A room with an invite (QR code and a short code), and "Join with a code" in the TV's player. The film plays on each device, from its own account and addons; the room only keeps play, pause and position together and carries the reactions. The cinema room is optional and looks like an Xbox 360 party: the film plays on a screen between curtains, people sit in the seats as their avatars, reactions are on the yellow key, and there's a "My avatar" editor.

The room runs on [stremio-subgen](https://github.com/batatinhafcbatatinha-pixel/stremio-subgen), not on the TV. Everyone has to reach the same one: on a PC at home, or hosted somewhere for people in different houses. Its address goes in Settings › Local service (stremio-subgen).

![Cinema room](docs/img/sala-de-cinema.jpg)

## Streaming server

A torrent does not play by itself: a streaming server downloads the pieces from peers and hands the video to the player. The addon (Torrentio etc.) only finds the sources. In **Settings › Where torrents download** you pick which one to use and can switch any time:

| | TV server | PC server |
| --- | --- | --- |
| Runs | Inside the app, on the TV itself (LG webOS and Samsung Tizen) | On the PC, from [stremio-painel](https://github.com/batatinhafcbatatinha-pixel/stremio-painel) (Streaming) |
| Needs the PC on | No | Yes |
| Scene strip, X-Ray, subtitle timing | Yes, on recent TVs ([details](#what-the-tv-does-alone)) | Yes, with Subgen for X-Ray |
| Converts formats the TV can't play (DTS, 10-bit HEVC on older TVs) | No | Yes |
| Speed | Lower: the TV's CPU and Wi-Fi, limited cache | Higher |

The LG server is ours, in Rust (`webos/server`), built for the TV: it asks another peer again for the piece the player waits on when the first one is slow, keeps only a window of the film on disk and drops what has played. On a 2020 LG (webOS 5) it starts in 10 to 25 s and jumps to the middle of a film in 4 to 10 s.

On LG, select the TV server in **Settings** to choose automatic caching or a disk budget of 200, 500, 1000 or 2000 MB. Automatic uses 60% of free space, between 200 and 2000 MB. Changing the setting restarts the service and clears its temporary cache. The service keeps automatic mode on /tmp to protect TV memory.

On Samsung, the `.wgt` includes a Tizen JavaScript service (`tizen/service.js`) listening on `127.0.0.1:11470`. It uses `torrent-stream`, handles one torrent at a time and evicts old pieces to keep the cache around 48 MiB of RAM by default. Choose 16, 32, 48 or 64 MiB in **Settings › TV torrent cache in memory**. This preference is saved on the TV. Active pieces and in-flight data can use additional memory. Switching to the PC closes the torrent connections. The TV model and firmware must support Tizen Web Services.

For the PC server the address comes filled in with the PC that built the app; if that PC's IP changes, just fix it. Best match takes the chosen server into account: with the TV's, sources that would need converting move down the list, and the learned internet speed is kept apart for each server.

## What the TV does alone

With the TV's own server, a recent Samsung (2023 or newer) or LG does these with no PC. Each one has a switch in **Settings › Playback**, on by default (X-Ray is off on TVs with 1 GB):

| | Switch | How |
| --- | --- | --- |
| Scene strip | Seek scenes made by the TV | Decodes the frames around the point you are going to |
| X-Ray | X-Ray made by the TV | Runs the face models on the paused frame |
| Subtitle timing | Subtitle timing by the TV | Listens to a few stretches with dialogue and moves the subtitles into place |
| Skip intro | Find intros by their sound | When the public databases do not know the episode, listens to its first 10 minutes for the music it shares with another one of the season. Works from the second episode watched on |

They take turns, because the TV has little memory: the film comes first, then the strip on screen, then the listening, then the faces. On TVs with 1 GB of memory (such as the LG 32LR600B) X-Ray starts off: the face models barely fit, and turning it on can close the app. Older TVs lack the video decoder these need; there, use the PC server.

## When a source fails

When a source fails, the app tries the next one in the list. Turn off Settings › If a source fails, try the next one to only see the warning. When nobody is sending the source, the player says so and offers the next one.

## Scene strip

Left and right pause and open a strip of five frames above the seek bar, Netflix style. The frames follow the arrows. The video stays paused while you choose: OK plays from there, Back cancels. A recent TV makes the frames itself; with the PC server, the PC's ffmpeg does. It reads MKV, MP4, AVI, TS, M2TS, MPG, VOB and WebM, with H.264, HEVC, AV1, VP9, MPEG-1, MPEG-2, XviD or DivX video. WMV, FLV, RMVB and VC-1 video are the ones it can't. In a format it can't read the strip doesn't open and the arrows only move the time: there, use the PC server. The subtitle timing doesn't read AVI, MPG or VOB.

![Scene strip](docs/img/faixa-de-cenas.jpg)

## Themes

The web fork's themes: Stremio's six, Cinema, AMOLED, Shinobi, Código and Vila da Folha, with optional animations. The theme follows your account. Themes from a link are picked on your phone or PC.

| Cinema | Shinobi |
| --- | --- |
| ![Cinema theme](docs/img/tema-cinema.jpg) | ![Shinobi theme](docs/img/tema-shinobi.jpg) |

## Everything else

- A player for the remote: number keys jump to 0-90%, CH+/CH- and the track keys change episode or channel, and the colored keys open subtitles (red), audio (green) and details (blue). You can give the colored keys other functions in Settings › Remote.
- Skip intro, recap and credits, from TheIntroDB and IntroDB, by the audio (on the TV itself or in the local service) or marked by hand.
- In Settings, choose a subtitle language and an optional second language for this TV. Only the first available language in that order is checked for timing. If neither is available, analysis waits for you to choose a language in the subtitle menu. Opening another language there reuses the speech sample when possible. The subtitles show at once as they are, and the ones in sync replace them when ready.
- Sources with labels (quality, size, seeders), Best match sorting (quality, seeders and whether the file keeps up with your connection) and a switch to the next source when one fails.
- Flags on each source for its audio languages, read from what the addon wrote. When it says nothing, the title's original language is used (Wikidata). Settings › Playback can put those dubbed in Portuguese first, or list only the ones with Portuguese audio or subtitles.
- Sources that would only end in an error are left out: a picture the TV can't decode with no server to convert it, 4K on a Full HD LG and, with the LG's own server, torrents whose seeders right now can't keep up with the film. There is also a sort by most seeders.
- The time the film ends, before it starts and in the player.
- Optional: download a buffer before playing, and cap the resolution so the PC server converts for TVs that can't keep up.
- Recommended for you, based on what you watch, and Similar and More from the director under each title.
- Favorites, Watch again and Gave up lists, from each poster's menu. What you gave up on leaves Continue watching and the recommendations.
- Discover filters by year, length, IMDb rating and watched.
- Live TV, voice search (Samsung), stats and a technical panel.
- A-B repeat and frame by frame in the speed menu.
- Extensions (the same as on the web) and sync of lists, intro marks, filters, extensions and avatar across the account's devices.
- A library without an account, saved on the TV.

## 2018 and 2019 LGs (webOS 4)

These run Chrome 53 and have little memory, so they get a lighter package of their own:

```
node scripts/build-webos.js --webos4   # .ipk in dist-webos4
```

On a 2018 LG 43LK5750, the only one it was tested on, the home is up in 9 s instead of 27, and the player keeps less of the film in memory so that webOS doesn't close the app. It has no X-Ray and no scene strip: the TV can't make them. Newer LGs use the usual package, with everything.

## Run and build

```
pnpm install
pnpm start                    # http://localhost:8090, in a PC browser
node scripts/build-tizen.js   # Samsung .wgt (needs Tizen Studio)
node scripts/build-webos.js   # LG .ipk (needs the webOS CLI)
```

The TV packages use `core-legacy/`, which is already in the repo: the official core (`@stremio/stremio-core-web` 0.68.0, no code changes) rebuilt for old TV browsers. You don't need Rust to build for TVs. It only has to be rebuilt when the `@stremio/stremio-core-web` version in `package.json` changes:

```
# in a stremio-core checkout, at the installed version's tag (stremio-core-web-v<version>)
cd stremio-core-web
RUSTFLAGS="-C target-cpu=mvp -C target-feature=+mutable-globals,+nontrapping-fptoint,+bulk-memory,+multivalue,+sign-ext" cargo build --release --target wasm32-unknown-unknown

# here
node scripts/build-core-legacy.js <path to stremio-core>
```

This needs `wasm-bindgen-cli` at the same version as the published package, and `wasm-opt` (binaryen) on the PATH or in `WASM_OPT`.

The local service (stremio-subgen) is optional. Without it the app works, minus watch party, subtitles made by people or AI, and sync of lists and marks between devices. Point the app to it in Settings › Local service, or just use the PC's streaming server: the service is looked for at the same address, on port 7861.

## Legal

Unofficial project, not affiliated with Stremio or Smart Code. It doesn't host or distribute any content. What you watch comes from the addons you install, and how you use it is up to you. The screenshots show public domain films.

## License

GPL-2.0, same as stremio-web. The libraries and models behind the media tools have their own licenses: see [THIRD_PARTY.md](THIRD_PARTY.md).
