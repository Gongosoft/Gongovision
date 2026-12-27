import { env } from 'cloudflare:workers';
import { writeM3U } from '@iptv/playlist';
import { getXMLTV } from '@/server/xmltv.ts';
import { clientKey } from '@/lib/clientKey.ts';
import { handleB2Request } from '@/server/b2.ts';
import { handleStreamRssRequest } from '@/server/rss.ts';
import { getOwncastStreamInfo } from '@/server/owncast.ts';
import { handleFreshRssRequest } from '@/server/freshrss.ts';
import { handleClipsList, handleClipsSync, syncClips } from '@/server/clips.ts';
import { handleVodChapters, handleVodsList, handleVodSync, syncVods } from '@/server/vods.ts';
import { handleProgramEpisodes, handleProgramList, handleProgramSearch } from '@/server/programs.ts';
import type { StreamInfoResponse } from '@/types/stream.d.ts';
import type { SubscriptionResult } from '@/types/notification.d.ts';

export { Notifications } from '@/server/notifications.ts';
export { EmoteWall } from '@/server/emotewall.ts';
export { Schedule } from '@/server/schedule.ts';

const osmos = Object.values(
	import.meta.glob<string>('@osmo/*', {
		eager: true,
		import: 'default',
		query: '?no-inline'
	})
);

export default {
	async fetch(request: Request): Promise<Response> {
		const { pathname } = new URL(request.url);

		if (pathname.startsWith('/b2/')) {
			return handleB2Request(request);
		}

		if (pathname === '/clips/list') {
			return handleClipsList();
		}

		if (pathname === '/clips/sync') {
			return handleClipsSync(request);
		}

		if (pathname === '/emotes/list') {
			return env.EMOTEWALL.getByName('singleton').fetch(request);
		}

		if (pathname.startsWith('/emotewall/settings')) {
			return env.EMOTEWALL.getByName('singleton').fetch(request);
		}

		if (pathname === '/emotewall/ws') {
			if (request.headers.get('Upgrade') !== 'websocket') {
				return new Response('Expected Upgrade: websocket', { status: 426 });
			}
			return env.EMOTEWALL.getByName('singleton').fetch(request);
		}

		if (request.method === 'POST' && pathname.startsWith('/notification/') && pathname.endsWith('/subscribe')) {
			const { success } = await env.SUBSCRIBE_LIMIT.limit({
				key: clientKey(request.headers.get('CF-Connecting-IP'))
			});
			if (!success) {
				return Response.json(
					{ ok: false, message: 'too many attempts. try again in a minute.' } satisfies SubscriptionResult,
					{ status: 429, headers: { 'Retry-After': '60' } }
				);
			}
		}

		if (pathname.startsWith('/notification/') || pathname === '/stream/status') {
			return env.CALLOFTHEGONGO.getByName('singleton').fetch(request);
		}

		// GET is cached for 10 s by Workers Cache ([cache] in wrangler.toml); the push is a POST with a token, never cached
		if (pathname === '/stream/schedule' || pathname === '/stream/schedule/push') {
			return env.SCHEDULE.getByName('singleton').fetch(request);
		}

		if (pathname === '/osmo') {
			const osmo = new URL(osmos[Math.floor(Math.random() * osmos.length)]!, request.url);
			return Response.redirect(osmo.toString(), 307);
		}

		if (pathname.startsWith('/r2/')) {
			const object = await env.R2.get(pathname.slice('/r2/'.length));
			if (!object) {
				return new Response('daxMug', { status: 404 });
			}
			const headers = new Headers();
			object.writeHttpMetadata(headers);
			headers.set('etag', object.httpEtag);
			return new Response('body' in object ? object.body : undefined, {
				status: 'body' in object ? 200 : 412,
				headers
			});
		}

		if (pathname.match(/\/rss\/(?:(?:html)|(?:opml)|(?:xml))/g)) {
			return handleFreshRssRequest(request);
		}

		switch (pathname) {
			case '/stream/info': {
				const owncast = await getOwncastStreamInfo();
				return Response.json({ owncast } satisfies StreamInfoResponse, {
					headers: { 'Cache-Control': 'public, max-age=30' }
				});
			}
			case '/stream/m3u': {
				const { origin } = new URL(request.url);
				const body = writeM3U({
					channels: [{ name: 'GreatSphynx', url: `${origin}/stream/m3u8` }]
				});
				return new Response(body, {
					headers: { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-store' }
				});
			}
			// kept as a stable address for IPTV apps and saved links
			case '/stream/m3u8': {
				return new Response(null, {
					status: 307,
					headers: {
						'Location': `${OWNCAST.HOST}/hls/stream.m3u8`,
						'Cache-Control': 'no-store'
					}
				});
			}
			case '/stream/rss': {
				return handleStreamRssRequest(request);
			}
			case '/stream/xmltv': {
				return new Response(getXMLTV(), {
					headers: {
						'Content-Type': 'application/xml; charset=utf-8',
						'Cache-Control': 'public, max-age=86400'
					}
				});
			}
			default: {
				break;
			}
		}

		if (pathname === '/vods/list') {
			return handleVodsList();
		}

		if (pathname === '/vods/sync') {
			return handleVodSync(request);
		}

		if (pathname.startsWith('/vods/chapters/')) {
			return handleVodChapters(request);
		}

		if (pathname === '/programs/list') {
			return handleProgramList();
		}

		if (pathname.startsWith('/programs/episodes/')) {
			return handleProgramEpisodes(request);
		}

		if (pathname === '/programs/search') {
			return handleProgramSearch(request);
		}

		if (pathname === '/.well-known/did.json' || pathname.startsWith('/xrpc/')) {
			const serverURL = new URL(request.url);
			serverURL.protocol = 'http:';
			return env.GONGSKY.fetch(new Request(serverURL, request));
		}

		// files and _redirects rules first; with not_found_handling = 'none' a miss comes back as a 404
		const asset = await env.ASSETS.fetch(request);
		// only a GET or HEAD falls through to index.html: other methods' bodies are spent by now
		if (asset.status !== 404 || (request.method !== 'GET' && request.method !== 'HEAD')) {
			return asset;
		}

		if (pathname.startsWith('/assets/')) {
			// a build file that doesn't exist (an old chunk, or one not deployed yet): a 404 browsers won't keep,
			// instead of index.html cached as the file for a year by the /assets/* rule in _headers
			return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
		}

		// every other path is a client-side route
		return env.ASSETS.fetch(new Request(new URL('/', request.url), request));
	},
	async scheduled(controller, workerEnv, ctx): Promise<void> {
		if (controller.cron === '0 0 * * *') {
			// Bucket-derived fields only; programs come from Jellyfin (src/scripts/syncJellyfin.ts).
			ctx.waitUntil(Promise.all([syncVods(workerEnv.DB), syncClips(workerEnv.DB)]));
		}
	}
} satisfies ExportedHandler<Env>;
