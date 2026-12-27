# /// script
# requires-python = '>=3.13'
# dependencies = ['pillow>=12']
# ///
"""Converts the docs' images to AVIF, updates the pages that use them and deletes the originals.

Symlinks are left alone, since those belong to the main site.
"""

import re
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps, ImageSequence

DOCS = Path(__file__).parents[1]
IMAGE_SUFFIXES = {'.gif', '.jpeg', '.jpg', '.png', '.webp'}
TEXT_SUFFIXES = {'.css', '.html', '.js', '.md', '.py'}

# first one that saves enough is used, or else the last one if it's smaller at all
QUALITIES = (96, 69, 42)
TARGET = 0.7


def find_files(suffixes):
    for path in sorted(DOCS.rglob('*')):
        hidden = any(part.startswith('.') for part in path.relative_to(DOCS).parts)
        if (
            path.suffix.lower() in suffixes
            and path.is_file()
            and not path.is_symlink()
            and not hidden
        ):
            yield path


def encode(frames, durations, quality):
    options = {}
    if len(frames) > 1:
        options = {
            'save_all': True,
            'append_images': frames[1:],
            'duration': durations,
        }
    output = BytesIO()
    frames[0].save(
        output, 'AVIF', quality=quality, speed=6, subsampling='4:4:4', **options
    )
    return output.getvalue()


def convert(path):
    """Returns the smaller AVIF, or None if there isn't one."""
    frames = []
    durations = []
    with Image.open(path) as image:
        for frame in ImageSequence.Iterator(image):
            frame.load()
            durations.append(frame.info.get('duration', 0))
            frames.append(ImageOps.exif_transpose(frame.convert('RGBA')))
    if all(frame.getchannel('A').getextrema()[0] == 255 for frame in frames):
        frames = [frame.convert('RGB') for frame in frames]

    size = path.stat().st_size
    for quality in QUALITIES:
        data = encode(frames, durations, quality)
        if len(data) <= size * TARGET:
            break
    return data if len(data) < size else None


def update_references(old, new):
    pattern = re.compile(rf'(?<![\w-]){re.escape(old)}(?!\w)')
    count = 0
    for path in find_files(TEXT_SUFFIXES):
        text, replaced = pattern.subn(lambda _: new, path.read_text())
        if replaced:
            path.write_text(text)
            count += replaced
    return count


def main():
    images = list(find_files(IMAGE_SUFFIXES))
    if not images:
        print('Every image is already AVIF')
    for path in images:
        name = path.relative_to(DOCS).as_posix()
        target = path.with_suffix('.avif')
        if target.exists():
            print(f'{name}: skipped, {target.name} already exists')
            continue
        data = convert(path)
        if data is None:
            print(f"{name}: skipped, AVIF isn't smaller")
            continue
        before = path.stat().st_size
        target.write_bytes(data)
        references = update_references(name, target.relative_to(DOCS).as_posix())
        path.unlink()
        print(
            f'{name}: {before / 1000:.0f} KB -> {len(data) / 1000:.0f} KB,'
            f' {references} reference(s) updated'
        )


if __name__ == '__main__':
    main()
