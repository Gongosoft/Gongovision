/**
 * Rate limit key for a client address. IPv6 is cut to its /64, the block a single connection is handed,
 * as rotating through one would otherwise get around any limit.
 */
export function clientKey(ip: string | null): string {
	if (!ip?.includes(':')) {
		return ip ?? 'unknown';
	}
	const [head = '', tail] = ip.toLowerCase().split('::');
	const groups = head ? head.split(':') : [];
	if (tail !== undefined) {
		const after = tail ? tail.split(':') : [];
		groups.push(...Array<string>(Math.max(0, 8 - groups.length - after.length)).fill('0'), ...after);
	}
	return groups
		.slice(0, 4)
		.map((group) => group.replace(/^0+(?=.)/, ''))
		.join(':');
}
