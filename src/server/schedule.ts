import { DurableObject } from 'cloudflare:workers';
import { isAccessAuthorized } from '@/server/access.ts';
import { handlePush, handleRead, handleXmltv } from '@/lib/schedule/handlers.ts';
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

		if (pathname === '/stream/schedule' || pathname === '/stream/xmltv') {
			const now = Date.now();
			const handle = pathname === '/stream/xmltv' ? handleXmltv : handleRead;
			return handle(request, await this.latest(now), now);
		}

		return new Response('Not Found', { status: 404 });
	}

	/** the latest push; the dev server makes one up when there is none */
	private async latest(now: number): Promise<StoredSchedule | undefined> {
		const stored = await this.ctx.storage.get<StoredSchedule>('latest');
		if (import.meta.env.DEV) {
			const { orFake } = await import('@/lib/schedule/fake.ts');
			return orFake(stored, now);
		}
		return stored;
	}
}
