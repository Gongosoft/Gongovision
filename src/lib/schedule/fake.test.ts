import { describe, expect, it } from 'vite-plus/test';
import { fakeFeed, orFake } from '@/lib/schedule/fake.ts';
import { scheduleFeedSchema } from '@/lib/schedule/schema.ts';

describe('fakeFeed', () => {
	it('is a valid feed at any time of day', () => {
		for (let minute = 0; minute < 24 * 60; minute += 7) {
			const feed = fakeFeed(Date.UTC(2026, 11, 27, 0, minute));
			expect(scheduleFeedSchema.safeParse(feed).error).toBeUndefined();
			expect(feed.previous.length).toBeGreaterThan(0);
			expect(feed.next.length).toBeGreaterThan(0);
		}
	});
});

describe('orFake', () => {
	it('prefers a schedule that is being pushed', () => {
		const now = Date.UTC(2026, 11, 27);
		const pushed = { feed: fakeFeed(0), receivedAt: now - 30_000 };
		expect(orFake(pushed, now)).toBe(pushed);
		expect(orFake({ ...pushed, receivedAt: now - 120_000 }, now).receivedAt).toBe(now);
		expect(orFake(undefined, now).receivedAt).toBe(now);
	});
});
