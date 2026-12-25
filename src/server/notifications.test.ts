import { Notifications } from '@/server/notifications.ts';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const agentFetch = vi.hoisted(() => vi.fn<(request: Request) => Promise<Response>>());

vi.mock('cloudflare:workers', () => ({ env: {} }));
vi.mock('agents', () => ({
	Agent: class {
		// oxlint-disable-next-line eslint/class-methods-use-this
		public async fetch(request: Request): Promise<Response> {
			return agentFetch(request);
		}
	}
}));

function getNotifications(): Notifications {
	return new Notifications({} as DurableObjectState, {} as Env);
}

describe('Notifications connections', () => {
	beforeEach(() => {
		agentFetch.mockReset().mockResolvedValue(new Response('ok'));
	});

	it.each(['websocket', 'WebSocket'])('answers "Upgrade: %s" with a plain 400', async (upgrade) => {
		const request = new Request('https://gongo.tv/stream/status', { headers: { Upgrade: upgrade } });
		const response = await getNotifications().fetch(request);

		expect(response.status).toBe(400);
		expect(agentFetch).not.toHaveBeenCalled();
	});

	it('passes plain HTTP requests on', async () => {
		const request = new Request('https://gongo.tv/stream/status');
		const response = await getNotifications().fetch(request);

		expect(response.status).toBe(200);
		expect(agentFetch).toHaveBeenCalledExactlyOnceWith(request);
	});

	it('has no sub-agents', async () => {
		const response = await getNotifications().onBeforeSubAgent();

		expect(response.status).toBe(404);
	});

	it('keeps the connection defaults strict', () => {
		const notifications = getNotifications();

		expect(notifications.shouldSendProtocolMessages()).toBe(false);
		expect(notifications.shouldConnectionBeReadonly()).toBe(true);
	});
});
