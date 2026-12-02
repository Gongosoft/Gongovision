import isEmail from 'validator/lib/isEmail';
import picBust from '@/assets/images/emotes/bttv/picBust.webp';
import { env } from 'cloudflare:workers';
import type { Notifications } from '@/server/notifications.ts';
import type { SubscriptionResult } from '@/types/notification.d.ts';

type EmailOpts = Omit<EmailMessageBuilder, 'from' | 'to'> & { to: string };

async function sendEmail(opts: EmailOpts): Promise<boolean> {
	console.log('sendEmail:', { from: env.FROM_EMAIL, to: opts.to, subject: opts.subject });

	try {
		const result = await env.EMAIL.send({
			from: env.FROM_EMAIL,
			...opts
		});
		console.log('sendEmail ok:', result.messageId);
		return true;
	} catch (error) {
		console.error('sendEmail failed:', (error as Error).message ?? error);
		return false;
	}
}

function confirmationEmail(email: string, token: string): EmailOpts {
	const confirmURL = `${BASE_URL}/notification/email/confirm?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;

	return {
		to: email,
		subject: 'become faithful get notified',
		html: `
			<p>Click the <img src="${BASE_URL}${picBust}" alt="picBust" title="picBust" style="width:1.42em;height:1.42em;vertical-align:middle;" /> to get notifications when Gongo is summoned.</p>
			<p><a href="${confirmURL}"><img src="${BASE_URL}${picBust}" alt="Confirm" title="Confirm" /></a></p>
		`.trim()
	};
}

function liveNotificationEmail(email: string, token: string): EmailOpts {
	const unsubscribeURL = `${BASE_URL}/notification/email/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;

	return {
		to: email,
		subject: 'the pull of the gongo compels you',
		headers: {
			'List-Unsubscribe': `<${unsubscribeURL}>`,
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
		},
		html: `
			<p>GreatSphynx just started streaming!</p>
			<br />
			<p><a href="${BASE_URL}/stream">WATCH NOW</a></p>
			<br />
			<p><small><a href="${unsubscribeURL}">unsubscribe</a></small></p>
		`.trim()
	};
}

async function addSubscription(agent: Notifications, raw: string): Promise<SubscriptionResult> {
	if (!isEmail(raw)) {
		return { ok: false, message: 'valid email required.' };
	}
	const email = raw.toLowerCase().trim();

	const existing = agent.state.emailSubscriptions.find((s) => s.email === email);
	if (existing?.confirmed) {
		return { ok: true, message: 'already subscribed and confirmed.' };
	}

	const token = existing?.token ?? crypto.randomUUID();
	if (!existing) {
		agent.setState({
			...agent.state,
			emailSubscriptions: [...agent.state.emailSubscriptions, { email, token, confirmed: false }]
		});
	}

	if (!(await sendEmail(confirmationEmail(email, token)))) {
		return { ok: false, message: 'failed to send confirmation email.' };
	}
	return {
		ok: true,
		message: existing ? 'confirmation email resent.' : 'confirmation email sent. check your inbox!'
	};
}

function confirmSubscription(agent: Notifications, email: string, token: string): SubscriptionResult {
	const existing = agent.state.emailSubscriptions.find((s) => s.email === email && s.token === token);
	if (!existing) {
		return { ok: false, message: 'invalid or expired confirmation link.' };
	}

	agent.setState({
		...agent.state,
		emailSubscriptions: agent.state.emailSubscriptions.map((s) => (s === existing ? { ...s, confirmed: true } : s))
	});
	return { ok: true, message: 'email confirmed! you will now receive live notifications.' };
}

function removeSubscription(agent: Notifications, email: string, token: string): SubscriptionResult {
	const existing = agent.state.emailSubscriptions.find((s) => s.email === email && s.token === token);
	if (!existing) {
		return { ok: false, message: 'invalid unsubscribe link. the token does not match this email.' };
	}

	agent.setState({
		...agent.state,
		emailSubscriptions: agent.state.emailSubscriptions.filter((s) => s !== existing)
	});
	return { ok: true, message: 'unsubscribed successfully. you will no longer receive live notifications.' };
}

async function sendNotifications(agent: Notifications): Promise<void> {
	const now = Date.now();
	if (now - agent.state.lastEmailsSentAt < 5 * 60 * 1000) {
		console.info('Email cooldown active, skipping');
		return;
	}

	const confirmed = agent.state.emailSubscriptions.filter((s) => s.confirmed);
	if (confirmed.length === 0) {
		return;
	}

	agent.setState({ ...agent.state, lastEmailsSentAt: now });

	await Promise.allSettled(confirmed.map(async (s) => sendEmail(liveNotificationEmail(s.email, s.token))));
}

export const emailChannel = { addSubscription, confirmSubscription, removeSubscription, sendNotifications };
