# Playlist Tweaks

[TidaLuna](https://github.com/Inrixia/TidaLuna) plugins that make getting back to your place in playlists and albums easier.

This started as a conversion for a private Spicetify plugin I wrote by hand in early 2024 but never published.

## Plugins

Each one is a separate plugin, install and enable only the ones you want.

- **Resume Playlists**: right click a playlist and choose **Enable resuming playlist from last position**. From then on, pressing its Play button starts from the last track you played in it instead of from the top. Clicking a specific track still plays that track.
- **Double Click To Play**: double clicking a playlist (in the sidebar, grids, search results etc) opens it and starts playing it, just like pressing its Play button.
- **Scroll To Playing**: clicking **Playing from** in the player opens the playlist or album scrolled to the track that is playing, even in very large playlists.

## Installing

Install from the store in **Luna Settings → Plugin Store** using this repository's store URL:

```
https://github.com/Goost91/luna-playlist-tweaks/releases/download/latest/store.json
```

## Development

Each plugin lives in `plugins/`, code they share is in `shared/` and gets bundled into each plugin.

Requires Node.js and pnpm (`corepack enable`).

```sh
pnpm install
pnpm run watch
```

`watch` builds the plugins on every change and serves them on `http://localhost:3000`. It shows up as the _DEV_ store under **Plugin Store** in **Luna Settings**.

Pushing to GitHub builds the plugins and publishes them as the `latest` release (see `.github/workflows`). For that the repository needs **Settings → Actions → General → Workflow permissions** set to **Read and write permissions**.

## Credits

Based on [luna-template](https://github.com/Inrixia/luna-template) by Inrixia.

## License

[MIT](LICENSE)
