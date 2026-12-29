import { discordChannel } from '@/server/discord.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { Notifications } from '@/server/notifications.ts';
import type { NotificationPayload } from '@/types/notification.d.ts';
import type { RESTPostAPIWebhookWithTokenJSONBody } from 'discord-api-types/v10';

const owncast = vi.hoisted(() => vi.fn<() => Promise<Response>>());

vi.mock('cloudflare:workers', () => ({
	env: { OWNCAST: { fetch: owncast } }
}));

const OCCURRED_AT = Date.parse('2026-12-21T23:30:00Z');
const PAYLOAD: NotificationPayload = {
	title: 'the pull of the gongo compels you',
	body: 'GreatSphynx started streaming',
	timestamp: OCCURRED_AT,
	data: { url: '/stream' }
};

const post = vi.fn<typeof fetch>();

async function sent(payload = PAYLOAD, manual = false): Promise<RESTPostAPIWebhookWithTokenJSONBody> {
	const agent = { state: { discordWebhooks: ['https://discord.com/api/webhooks/1/x'] } } as unknown as Notifications;
	await discordChannel.sendNotifications(agent, payload, manual);
	expect(post).toHaveBeenCalledOnce();
	return JSON.parse(post.mock.calls[0]![1]!.body as string) as RESTPostAPIWebhookWithTokenJSONBody;
}

describe('Discord notifications', () => {
	beforeEach(() => {
		vi.stubGlobal('BASE_URL', 'https://gongo.tv');
		vi.stubGlobal('OWNCAST', { HOST: 'https://live.gongo.tv' });
		vi.stubGlobal('fetch', post);
		post.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
		owncast
			.mockReset()
			.mockResolvedValue(Response.json({ online: true, streamTitle: "It's *gongo* time", viewerCount: 3 }));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('announces a stream like Streamcord does', async () => {
		const { content, embeds, components } = await sent();
		expect(post.mock.calls[0]![0]).toBe('https://discord.com/api/webhooks/1/x?with_components=true');
		expect(components).toMatchObject([{ components: [{ label: 'Watch Stream', url: 'https://gongo.tv/stream' }] }]);

		expect(content).toBe('the pull of the gongo compels you');
		expect(embeds?.[0]).toMatchObject({
			author: { name: 'GreatSphynx is now live on gongo.tv!', url: 'https://gongo.tv/stream' },
			title: String.raw`It's \*gongo\* time`,
			url: 'https://gongo.tv/stream',
			image: { url: `https://live.gongo.tv/thumbnail.jpg?t=${OCCURRED_AT}` },
			timestamp: '2026-12-21T23:30:00.000Z'
		});
	});

	it('still goes out when nothing is known about the stream', async () => {
		owncast.mockRejectedValue(new Error('unreachable'));
		const { embeds } = await sent();

		expect(embeds?.[0]).toMatchObject({
			title: 'GreatSphynx started streaming'
		});
		expect(embeds?.[0]).not.toHaveProperty('image');
	});

	it('keeps the text of a manual notification', async () => {
		owncast.mockResolvedValue(Response.json({ online: false }));
		const { content, embeds } = await sent({ ...PAYLOAD, title: 'movie night', body: 'at 8' }, true);

		expect(content).toBeUndefined();
		expect(embeds?.[0]).toMatchObject({
			author: { name: 'GreatSphynx' },
			title: 'movie night',
			description: 'at 8'
		});
	});
});
