export const MAX_URL_LENGTH = 300;

// same list as the Stream Manager's feed.py, so both sides accept the same links
const PRIVATE_SUFFIXES = ['.local', '.lan', '.home', '.internal', '.localhost', '.localdomain', '.home.arpa', '.corp'];
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/** `new URL` rather than `URL.parse`, which older Safari and TV browsers lack */
function parseUrl(value: string): URL | null {
	try {
		return new URL(value);
	} catch {
		return null;
	}
}

/**
 * True for links the guide may show: `https:`, no user or password, the default port,
 * and a public host name (has a dot, isn't an IP address or a LAN name).
 * Used by the Worker on push and again by the player before it renders a link.
 */
export function isPublicHttpsUrl(value: string): boolean {
	if (value.length > MAX_URL_LENGTH) {
		return false;
	}

	const url = parseUrl(value);
	if (!url) {
		return false;
	}

	// the URL parser drops `:443` for https, so any port left over is a different one
	if (url.protocol !== 'https:' || url.username || url.password || url.port !== '') {
		return false;
	}

	// it also turns other IPv4 spellings (`0x7f.1`, `2130706433`) into dotted decimal
	const host = url.hostname.toLowerCase().replace(/\.$/, '');
	if (!host.includes('.') || host.startsWith('[') || IPV4.test(host)) {
		return false;
	}
	if (host === 'localhost' || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
		return false;
	}

	return true;
}
