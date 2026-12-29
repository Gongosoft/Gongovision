import { writeXmltv } from '@iptv/xmltv';
import { htmlEscape } from 'escape-goat';
import { toEntries } from '@/lib/schedule/timeline.ts';
import type { XmltvProgramme } from '@iptv/xmltv';
import type { ScheduleResponse } from '@/types/schedule.d.ts';

const CHANNEL = 'gongo';

/** `writeXmltv` escapes nothing, and XML 1.0 has no way to write most control characters */
function xmlText(value: string): string {
	// oxlint-disable-next-line eslint/no-control-regex
	return htmlEscape(value.toWellFormed().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ''));
}

function toProgramme({ title, url, start, end }: ReturnType<typeof toEntries>[number]): XmltvProgramme {
	const programme: XmltvProgramme = {
		channel: CHANNEL,
		start: new Date(start),
		title: [{ _value: xmlText(title) }]
	};
	// `writeXmltv` throws on keys set to undefined
	if (end !== null) {
		programme.stop = new Date(end);
	}
	if (url !== null) {
		programme.url = [{ _value: xmlText(url) }];
	}
	return programme;
}

/** the TV guide for IPTV apps; only the channel while off air, and gaps between shows stay gaps */
export function toXmltv(response: ScheduleResponse, now: number): string {
	const programmes = toEntries(response, now)
		.filter(({ start, end }) => end === null || end > start)
		.map((entry) => toProgramme(entry));

	return writeXmltv({
		date: new Date(now),
		generatorInfoName: 'Cloudflare Workers',
		channels: [
			{
				id: CHANNEL,
				displayName: [{ _value: 'GreatSphynx' }, { _value: '420420' }, { _value: 'Gongo' }],
				icon: [{ src: 'https://cdn.bergbok.computer/images/Spingus.webp' }]
			}
		],
		programmes
	});
}
