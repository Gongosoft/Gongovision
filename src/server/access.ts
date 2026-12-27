import { env } from 'cloudflare:workers';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';

const keySets = new Map<string, JWTVerifyGetKey>();

function keysFor(teamDomain: string): JWTVerifyGetKey {
	let keys = keySets.get(teamDomain);
	if (!keys) {
		keys = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
		keySets.set(teamDomain, keys);
	}
	return keys;
}

interface AccessConfig {
	/** `https://<team-name>.cloudflareaccess.com` */
	teamDomain: string;
	/** The Access application's AUD tag */
	audience: string;
}

export async function verifyAccessToken(
	token: string,
	{ teamDomain, audience }: AccessConfig,
	keys?: JWTVerifyGetKey
): Promise<boolean> {
	try {
		const { payload } = await jwtVerify(token, keys ?? keysFor(teamDomain), { issuer: teamDomain, audience });
		// people have an email, service tokens a common name
		console.info('Access sign-in:', payload.email || payload.common_name || 'unknown');
		return true;
	} catch (error) {
		console.warn('Access token rejected:', error instanceof Error ? error.message : error);
		return false;
	}
}

export async function isAccessAuthorized(request: Request): Promise<boolean> {
	const { hostname } = new URL(request.url);
	if (hostname === 'localhost' || hostname === '127.0.0.1') {
		return true;
	}
	const token = request.headers.get('Cf-Access-Jwt-Assertion');
	const teamDomain = env.ACCESS_TEAM_DOMAIN;
	const audience = env.ACCESS_AUD;
	if (!token || !teamDomain || !audience) {
		return false;
	}
	return verifyAccessToken(token, { teamDomain, audience });
}
