import { effectScope } from 'vue';
import { RETRY_MS, useStreamRecovery } from '@/composables/useStreamRecovery.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import type { EffectScope } from 'vue';
import type { RecoverableMedia } from '@/composables/useStreamRecovery.ts';

const NETWORK = 2;
const DECODE = 3;

class FakeMedia extends EventTarget {
	public engine: { levels: unknown[]; startLoad: () => void } | null = {
		levels: [{}],
		startLoad: vi.fn<() => void>()
	};
	public error: { code: number } | null = null;
	public paused = false;
	public load = vi.fn<() => void>();
	public play = vi.fn<() => Promise<void>>().mockResolvedValue();
	public dismissError = vi.fn<() => void>();

	public closest(): unknown {
		return { store: { dismissError: this.dismissError } };
	}

	public fail(code: number): void {
		this.error = { code };
		this.dispatchEvent(new Event('error'));
	}
}

describe('useStreamRecovery', () => {
	let media = new FakeMedia();
	let scope: EffectScope = effectScope();

	beforeEach(() => {
		vi.useFakeTimers();
		media = new FakeMedia();
		scope = effectScope();
		scope.run(() => useStreamRecovery(media as unknown as RecoverableMedia));
	});

	afterEach(() => {
		scope.stop();
		vi.useRealTimers();
	});

	it('resumes downloading after a network error, without the error dialog', () => {
		media.fail(NETWORK);
		expect(media.dismissError).toHaveBeenCalledOnce();
		expect(media.engine?.startLoad).not.toHaveBeenCalled();

		vi.advanceTimersByTime(RETRY_MS);
		expect(media.engine?.startLoad).toHaveBeenCalledOnce();
		expect(media.load).not.toHaveBeenCalled();
	});

	it('tries again each time a retry fails, and stops once one works', () => {
		for (let i = 1; i <= 3; i++) {
			media.fail(NETWORK);
			vi.advanceTimersByTime(RETRY_MS);
			expect(media.engine?.startLoad).toHaveBeenCalledTimes(i);
		}
		vi.advanceTimersByTime(RETRY_MS * 10);
		expect(media.engine?.startLoad).toHaveBeenCalledTimes(3);
	});

	it.each([true, false])('reloads when nothing had loaded yet (paused: %s)', async (paused) => {
		media.engine = null;
		media.paused = paused;
		media.fail(NETWORK);
		await vi.advanceTimersByTimeAsync(RETRY_MS);

		expect(media.load).toHaveBeenCalledOnce();
		expect(media.play).toHaveBeenCalledTimes(paused ? 0 : 1);
	});

	it('leaves the player alone if something else reloaded it first', () => {
		media.fail(NETWORK);
		media.error = null;
		vi.advanceTimersByTime(RETRY_MS);
		expect(media.engine?.startLoad).not.toHaveBeenCalled();
	});

	it('leaves other errors to the error dialog', () => {
		media.fail(DECODE);
		vi.advanceTimersByTime(RETRY_MS);
		expect(media.dismissError).not.toHaveBeenCalled();
		expect(media.engine?.startLoad).not.toHaveBeenCalled();
	});

	it('stops when the player is removed', () => {
		media.fail(NETWORK);
		scope.stop();
		vi.advanceTimersByTime(RETRY_MS);
		expect(media.engine?.startLoad).not.toHaveBeenCalled();
	});
});
