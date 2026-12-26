import json
import os
import re
import time
from itertools import groupby
from pathlib import Path
from typing import ClassVar
from urllib.error import HTTPError, URLError
from urllib.request import ProxyHandler, Request, build_opener

from docutils import nodes
from docutils.parsers.rst import directives
from sphinx.util import logging
from sphinx.util.docutils import SphinxDirective

logger = logging.getLogger(__name__)

CHANNEL = 'fakesphynx'
NIGHTBOT = 'https://api.nightbot.tv/1'
POTATBOTAT = 'https://api.potat.app'

EMOTES = Path(__file__).parents[2] / 'src/assets/images/emotes'
EMOTE_SERVICES = ('twitch', '7tv', 'bttv', 'ffz')

ATTEMPTS = 3
MAX_LENGTH = 240

# commands for the bot's developers, or for running a channel
SKIPPED_CATEGORIES = {
    'deprecated',
    'development',
    'moderation',
    'settings',
    'spam',
    'unlisted',
}


def get(url, headers=None, proxy=None):
    opener = build_opener(*([ProxyHandler({'https': proxy})] if proxy else []))
    request = Request(
        url,
        headers={
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0',
            **(headers or {}),
        },
    )
    for attempt in range(1, ATTEMPTS + 1):
        try:
            with opener.open(request, timeout=20) as response:
                return json.load(response)
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError):
            if attempt == ATTEMPTS:
                raise
            time.sleep(5 * attempt)


def nightbot_commands():
    channel = get(f'{NIGHTBOT}/channels/t/{CHANNEL}')['channel']['_id']
    commands = get(f'{NIGHTBOT}/commands', {'Nightbot-Channel': channel})['commands']
    return sorted(
        (c for c in commands if c['userLevel'] == 'everyone'), key=lambda c: c['name']
    )


def potatbotat_commands():
    # it refuses GitHub's runners, see publish-docs.yml
    proxy = os.environ.get('POTATBOTAT_PROXY')
    channel = get(f'{POTATBOTAT}/channels/{CHANNEL}', proxy=proxy)['data'][0]['channel']
    prefix = channel['settings']['prefix']
    commands = [
        c
        for c in get(f'{POTATBOTAT}/help', proxy=proxy)
        if c['userRequires'] == 'NONE'
        and not c['isDisabled']
        and c['category'] not in SKIPPED_CATEGORIES
    ]
    return prefix, sorted(commands, key=lambda c: (c['category'], c['name']))


def shorten(text):
    return (
        text
        if len(text) <= MAX_LENGTH
        else text[:MAX_LENGTH].rsplit(' ', 1)[0] + ' ...'
    )


def summarize_reply(reply):
    """Many replies repeat an emote or phrase to fill the message, which is shown once."""
    words = reply.split()
    for length in range(1, len(words) // 2 + 1):
        if all(word == words[i % length] for i, word in enumerate(words)):
            return shorten(' '.join(words[:length]))
    return shorten(' '.join(word for word, _ in groupby(words)))


def first_sentence(text):
    return shorten(re.split(r'(?<=[.!?])\s', ' '.join(text.split()), maxsplit=1)[0])


def linkify(text):
    """Text from the APIs is never parsed as markup, only its links are made clickable."""
    for part in re.split(r'(https?://[^\s)]+)', text):
        if part.startswith(('http://', 'https://')):
            yield nodes.reference('', part, refuri=part)
        elif part:
            yield nodes.Text(part)


def find_emotes():
    """Maps emote names to files. Names with punctuation, like ")", would match ordinary text."""
    emotes = {}
    for service in EMOTE_SERVICES:
        for file in sorted((EMOTES / service).iterdir()):
            if re.fullmatch(r'\w+', file.stem):
                emotes.setdefault(file.stem, file)
    return emotes


def emotify(text, emotes, source_dir):
    """Emotes only count as whole words, like in chat. Sphinx copies just the images that get used."""
    for part in re.split(r'(\s+)', text):
        if part in emotes:
            uri = '/' + Path(os.path.relpath(emotes[part], source_dir)).as_posix()
            yield nodes.image('', uri=uri, alt=part, classes=['emote'], loading='lazy')
        else:
            yield from linkify(part)


def table(headings, rows):
    group = nodes.tgroup(
        '', *(nodes.colspec(colwidth=width) for width in (25, 75)), cols=2
    )

    def row(*cells):
        return nodes.row(
            '', *(nodes.entry('', nodes.paragraph('', '', *cell)) for cell in cells)
        )

    group += nodes.thead('', row(*([nodes.Text(heading)] for heading in headings)))
    group += nodes.tbody(
        '', *(row([nodes.literal('', name)], cell) for name, cell in rows)
    )
    return nodes.table('', group, classes=['commands'])


class BotCommands(SphinxDirective):
    option_spec: ClassVar = {'exclude': directives.unchanged}

    def run(self):
        try:
            return self.build(set(self.options.get('exclude', '').split()))
        except (OSError, KeyError, IndexError, TypeError, ValueError) as error:
            if os.environ.get('CI'):
                raise self.error(
                    f"{self.name}: couldn't load the commands: {error!r}"
                ) from error
            logger.info("%s: couldn't load the commands: %r", self.name, error)
            return [nodes.paragraph('', "The list couldn't be loaded.")]

    def build(self, excluded):
        raise NotImplementedError


class NightbotCommands(BotCommands):
    def build(self, excluded):
        commands = [c for c in nightbot_commands() if c['name'] not in excluded]
        emotes = find_emotes()
        rows = [
            (c['name'], emotify(summarize_reply(c['message']), emotes, self.env.srcdir))
            for c in commands
        ]
        return [table(('Command', 'Reply'), rows)]


class PotatBotatCommands(BotCommands):
    def build(self, excluded):
        prefix, commands = potatbotat_commands()
        sections = []
        for category, group in groupby(commands, key=lambda c: c['category']):
            rows = [
                (prefix + c['name'], linkify(first_sentence(c['description'])))
                for c in group
                if c['name'] not in excluded
            ]
            section = nodes.section(
                '',
                nodes.title('', category.capitalize()),
                ids=[f'potatbotat-{category}'],
            )
            section += table(('Command', 'What it does'), rows)
            sections.append(section)
        return sections


def setup(app):
    app.add_directive('nightbot-commands', NightbotCommands)
    app.add_directive('potatbotat-commands', PotatBotatCommands)
    return {'parallel_read_safe': True, 'parallel_write_safe': True}
