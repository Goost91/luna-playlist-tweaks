import { PlayState, redux } from "@luna/lib";

export type SourceType = "playlist" | "album";
const isSourceType = (type: string): type is SourceType => type === "playlist" || type === "album";

export interface SourcePosition {
	type: SourceType;
	id: string;
	/** Position of the playing track in the source's own order */
	index: number;
	mediaItemId: string;
}

/** The playlist or album the current track is playing from, and the track's position in it */
export const currentSourcePosition = (): SourcePosition | undefined => {
	const { elements, currentIndex, originalSource } = PlayState.playQueue;
	const current = elements[currentIndex];
	if (current === undefined) return undefined;

	const { type, id } = current.context;
	if (!isSourceType(type) || id == null) return undefined;

	// The unshuffled source matches the source's order, and leaves out "play next" items etc
	const queue: redux.PlayQueueElement[] = originalSource?.length ? originalSource : elements;
	const source = queue.filter((el) => el.context.type === type && el.context.id === id);

	// Match the exact queue entry first, the same track can be in a playlist more than once.
	// Fall back to the track id in case the entry's uid differs between the lists
	let index = source.findIndex((el) => el.uid === current.uid);
	if (index < 0) index = source.findIndex((el) => el.mediaItemId === current.mediaItemId);
	if (index < 0) return undefined;

	return { type, id: String(id), index, mediaItemId: String(current.mediaItemId) };
};
