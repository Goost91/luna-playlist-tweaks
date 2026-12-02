import { ReactiveStore, Tracer, type LunaUnload } from "@luna/core";
import { ContextMenu, MediaItem, PlayState, Playlist, redux } from "@luna/lib";

export const { trace } = Tracer("[PlaylistTweaks]");

// Functions in unloads are called when the plugin is unloaded
export const unloads = new Set<LunaUnload>();

// Persisted state, kept under the plugin's original name so existing settings carry over. ReactiveStore is deeply reactive, so mutating these saves them automatically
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

export { Settings } from "./Settings";

/** Whether resuming is on, and enabled for this playlist */
const isEnabled = (uuid: redux.ItemId | null | undefined) =>
	storage.resumePlaylists && uuid != null && storage.enabledPlaylists.includes(String(uuid));

// #region Resume
/** The index to resume an enabled playlist from, or undefined to start normally */
const resumeIndex = (uuid: redux.ItemId | null | undefined) => {
	if (!isEnabled(uuid)) return undefined;
	return storage.playlistIndexes[String(uuid)] || undefined;
};

// Both the playlist's play button and clicking a track dispatch ADD_NOW.
// The play button replaces the queue (overwritePlayQueue: true), clicking a track doesn't,
// so only the play button gets its fromIndex pointed at the last played track.
// Interceptors get the action payload by reference, so mutating it changes what is dispatched.
redux.intercept("playQueue/ADD_NOW", unloads, (payload) => {
	const { context } = payload;
	// A specific track was clicked, respect that
	if (context.type !== "playlist" || payload.overwritePlayQueue !== true) return;

	const skipTo = resumeIndex(context.id);
	if (skipTo === undefined) return;

	trace.log(`Resuming playlist ${context.id} from index ${skipTo}`);
	payload.fromIndex = skipTo;
});
// #endregion

