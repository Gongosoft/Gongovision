import { onBeforeUnmount } from 'vue';
import { createTimeline } from 'animejs';
import { get, unrefElement, usePreferredReducedMotion } from '@vueuse/core';
import type { Timeline } from 'animejs';
import type { MaybeElementRef } from '@vueuse/core';

const GROW_MS = 220;
const SHRINK_SPEED = 1.5;

interface GrowOptions {
	/** what grows */
	panel: MaybeElementRef;
	/** has the backdrop, which should be as strong as its `--shade`: 0 to 1 */
	backdrop: MaybeElementRef;
	/** what it grows out of; without one, or when that is out of view, it only fades in */
	source: () => Element | null | undefined;
	/** it has stopped, either way */
	onDone: () => void;
}

interface UseGrowReturn {
	/** One that is still running turns around where it is. */
	grow: (open: boolean) => void;
}

function visibleBox(element: Element | null | undefined): DOMRect | null {
	const box = element?.getBoundingClientRect();
	const visible =
		box &&
		box.width > 0 &&
		box.height > 0 &&
		box.bottom > 0 &&
		box.right > 0 &&
		box.top < window.innerHeight &&
		box.left < window.innerWidth;
	return visible ? box : null;
}

/** Opens a window by growing it out of whatever opened it, and closes it back into that. */
export function useGrow({ panel, backdrop, source, onDone }: GrowOptions): UseGrowReturn {
	const motion = usePreferredReducedMotion();
	/** null when nothing is moving */
	let timeline: Timeline | null = null;

	function reset(): void {
		timeline?.revert();
		timeline = null;
		(unrefElement(panel) as HTMLElement | null)?.style.removeProperty('transform-origin');
	}

	function finish(): void {
		reset();
		onDone();
	}

	function create(): Timeline | null {
		const element = unrefElement(panel) as HTMLElement | null;
		const shade = unrefElement(backdrop);
		const to = element?.getBoundingClientRect();
		if (!element || !shade || !to?.width || !to.height) {
			return null;
		}
		const from = visibleBox(source());
		const small = from
			? {
					x: from.left - to.left,
					y: from.top - to.top,
					scaleX: from.width / to.width,
					scaleY: from.height / to.height
				}
			: { x: to.width * 0.03, y: to.height * 0.03, scaleX: 0.94, scaleY: 0.94 };
		element.style.transformOrigin = '0 0';

		return (
			createTimeline({ autoplay: false, defaults: { duration: GROW_MS, ease: 'outQuart' }, onComplete: finish })
				.add(shade, { '--shade': [0, 1], 'ease': 'linear' }, 0)
				.add(
					element,
					{
						x: [small.x, 0],
						y: [small.y, 0],
						scaleX: [small.scaleX, 1],
						scaleY: [small.scaleY, 1],
						opacity: { from: 0, to: 1, duration: GROW_MS / 2 }
					},
					0
				)
				// puts everything at its start before it is seen
				.init()
		);
	}

	function grow(open: boolean): void {
		if (get(motion) === 'reduce') {
			finish();
			return;
		}
		const turning = timeline !== null;
		timeline ??= create();
		if (!timeline) {
			finish();
		} else if (open) {
			timeline.speed = 1;
			timeline.play();
		} else {
			if (!turning) {
				timeline.seek(timeline.duration, true);
			}
			timeline.speed = SHRINK_SPEED;
			timeline.reverse();
		}
	}

	onBeforeUnmount(reset);

	return { grow };
}
