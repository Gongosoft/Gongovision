import pLimit from 'p-limit';
import { resolve } from 'path';
import { getStreamerEmotes } from 'streamer-emotes';
import { mkdir, readFile, rm, stat, writeFile } from 'fs/promises';

interface Emote {
	name: string;
	id: string;
	images: { url: string; version: string }[];
}

interface ManifestEntry {
	name: string;
	id: string;
	url: string;
	ext: string;
}

type Manifest = Record<string, ManifestEntry[]>;

const EXTENSIONS = ['.avif', '.webp', '.gif', '.png'];

/** `name` is the channel's alias when it has one, which is what gets typed in chat */
function getSafeName({ name, id }: Emote): string {
	return name.length > 200 ? `${name.slice(0, 190)}...${id.slice(-8)}` : name;
}

function getExtension(url: string, contentType: string | null, provider: string): string {
	if (provider === '7tv') {
		return '.avif';
	}
	if (contentType?.includes('webp')) {
		return '.webp';
	}
	if (contentType?.includes('gif')) {
		return '.gif';
	}
	if (contentType?.includes('png')) {
		return '.png';
	}
	return /\.(?<ext>\w+)(?:\?|$)/.exec(url)?.groups?.ext ?? '.idk';
}

/** `ownerID` is the emote an existing file with this name came from, if known; another ID means it was replaced */
async function downloadEmote(
	emote: Emote,
	provider: string,
	dir: string,
	ownerID = emote.id
): Promise<ManifestEntry | null> {
	const safeName = getSafeName(emote);

	const url =
		provider === '7tv'
			? emote.images.find((i) => i.version === '4x.avif')?.url
			: (emote.images.find((i) => i.version === '3x')?.url ??
				emote.images.find((i) => i.version === '2x')?.url ??
				emote.images.at(-1)?.url);
	if (!url) {
		return null;
	}

	if (ownerID === emote.id) {
		for (const ext of EXTENSIONS) {
			try {
				await stat(resolve(dir, safeName + ext));
				return { name: safeName, id: emote.id, url, ext };
			} catch {
				/*_*/
			}
		}
	}

	const res = await fetch(url, {
		headers: provider !== '7tv' ? { Accept: 'image/webp,image/avif,image/gif,image/png' } : undefined
	});
	if (!res.ok) {
		console.error(`HTTP ${res.status} - ${safeName} - (${provider})`);
		return null;
	}

	const ext = getExtension(url, res.headers.get('Content-Type'), provider);
	const buf = new Uint8Array(await res.arrayBuffer());
	await writeFile(resolve(dir, safeName + ext), buf);
	// the emote it replaced may have been another format
	await Promise.all(
		EXTENSIONS.filter((other) => other !== ext).map(async (other) =>
			rm(resolve(dir, safeName + other), { force: true })
		)
	);
	return { name: safeName, id: emote.id, url, ext };
}

const emotesDir = resolve(import.meta.dirname, '../assets/images/emotes');
const manifestPath = resolve(emotesDir, 'list.json');

let manifest: Manifest = {};
manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Manifest;

const { bttv, ffz, sevenTV } = await getStreamerEmotes('fakesphynx', {
	bttv: { globals: false },
	ffz: { globals: false },
	sevenTV: { globals: false }
});

const providers: [string, Emote[] | undefined][] = [
	['7tv', sevenTV?.channel],
	['bttv', bttv?.channel],
	['ffz', ffz?.channel]
];

const emoteURL: Record<string, (id: string) => string> = {
	'7tv': (id) => `https://7tv.app/emotes/${id}`,
	'bttv': (id) => `https://betterttv.com/emotes/${id}`,
	'ffz': (id) => `https://www.frankerfacez.com/emoticon/${id}`
};

for (const [provider, emotes] of providers) {
	if (!emotes?.length) {
		continue;
	}

	const dir = resolve(emotesDir, provider);
	await mkdir(dir, { recursive: true });

	const known = manifest[provider] ?? [];
	const liveIDs = new Set(emotes.map((e) => e.id));
	// name -> the emote its file came from: the first entry, as later ones used to be listed without a download
	const owners = new Map<string, string>();
	for (const { name, id } of known) {
		if (!owners.has(name)) {
			owners.set(name, id);
		}
	}
	// two live emotes can share a name; whichever has the file keeps it, so they don't swap every run
	const wanted = emotes.filter((e) => {
		const name = getSafeName(e);
		const owner = owners.get(name);
		if (owner !== undefined && owner !== e.id && liveIDs.has(owner)) {
			console.log(`${provider}: skipped ${name} (${e.id}), the name is taken by ${owner}`);
			return false;
		}
		if (owner === undefined) {
			owners.set(name, e.id);
		}
		return true;
	});

	const limit = pLimit(10);
	const results = await Promise.all(
		wanted.map(async (e) => limit(async () => downloadEmote(e, provider, dir, owners.get(getSafeName(e)))))
	);
	const entries = results.filter((e): e is ManifestEntry => e !== null);
	const missing = known.filter((e) => !liveIDs.has(e.id));

	console.log(`${provider}: ${entries.length}/${emotes.length} synced`);

	if (missing.length > 0) {
		const link = emoteURL[provider];
		console.log(`\n${provider}: ${missing.length} no longer present:`);
		for (const m of missing) {
			console.log(`- [${m.name}](${link ? link(m.id) : m.id})`);
		}
	}

	const updated = [...known];
	for (const e of entries) {
		const owner = owners.get(e.name);
		if (owner !== e.id) {
			console.log(`${provider}: replaced ${e.name} (${owner} -> ${e.id})`);
			const index = updated.findIndex((other) => other.name === e.name);
			updated[index] = e;
			for (let i = updated.length - 1; i > index; i--) {
				if (updated[i]!.name === e.name) {
					updated.splice(i, 1);
				}
			}
		} else if (!updated.some((other) => other.id === e.id && other.name === e.name)) {
			updated.push(e);
		}
	}
	manifest[provider] = updated;
}

await writeFile(manifestPath, `${JSON.stringify(manifest, null, '\t')}\n`);
