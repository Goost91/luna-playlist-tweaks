// Resume playlists: enabled playlists start from the last played track when their Play button is pressed
import { ContextMenu, MediaItem, Playlist, redux } from "@luna/lib";

import { storage, trace, unloads } from "../lib/shared";
import { currentSourcePosition } from "../lib/sourcePosition";

/** Whether resuming is on, and enabled for this playlist */
const isResumeEnabled = (uuid: string) => storage.resumePlaylists && storage.enabledPlaylists.includes(uuid);

// The saved position is kept when disabling, so re-enabling resumes from where it was
const setResumeEnabled = (uuid: string, enabled: boolean) => {
	if (enabled) {
		if (!storage.enabledPlaylists.includes(uuid)) storage.enabledPlaylists.push(uuid);
		return;
	}
	storage.enabledPlaylists = storage.enabledPlaylists.filter((id) => id !== uuid);
};

// Both the playlist's Play button and clicking a track dispatch ADD_NOW.
// The Play button replaces the queue (overwritePlayQueue: true), clicking a track doesn't,
// so only the Play button gets its fromIndex pointed at the last played track.
// Interceptors get the action payload by reference, so mutating it changes what is dispatched.
redux.intercept("playQueue/ADD_NOW", unloads, (payload) => {
	const { context } = payload;
	if (context?.type !== "playlist" || context.id == null || payload.overwritePlayQueue !== true) return;

	const uuid = String(context.id);
	const savedIndex = storage.playlistIndexes[uuid];
	if (!isResumeEnabled(uuid) || !savedIndex) return;

	// Tracks were removed since the position was saved, it no longer points at anything
	if (savedIndex >= payload.mediaItemIds.length) {
		trace.log(`Saved index ${savedIndex} is past the end of playlist ${uuid}, starting from the top`);
		delete storage.playlistIndexes[uuid];
		return;
	}

	trace.log(`Resuming playlist ${uuid} from index ${savedIndex}`);
	payload.fromIndex = savedIndex;
});

// Remember the position whenever the track changes
MediaItem.onMediaTransition(unloads, () => {
	const position = currentSourcePosition();
	if (position?.type !== "playlist" || !isResumeEnabled(position.id)) return;
	storage.playlistIndexes[position.id] = position.index;
});

// "Enable/Disable resuming" item in playlist context menus
const toggleButton = ContextMenu.addButton(unloads);
ContextMenu.onMediaItem(unloads, async ({ mediaCollection, contextMenu }) => {
	if (!storage.resumePlaylists || !(mediaCollection instanceof Playlist)) return;
	const uuid = String(mediaCollection.uuid);

	const updateText = () =>
		(toggleButton.text = isResumeEnabled(uuid) ? "Disable resuming playlist from last position" : "Enable resuming playlist from last position");
	updateText();
	toggleButton.onClick(() => {
		setResumeEnabled(uuid, !isResumeEnabled(uuid));
		// Swap the label in place so the open menu reflects the new state
		updateText();
	});
	await toggleButton.show(contextMenu);
});