// #region Double click
// Double clicking a playlist link (sidebar, grid cards etc) plays it by pressing the playlist page's own play button.
// The first click of the double click navigates to the playlist, so wait for that page, then click "play-all".
// Going through TIDAL's button keeps its UI state in sync, and the ADD_NOW intercept above still applies resuming.
const PLAY_TIMEOUT_MS = 5000;
const playPlaylist = async (uuid: string) => {
	const deadline = Date.now() + PLAY_TIMEOUT_MS;
	while (Date.now() < deadline) {
		if (location.pathname.includes(uuid)) {
			const playButton = document.querySelector<HTMLButtonElement>('button[data-test="play-all"]');
			if (playButton !== null) {
				trace.log(`Playing playlist ${uuid}`);
				playButton.click();
				return;
			}
		}
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	trace.warn(`Timed out waiting for the play button of playlist ${uuid}`);
};

const playlistUuidRegex = /\/playlist\/([0-9a-f-]{36})/i;
const onDoubleClick = (ev: MouseEvent) => {
	if (!storage.doubleClickToPlay) return;
	const link = (ev.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href*="/playlist/"]');
	const uuid = link?.getAttribute("href")?.match(playlistUuidRegex)?.[1];
	if (uuid === undefined) return;
	playPlaylist(uuid).catch(trace.err.withContext("playPlaylist", uuid));
};
document.addEventListener("dblclick", onDoubleClick, true);
unloads.add(() => document.removeEventListener("dblclick", onDoubleClick, true));
// #endregion

// #region Track position
type SourceType = "playlist" | "album";
const isSourceType = (type: string): type is SourceType => type === "playlist" || type === "album";

/** The playlist or album the current track is playing from, and the track's position in it */
const currentSourcePosition = () => {
	const { elements, currentIndex, originalSource } = PlayState.playQueue;
	const current = elements[currentIndex];
	if (current === undefined) return undefined;

	const { context } = current;
	if (!isSourceType(context.type) || context.id == null) return undefined;

	// Use the unshuffled source so the index matches the source's order, ignoring "play next" items etc
	const queue: redux.PlayQueueElement[] = originalSource?.length ? originalSource : elements;
	const source = queue.filter((el) => el.context.type === context.type && el.context.id === context.id);
	const index = source.findIndex((el) => el.uid === current.uid || el.mediaItemId === current.mediaItemId);
	if (index < 0) return undefined;

	return { type: context.type, id: String(context.id), index, mediaItemId: String(current.mediaItemId) };
};

// Whenever the track changes, remember its position in its source playlist (if resuming is enabled for it)
MediaItem.onMediaTransition(unloads, () => {
	const position = currentSourcePosition();
	if (position?.type !== "playlist" || !isEnabled(position.id)) return;
	storage.playlistIndexes[position.id] = position.index;
});
// #endregion

// #region Scroll to playing track
// Clicking "Playing from" in the player opens the playlist or album, then scroll it to the playing track.
// The track list is virtualised (only rows near the viewport exist), so for far away tracks scroll
// to an estimated offset first, let TIDAL render the rows there, then centre the actual row.
const ROW_SELECTOR = '[data-test="tracklist-row"]';
const SCROLL_TIMEOUT_MS = 5000;
/** How long to keep the track in view after finding it, in case TIDAL resets the scroll */
const SETTLE_MS = 500;
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * Whether the current page is the `type` page for `id`, matching whole path segments so album 123 doesn't match album 1234.
 * The id isn't always right after the type, album pages include a name slug: `/album/<slug>/<id>`
 */
const isOnPage = (type: SourceType, id: string) => {
	const segments = location.pathname.split("/");
	const typeIndex = segments.indexOf(type);
	return typeIndex >= 0 && segments.indexOf(id, typeIndex + 1) > typeIndex;
};

const scrollToTrack = async (type: SourceType, id: string, index: number, mediaItemId: string) => {
	const start = Date.now();
	const deadline = start + SCROLL_TIMEOUT_MS;
	// Timings of each phase, logged if it fails to see where it got stuck
	const phases: string[] = [];
	const phase = (name: string) => phases.push(`${name} ${Date.now() - start}ms`);

	let hidden: HTMLElement | undefined;
	const unhide = () => {
		if (hidden === undefined) return;
		hidden.style.visibility = "";
		hidden = undefined;
		phase("shown");
	};
	let hasHidden = false;
	let hasEstimated = false;
	let foundAt: number | undefined;
	try {
		while (Date.now() < deadline) {
			await nextFrame();
			if (!isOnPage(type, id)) continue;

			const main = document.querySelector<HTMLElement>('main[data-test="main"]');
			if (main === null) continue;
			// Hide the page until it's scrolled near the track, so it doesn't visibly jump from the top
			if (!hasHidden) {
				hasHidden = true;
				hidden = main;
				main.style.visibility = "hidden";
				phase("page");
			}

			const rows = [...document.querySelectorAll<HTMLElement>(ROW_SELECTOR)];
			if (rows.length === 0) continue;
			if (phases.length === 1) phase("rows");

			// Prefer matching the track id, in case the playlist is sorted differently from its queue order
			const target =
				rows.find((row) => row.dataset.trackId === mediaItemId && row.dataset.index === String(index)) ??
				rows.find((row) => row.dataset.trackId === mediaItemId);
			if (target !== undefined) {
				const rowRect = target.getBoundingClientRect();
				const mainRect = main.getBoundingClientRect();
				const inView = rowRect.top >= mainRect.top && rowRect.bottom <= mainRect.bottom;
				// "instant" overrides any CSS smooth scrolling, which would make every step animate
				if (!inView || foundAt === undefined) target.scrollIntoView({ block: "center", behavior: "instant" });
				if (foundAt === undefined) {
					foundAt = Date.now();
					phase("found");
				}
				// TIDAL can reset the scroll shortly after navigating (e.g. clicking the link while already on the playlist),
				// so keep watching for a moment and scroll back if that happens
				if (Date.now() - foundAt > SETTLE_MS) return;
				continue;
			}
			if (foundAt !== undefined) {
				// Was found but scrolled out of the rendered rows, seek again
				foundAt = undefined;
				phase("lost");
			}

			// Not rendered yet, estimate where it is from a rendered row and scroll there.
			// Rows are a fixed height so this lands (almost) on the track, the page can be shown from here on
			const anchor = rows[0];
			const anchorIndex = Number(anchor.dataset.index);
			if (Number.isNaN(anchorIndex)) continue;
			const rowHeight = anchor.getBoundingClientRect().height || 48;
			const anchorTop = anchor.getBoundingClientRect().top - main.getBoundingClientRect().top;
			main.scrollTo({ top: main.scrollTop + anchorTop + (index - anchorIndex) * rowHeight - main.clientHeight / 2, behavior: "instant" });
			if (!hasEstimated) {
				hasEstimated = true;
				phase("estimated");
				// Give TIDAL a frame to render the rows at the new position before showing the page
				await nextFrame();
				unhide();
			}
		}
		if (foundAt === undefined) trace.warn(`Couldn't scroll to track ${mediaItemId} (index ${index}) in ${type} ${id}: ${phases.join(", ")}`);
	} finally {
		unhide();
	}
};

const onPlayingFromClick = (ev: MouseEvent) => {
	if (!storage.scrollToPlaying) return;
	const link = (ev.target as Element | null)?.closest?.<HTMLAnchorElement>('[class*="playingFrom"] a');
	if (link === null || link === undefined) return;

	const position = currentSourcePosition();
	if (position === undefined) return;
	const { type, id, index, mediaItemId } = position;
	// Only when the link goes to the source the current track is playing from
	const href = link.getAttribute("href")?.split(/[?#]/)[0];
	if (href !== `/${type}/${id}`) return;
	scrollToTrack(type, id, index, mediaItemId).catch(trace.err.withContext("scrollToTrack", type, id));
};
document.addEventListener("click", onPlayingFromClick, true);
unloads.add(() => document.removeEventListener("click", onPlayingFromClick, true));
// #endregion

// #region Context menu
const toggleButton = ContextMenu.addButton(unloads);
ContextMenu.onMediaItem(unloads, async ({ mediaCollection, contextMenu }) => {
	if (!storage.resumePlaylists || !(mediaCollection instanceof Playlist)) return;
	const uuid = String(mediaCollection.uuid);

	const updateText = () =>
		(toggleButton.text = isEnabled(uuid) ? "Disable resuming playlist from last position" : "Enable resuming playlist from last position");
	updateText();
	toggleButton.onClick(() => {
		const index = storage.enabledPlaylists.indexOf(uuid);
		if (index < 0) storage.enabledPlaylists.push(uuid);
		else {
			storage.enabledPlaylists.splice(index, 1);
			delete storage.playlistIndexes[uuid];
		}
		// Swap the label in place so the open menu reflects the new state
		updateText();
	});
	await toggleButton.show(contextMenu);
});
// #endregion
