if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
	const frame = document.createElement('iframe');
	frame.className = 'gongoizer-background';
	frame.src = 'https://gongo.tv/gongoizer?panel=false';
	frame.title = 'Gongoizer background';
	frame.tabIndex = -1;
	frame.ariaHidden = 'true';
	frame.addEventListener('load', () => frame.classList.add('loaded'));
	document.body.prepend(frame);

	// see gongoizer-background.css
	addEventListener('pageswap', () => {
		frame.style.viewTransitionName = 'gongoizer';
	});
	addEventListener('pagereveal', () => {
		frame.style.viewTransitionName = '';
	});
}
