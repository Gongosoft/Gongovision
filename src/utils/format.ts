/** formats a byte count to be human readable */
export function formatBytes(bytes: number): string {
	if (!bytes) {
		return '';
	}
	return bytes / 1e9 >= 0.1 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(0)} MB`;
}

/** formats a duration in seconds as `42m` or `1h 20m`, or `30s` when it is under a minute */
export function formatDuration(seconds: number): string {
	if (seconds < 60) {
		return `${Math.round(seconds)}s`;
	}
	const total = Math.round(seconds / 60);
	const hours = Math.floor(total / 60);
	const minutes = total % 60;
	if (hours === 0) {
		return `${minutes}m`;
	}
	return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

/** parses `1h2m3s`, `2m3s`, `45s` and plain seconds into seconds */
export function parseTimestamp(value: string | undefined): number {
	if (!value) {
		return 0;
	}
	if (/^\d+(?:\.\d+)?$/.test(value)) {
		return Number(value);
	}
	const match = /^(?:(?<h>\d+)h)?(?:(?<m>\d+)m)?(?:(?<s>\d+)s)?$/.exec(value);
	if (!match?.groups) {
		return 0;
	}
	const { h = 0, m = 0, s = 0 } = match.groups;
	return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/** left-pads a unit so `1:02:03` reads correctly */
function pad(n: number): string {
	return String(n).padStart(2, '0');
}

/** `s01e02`, as used in URLs and R2 keys */
export function episodeCode(season: number, number: number): string {
	return `s${pad(season)}e${pad(number)}`;
}

/**
 * `stopwatch` returns `1:02:03` or `2:03`
 *
 * `labeled` returns `1h2m3s`
 */
export function formatTimestamp(seconds: number, style: 'stopwatch' | 'labeled' = 'stopwatch'): string {
	const whole = Math.floor(seconds);
	const h = Math.floor(whole / 3600);
	const m = Math.floor((whole % 3600) / 60);
	const s = whole % 60;
	if (style === 'labeled') {
		return `${h ? `${h}h` : ''}${h || m ? `${m}m` : ''}${s}s`;
	}
	return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
