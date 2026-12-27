/**
 * Create or update the `gongo-programs` AI Search instance that backs /programs/search.
 *
 * vpx src/scripts/programSearch.ts create   # once per account
 * vpx src/scripts/programSearch.ts update   # after changing QUERY or the settings below
 * vpx src/scripts/programSearch.ts show
 *
 * Authenticates with `wrangler auth token` (or CLOUDFLARE_API_TOKEN) and reads the account and D1
 * ids from wrangler.toml. D1-backed instances need a service API token registered with AI Search
 * (dashboard > AI Search > Tokens); the first enabled one is used unless AI_SEARCH_TOKEN_ID is set.
 *
 * Only the production `gongo` database is indexed. Previews share the instance: documents are
 * keyed by slug, which is the same in both databases.
 *
 * Wrangler's `ai-search create` cannot set a D1 query, which is why this talks to the REST API.
 */
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const INSTANCE = 'gongo-programs';
const DATABASE = 'gongo';

/**
 * One document per program, rendered by the `labelled` template as a `# title` heading plus one
 * labelled line per column.
 *
 * AI Search rejects ORDER BY, LIMIT, `;`, comment markers and `replace()` anywhere in the query, so
 * the per-program tags and episodes are correlated `group_concat` subqueries rather than a GROUP BY.
 * `id` is the slug, not the row id, so search results resolve against any copy of the database.
 */
const QUERY = `SELECT
	p.slug AS id,
	p.title AS title,
	p.aliases AS aliases,
	p.year_label AS year,
	(SELECT group_concat(t.name, ', ') FROM vod_program_tags pt JOIN vod_tags t ON t.id = pt.tag_id WHERE pt.program_id = p.id AND t.tag_group = 'Type') AS type,
	(SELECT group_concat(t.name, ', ') FROM vod_program_tags pt JOIN vod_tags t ON t.id = pt.tag_id WHERE pt.program_id = p.id AND t.tag_group <> 'Type') AS tags,
	(SELECT group_concat(DISTINCT coalesce(e.title, s.episode)) FROM vod_segments s LEFT JOIN vod_episodes e ON e.id = s.episode_id WHERE s.program_id = p.id) AS episodes,
	p.search_text AS keywords,
	p.overview AS content
FROM vod_programs p`;

const SETTINGS = {
	index_method: { vector: true, keyword: true },
	fusion_method: 'rrf',
	// Titles, not prose: trigrams match a half-typed word (`chron` -> 'Chronicles') and CJK titles,
	// neither of which porter stemming can.
	indexing_options: { keyword_tokenizer: 'trigram' },
	retrieval_options: { keyword_match_mode: 'and' },
	max_num_results: 50,
	// The data only changes on import, which triggers a job itself; this is the safety net.
	sync_interval: 86_400
};

const wranglerToml = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8');
const accountId = /^account_id = '(?<id>[^']+)'/m.exec(wranglerToml)?.groups?.id;
const databaseId = new RegExp(
	String.raw`\[\[d1_databases\]\][^[]*?database_name = '${DATABASE}'\s+database_id = '(?<id>[^']+)'`
).exec(wranglerToml)?.groups?.id;
if (!accountId || !databaseId) {
	throw new Error('could not read account_id or the gongo database_id from wrangler.toml');
}

function apiToken(): string {
	if (process.env.CLOUDFLARE_API_TOKEN) {
		return process.env.CLOUDFLARE_API_TOKEN;
	}
	const output = execFileSync('vp', ['exec', 'wrangler', 'auth', 'token', '--json'], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	});
	return (JSON.parse(output) as { token: string }).token;
}

const token = apiToken();
const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai-search`;

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
	const response = await fetch(`${base}${path}`, {
		...init,
		headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
	});
	const body = await response.json<{ success: boolean; result: T; errors?: unknown }>();
	if (!body.success) {
		throw new Error(`${init.method ?? 'GET'} ${path} failed (${response.status}): ${JSON.stringify(body.errors)}`);
	}
	return body.result;
}

async function serviceTokenId(): Promise<string> {
	if (process.env.AI_SEARCH_TOKEN_ID) {
		return process.env.AI_SEARCH_TOKEN_ID;
	}
	const tokens = await api<{ id: string; enabled: boolean }[]>('/tokens');
	const enabled = tokens.find((entry) => entry.enabled);
	if (!enabled) {
		throw new Error(
			`no AI Search service token; create one at https://dash.cloudflare.com/${accountId}/ai/ai-search/tokens`
		);
	}
	return enabled.id;
}

const instancePath = `/namespaces/default/instances`;
const command = process.argv[2] ?? 'show';

switch (command) {
	case 'create': {
		const result = await api(instancePath, {
			method: 'POST',
			body: JSON.stringify({
				id: INSTANCE,
				type: 'd1',
				source: databaseId,
				token_id: await serviceTokenId(),
				source_params: { d1: { query: QUERY, template: 'labelled' } },
				...SETTINGS
			})
		});
		console.log(JSON.stringify(result, null, '\t'));
		break;
	}
	case 'update': {
		const result = await api(`${instancePath}/${INSTANCE}`, {
			method: 'PUT',
			body: JSON.stringify({ source_params: { d1: { query: QUERY, template: 'labelled' } }, ...SETTINGS })
		});
		console.log(JSON.stringify(result, null, '\t'));
		break;
	}
	case 'show': {
		console.log(JSON.stringify(await api(`${instancePath}/${INSTANCE}`), null, '\t'));
		break;
	}
	default: {
		throw new Error(`unknown command '${command}'; expected create, update or show`);
	}
}
