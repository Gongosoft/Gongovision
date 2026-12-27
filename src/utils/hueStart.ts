/** as long as the `hueShift` animation */
const CYCLE_S = 12;

function randomize(element: Element | null): void {
	if (element instanceof HTMLElement && !element.style.getPropertyValue('--hue-start')) {
		element.style.setProperty('--hue-start', `-${(Math.random() * CYCLE_S).toFixed(2)}s`);
	}
}

/**
 * Start each `.hue` element's colours at a random point the first time it is hovered or focused, like
 * the home page's icons. One listener for the page, so nothing has to be done per component.
 */
export function randomizeHues(): void {
	document.addEventListener(
		'pointerover',
		({ target }) => {
			// hovering something also hovers everything it is in
			let element = target instanceof Element ? target.closest('.hue') : null;
			while (element) {
				randomize(element);
				element = element.parentElement?.closest('.hue') ?? null;
			}
		},
		{ passive: true }
	);
	document.addEventListener('focusin', ({ target }) => {
		if (target instanceof Element && target.matches(':focus-visible')) {
			randomize(target.closest('.hue'));
		}
	});
}
