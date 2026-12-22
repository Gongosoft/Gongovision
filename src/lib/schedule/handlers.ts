import { scheduleFeedSchema } from '@/lib/schedule/schema.ts';
import type { ScheduleResponse, StoredSchedule } from '@/types/schedule.d.ts';

export const MAX_BODY_BYTES = 64 * 1024;
export const STALE_AFTER_MS = 90_000;
export const OFF_AIR_AFTER_MS = 10 * 60_000;
/** viewers poll every 30 s; Workers Cache serves repeats for 10 s without waking the Durable Object */
export const READ_CACHE_CONTROL = 'public, max-age=10';

const NO_STORE = { 'Cache-Control': 'no-store' };

function reply(status: number, body: string | null = null, headers: Record<string, string> = {}): Response {
	return new Response(body, { status, headers: { ...NO_STORE, ...headers } });
}

async function sha256(value: string): Promise<ArrayBuffer> {
	return crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
}

/**
 * Compares the bearer token with the secret in constant time. Both are hashed first:
 * `timingSafeEqual` throws on different lengths, and hashing also hides the secret's length.
 */
export async function isAuthorized(header: string | null, secret: string): Promise<boolean> {
	const token = /^Bearer\s+(?<token>\S+)\s*$/i.exec(header ?? '')?.groups?.token;
	if (!token) {
		return false;
	}
	const [presented, expected] = await Promise.all([sha256(token), sha256(secret)]);
	return crypto.subtle.timingSafeEqual(presented, expected);
}

function isJson(request: Request): boolean {
	const type = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
	return type === 'application/json';
}

/** the body, or `null` once it passes `limit` bytes (whatever Content-Length claims) */
async function readCapped(request: Request, limit: number): Promise<Uint8Array | null> {
	if (Number(request.headers.get('Content-Length')) > limit) {
		return null;
	}
	if (!request.body) {
		return new Uint8Array();
	}

	let size = 0;
	const cap = new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, controller): void {
			size += chunk.byteLength;
			if (size > limit) {
				controller.error(new RangeError('body over the cap'));
				return;
			}
			controller.enqueue(chunk);
		}
	});

	try {
		return new Uint8Array(await new Response(request.body.pipeThrough(cap)).arrayBuffer());
	} catch (error) {
		if (size > limit) {
			return null;
		}
		throw error;
	}
}

/** the parsed body, or `undefined` for bad UTF-8 or bad JSON */
function parseJson(bytes: Uint8Array): unknown {
	try {
		return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
	} catch {
		return undefined;
	}
}

interface PushOptions {
	secret: string | undefined;
	store: (value: StoredSchedule) => Promise<void>;
	now: number;
}

/** `POST /stream/schedule/push` from the Stream Manager */
export async function handlePush(request: Request, { secret, store, now }: PushOptions): Promise<Response> {
	if (request.method !== 'POST') {
		return reply(405, null, { Allow: 'POST' });
	}
	if (!secret) {
		console.error('schedule push refused: SCHEDULE_PUSH_TOKEN is not set');
		return reply(503, 'Schedule push is not configured');
	}
	if (!(await isAuthorized(request.headers.get('Authorization'), secret))) {
		return reply(401, 'Unauthorized', { 'WWW-Authenticate': 'Bearer' });
	}
	if (!isJson(request)) {
		return reply(415, 'Expected Content-Type: application/json');
	}

	const bytes = await readCapped(request, MAX_BODY_BYTES);
	if (!bytes) {
		console.warn('schedule push refused: body over', MAX_BODY_BYTES, 'bytes');
		return reply(413, 'Feed too large');
	}

	const json = parseJson(bytes);
	if (json === undefined) {
		return reply(400, 'Body is not valid JSON');
	}

	const result = scheduleFeedSchema.safeParse(json);
	if (!result.success) {
		const issues = result.error.issues
			.slice(0, 10)
			.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
		console.warn('schedule push refused: invalid feed', issues);
		return Response.json({ error: 'invalid feed', issues }, { status: 400, headers: NO_STORE });
	}

	await store({ feed: result.data, receivedAt: now });
	return reply(204);
}

/** the stored feed as viewers see it, with its freshness */
export function toScheduleResponse(stored: StoredSchedule | undefined, now: number): ScheduleResponse {
	if (!stored) {
		return {
			version: 2,
			generated_at: null,
			on_air: false,
			previous: [],
			now: null,
			next: [],
			feed: { state: 'off_air', updated_at: null }
		};
	}

	const { feed, receivedAt } = stored;
	const age = now - receivedAt;
	const updated_at = new Date(receivedAt).toISOString();

	if (!feed.on_air || age > OFF_AIR_AFTER_MS) {
		return {
			...feed,
			on_air: false,
			previous: [],
			now: null,
			next: [],
			feed: { state: 'off_air', updated_at }
		};
	}

	return { ...feed, feed: { state: age > STALE_AFTER_MS ? 'stale' : 'ok', updated_at } };
}

/** `GET /stream/schedule` for viewers */
export function handleRead(request: Request, stored: StoredSchedule | undefined, now: number): Response {
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return reply(405, null, { Allow: 'GET, HEAD' });
	}
	return Response.json(toScheduleResponse(stored, now), {
		headers: { 'Cache-Control': READ_CACHE_CONTROL }
	});
}
