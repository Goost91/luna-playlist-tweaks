import { ReactiveStore, Tracer, type LunaUnload } from "@luna/core";

export const { trace } = Tracer("[PlaylistTweaks]");

// Functions in unloads are called when the plugin is unloaded
export const unloads = new Set<LunaUnload>();

// Kept under the plugin's original name so existing settings carry over.
// ReactiveStore is deeply reactive, so mutating these saves them automatically
export const storage = await ReactiveStore.getPluginStorage("ResumePlaylist", {
	/** Playlist UUIDs that resume from their last position */
	enabledPlaylists: [] as string[],
	/** Last played index within each enabled playlist, keyed by playlist UUID */
	playlistIndexes: {} as Record<string, number>,

	// Feature toggles, see Settings.tsx
	resumePlaylists: true,
	doubleClickToPlay: true,
	scrollToPlaying: true,
});

/** The player's "Playing from" link (and its container) */
export const PLAYING_FROM_SELECTOR = '[class*="playingFrom"]';
