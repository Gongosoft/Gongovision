import isEmail from 'validator/lib/isEmail';
import picBust from '@/assets/images/emotes/bttv/picBust.webp';
import { env } from 'cloudflare:workers';
import { htmlEscape } from 'escape-goat';
import type { Notifications } from '@/server/notifications.ts';
import type { NotificationPayload, SubscriptionResult } from '@/types/notification.d.ts';

/** wait between confirmation emails to one address, which anyone can request */
const RESEND_COOLDOWN = 10 * 60_000;
/** how long a confirmation link lasts, so made-up addresses don't pile up in the state */
const UNCONFIRMED_TTL = 7 * 24 * 60 * 60_000;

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

function liveNotificationEmail(email: string, token: string, payload: NotificationPayload): EmailOpts {
	const unsubscribeURL = `${BASE_URL}/notification/email/unsubscribe?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;

	return {
		to: email,
		subject: payload.title,
		headers: {
			'List-Unsubscribe': `<${unsubscribeURL}>`,
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
		},
		html: `
			${payload.body ? `<p>${htmlEscape(payload.body)}</p><br />` : ''}
			<p><a href="${BASE_URL}${payload.data.url}">WATCH NOW</a></p>
			<br />
			<p><small><a href="${unsubscribeURL}">unsubscribe</a></small></p>
		`.trim()
	};
}

function setConfirmationSentAt(agent: Notifications, email: string, confirmationSentAt: number | undefined): void {
	agent.setState({
		...agent.state,
		emailSubscriptions: agent.state.emailSubscriptions.map((s) =>
			s.email === email ? { ...s, confirmationSentAt } : s
		)
	});
}

/** entries from before `confirmationSentAt` existed are kept */
function removeExpired(agent: Notifications, exceptEmail: string, now: number): void {
	agent.setState({
		...agent.state,
		emailSubscriptions: agent.state.emailSubscriptions.filter(
			(s) =>
				s.confirmed ||
				s.email === exceptEmail ||
				!s.confirmationSentAt ||
				now - s.confirmationSentAt < UNCONFIRMED_TTL
		)
	});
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

	const now = Date.now();
	if (existing?.confirmationSentAt && now - existing.confirmationSentAt < RESEND_COOLDOWN) {
		return { ok: true, message: 'confirmation email already sent. check your inbox and spam folder!' };
	}

	removeExpired(agent, email, now);

	const token = existing?.token ?? crypto.randomUUID();
	if (!existing) {
		agent.setState({
			...agent.state,
			emailSubscriptions: [...agent.state.emailSubscriptions, { email, token, confirmed: false }]
		});
	}

	// set before sending so simultaneous requests can't each send one
	setConfirmationSentAt(agent, email, now);
	if (!(await sendEmail(confirmationEmail(email, token)))) {
		setConfirmationSentAt(agent, email, undefined);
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

async function sendNotifications(agent: Notifications, payload: NotificationPayload): Promise<void> {
	await Promise.allSettled(
		agent.state.emailSubscriptions
			.filter((s) => s.confirmed)
			.map(async (s) => sendEmail(liveNotificationEmail(s.email, s.token, payload)))
	);
}

export const emailChannel = { addSubscription, confirmSubscription, removeSubscription, sendNotifications };
