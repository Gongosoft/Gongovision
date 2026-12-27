import { DurableObject } from 'cloudflare:workers';
import { isAccessAuthorized } from '@/server/access.ts';
import { handlePush, handleRead } from '@/lib/schedule/handlers.ts';
import type { StoredSchedule } from '@/types/schedule.d.ts';

/** keeps the latest schedule feed the Stream Manager pushed, and when it arrived */
export class Schedule extends DurableObject<Env> {
	public override async fetch(request: Request): Promise<Response> {
		const { pathname } = new URL(request.url);

		if (pathname === '/stream/schedule/push') {
			return handlePush(request, {
				authorize: isAccessAuthorized,
				store: async (value) => this.ctx.storage.put('latest', value),
				now: Date.now()
			});
		}

		if (pathname === '/stream/schedule') {
			const now = Date.now();
			const stored = await this.ctx.storage.get<StoredSchedule>('latest');
			if (import.meta.env.DEV) {
				const { orFake } = await import('@/lib/schedule/fake.ts');
				return handleRead(request, orFake(stored, now), now);
			}
			return handleRead(request, stored, now);
		}

		return new Response('Not Found', { status: 404 });
	}
}
