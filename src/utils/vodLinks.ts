import { formatTimestamp } from '@/utils/format.ts';
import type { VOD } from '@/types/vod.d.ts';

/** without the date in front */
export function vodTitle(vod: VOD): string {
	return vod.title ?? vod.name.replace(/^\[[^\]]*\]\s*/, '');
}

/** The player, optionally at a moment; null while there is nothing to play. */
export function vodPath(vod: VOD, seconds?: number): string | null {
	if (!vod.available) {
		return null;
	}
	const path = `/vods/${encodeURIComponent(vod.name)}`;
	return seconds === undefined ? path : `${path}?t=${formatTimestamp(seconds, 'labeled')}`;
}
