# Playlist Tweaks

A [TidaLuna](https://github.com/Inrixia/TidaLuna) plugin that makes getting back to your place in playlists and albums easier.

This plugin is a conversion for a private Spicetify plugin I wrote by hand in early 2024 but never published.

## Features

Each feature can be turned on or off in the plugin's settings in **Luna Settings**.

- **Resume playlists**: right click a playlist and choose **Enable resuming playlist from last position**. From then on, pressing its Play button starts from the last track you played in it instead of from the top. Clicking a specific track still plays that track.
- **Double click to play**: double clicking a playlist (in the sidebar, grids, search results etc) opens it and starts playing it, just like pressing its Play button.
- **Scroll to playing track**: clicking **Playing from** in the player opens the playlist or album scrolled to the track that is playing, even in very large playlists.

## Installing

Install from the store in **Luna Settings → Plugin Store** using this repository's store URL:

```
https://github.com/Goost91/luna-playlist-tweaks/releases/download/latest/store.json
```

## Development

Requires Node.js and pnpm (`corepack enable`).

```sh
pnpm install
pnpm run watch
```

`watch` builds the plugin on every change and serves it on `http://localhost:3000`. It shows up as the _DEV_ store under **Plugin Store** in **Luna Settings**.

Pushing to GitHub builds the plugin and publishes it as the `latest` release (see `.github/workflows`). For that the repository needs **Settings → Actions → General → Workflow permissions** set to **Read and write permissions**.

## Credits

Based on [luna-template](https://github.com/Inrixia/luna-template) by Inrixia.

## License

[MIT](LICENSE)
