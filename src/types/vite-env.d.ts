/// <reference types="vite/client" />

import type { NotificationPayload } from '@/types/notification.d.ts';

declare global {
	const AZURACAST: {
		HOST: string;
		STATION: string;
	};
	const BASE_URL: string;
	const LIVE_NOTIFICATION: NotificationPayload;
	const OWNCAST: {
		HOST: string;
	};
	const TWITCH_CHANNEL: string;
}
